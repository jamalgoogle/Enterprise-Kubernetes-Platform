# terraform/aws-eks

AWS production architecture for the platform. **Not used by the local Kind simulation.** Full explanation: [`docs/deployment/aws-eks.md`](../../docs/deployment/aws-eks.md).

```text
bootstrap/                 one-time: S3 state bucket (versioned, KMS, TLS-only) + GitHub OIDC role
modules/
  network/                 VPC, public/private subnets over 3 AZs, NAT, flow logs   (wraps terraform-aws-modules/vpc)
  eks/                     EKS, managed node groups, KMS secrets encryption, IRSA roles (wraps terraform-aws-modules/eks + iam)
  ecr/                     immutable, scanned, KMS-encrypted repositories (optional mirror)
  rds/                     PostgreSQL 16, Multi-AZ option, encryption, forced SSL, Secrets Manager-managed password
  elasticache/             Redis replication group with TLS + AUTH token
  dns-acm/                 ACM certificate validated in Route 53
  addons/                  Helm: AWS Load Balancer Controller, metrics-server, Cluster Autoscaler; gp3 StorageClass
  platform/                composes the building blocks for ONE environment
environments/
  stage/  prod/            thin roots: provider, S3 backend, inputs, outputs
```

Requirements: Terraform >= 1.10 (S3 native state locking, no DynamoDB table), AWS provider ~> 5.80.

Quality gates in CI (`terraform.yml`): `terraform fmt -check`, `terraform validate` per environment (without backend), Trivy config scan, `plan` (when `AWS_ROLE_ARN` is configured), `apply` only through a protected GitHub Environment using the saved plan file.

No credentials, state files or `*.tfvars` are committed (`.gitignore`); only `terraform.tfvars.example`.
