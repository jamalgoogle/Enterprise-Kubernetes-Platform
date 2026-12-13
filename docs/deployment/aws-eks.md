# AWS EKS production architecture and deployment

> Nothing in this repository requires an AWS account. The Terraform here has been **formatted (`terraform fmt`) but not validated or applied** by the author (no provider access in the build environment). Review `terraform plan` carefully and expect to adjust versions.

```mermaid
flowchart TB
  user([Users]) --> r53[Route 53] --> alb[Application Load Balancer<br/>ACM certificate]
  subgraph vpc[VPC - 3 AZs]
    subgraph pub[Public subnets]
      alb
      nat[NAT gateways]
    end
    subgraph priv[Private subnets]
      subgraph eks[EKS - managed node groups]
        lbc[AWS Load Balancer Controller]
        apps[frontend / gateway / services]
        ca[Cluster Autoscaler]
        argo[Argo CD]
        mon[Prometheus + Grafana + Loki]
      end
      rds[(RDS PostgreSQL<br/>Multi-AZ)]
      ec[(ElastiCache Redis<br/>TLS + AUTH)]
    end
  end
  alb --> apps
  apps --> rds
  apps --> ec
  eks -.IRSA.-> iam[IAM roles]
  eks -.logs.-> cw[CloudWatch]
  gh[GitHub Actions] -.OIDC.-> iam
  gh -.images.-> ghcr[GHCR / ECR]
```

## What maps to what

| Local component | AWS component | Terraform |
|---|---|---|
| Kind cluster | EKS (managed control plane, managed node groups) | `modules/eks` |
| Docker network | VPC, public + private subnets in 3 AZs, IGW, NAT, flow logs | `modules/network` |
| ingress-nginx | AWS Load Balancer Controller + ALB | `modules/addons`, `modules/eks` (IRSA) |
| cert-manager local CA | ACM certificate, DNS-validated in Route 53 | `modules/dns-acm` |
| PostgreSQL StatefulSet | RDS PostgreSQL, Multi-AZ, encrypted, password in Secrets Manager | `modules/rds` |
| Redis StatefulSet | ElastiCache replication group (TLS + AUTH) | `modules/elasticache` |
| local-path storage | EBS gp3 through the EBS CSI driver (IRSA) | `modules/eks`, `modules/addons` |
| metrics-server | metrics-server (Helm) | `modules/addons` |
| (none) | Cluster Autoscaler (Helm + IRSA) | `modules/addons`, `modules/eks` |
| GHCR images | GHCR directly, or ECR mirror with immutable tags + scan on push | `modules/ecr` |
| Terraform state | S3 bucket (versioned, KMS) with native locking | `bootstrap/` |
| CI access | GitHub OIDC role (no static keys) | `bootstrap/` |
| RabbitMQ | not provisioned: use Amazon MQ for RabbitMQ or a quorum cluster | (documented gap) |

## Apply order

```bash
# 0. credentials via SSO / environment - never committed
cd terraform/aws-eks/bootstrap
terraform init && terraform apply -var state_bucket_name=<globally-unique-name>   # local state, run once
# -> note outputs: state_bucket, ci_role_arn (store ci_role_arn as the GitHub secret AWS_ROLE_ARN)

cd ../environments/stage        # then prod
cp terraform.tfvars.example terraform.tfvars   # edit: public_endpoint_cidrs, zone_name, domain_name
terraform init -backend-config="bucket=<state bucket>" -backend-config="region=eu-west-1"
terraform apply -target=module.platform      # step 1: VPC, EKS, RDS, Redis (the cluster must exist first)
terraform apply                               # step 2: add-ons (needs the cluster API)
aws eks update-kubeconfig --name enterprise-k8s-platform-stage --region eu-west-1
```

## After Terraform: wiring the application

1. **Databases:** the application expects four databases. Create them once with the RDS master secret:
   ```sql
   CREATE DATABASE auth_db; CREATE DATABASE products_db; CREATE DATABASE orders_db; CREATE DATABASE payments_db;
   ```
   (Run from a one-off Pod in the cluster; RDS is only reachable from the nodes.)
2. **Overlay changes for AWS** (create `kubernetes/overlays/<env>-aws` or patch the existing one):
   - remove `../../../databases/postgresql` and `../../../databases/redis` from `resources`;
   - set `POSTGRES_HOST=<rds endpoint>`, `POSTGRES_SSL=true`, `REDIS_HOST=<redis endpoint>`, `REDIS_TLS=true` in `app-config`;
   - Secrets `postgres-credentials` / `redis-credentials` come from AWS Secrets Manager via **External Secrets Operator** (`ClusterSecretStore` -> `ExternalSecret`), not from `secrets-create.sh`.
3. **Ingress:** replace the two nginx Ingresses with ALB Ingresses (see `networking/docs/ingress-to-aws-alb.md`).
4. **Argo CD, monitoring:** the same `scripts/argocd-install.sh` / Helm values work; switch Loki to S3 storage and Prometheus to larger volumes.

## Autoscaling mapping

| Layer | Local | EKS |
|---|---|---|
| Pods | HPA (CPU 70%) with metrics-server | same |
| Nodes | none (fixed 2 workers) | Cluster Autoscaler discovers node groups by the `k8s.io/cluster-autoscaler/*` tags set in `modules/eks`; node group `min/max` bound the range |
| Design alternative | | Karpenter (faster, bin-packing, spot-friendly); not used here to keep the stack simple |

## Cost and safety notes

- NAT gateways, EKS control plane, RDS Multi-AZ and ElastiCache are billed hourly. The `stage` environment uses a single NAT gateway, a single-AZ database and one cache node; `prod` uses per-AZ NAT, Multi-AZ RDS and a replicated cache.
- `public_endpoint_cidrs` has no default: you must choose which networks can reach the Kubernetes API.
- RDS has `deletion_protection` in prod and a final snapshot; the state bucket has `prevent_destroy`.
- Replace `AdministratorAccess` on the CI role (bootstrap variable) with a scoped policy before real use.
