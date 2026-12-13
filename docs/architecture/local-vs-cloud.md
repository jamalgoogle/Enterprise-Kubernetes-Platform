# Local (Kind) versus cloud (AWS EKS)

**The local environment is an educational simulation. It is not a highly available production cluster.**

| Concern | Local Kind simulation | AWS EKS production design |
|---|---|---|
| Control plane | 1 container per cluster (single point of failure) | Managed, multi-AZ control plane (AWS SLA) |
| Nodes / "zones" | 2 containers on one laptop; zone labels are fake | Managed node groups across 3 real AZs |
| Fault isolation | none (host failure = everything down) | AZ-level isolation |
| Ingress | ingress-nginx via NodePort + Kind port mapping | AWS Load Balancer Controller -> ALB (see `networking/docs/ingress-to-aws-alb.md`) |
| TLS | cert-manager local CA (browser warning) | ACM certificate on the ALB (Route 53 DNS validation) |
| PostgreSQL | single StatefulSet Pod, local-path volume | RDS PostgreSQL, Multi-AZ, automated backups, encryption |
| Redis | single StatefulSet Pod | ElastiCache replication group, TLS + AUTH |
| RabbitMQ | single StatefulSet Pod | Amazon MQ for RabbitMQ (cluster) or a quorum-queue cluster |
| Storage | `rancher.io/local-path` | EBS gp3 via the EBS CSI driver (expandable, encrypted) |
| Autoscaling | HPA works; no node autoscaling | HPA + Cluster Autoscaler on node groups |
| Secrets | random Secrets created by `secrets-create.sh` | External Secrets Operator + AWS Secrets Manager, KMS envelope encryption |
| Identity for pods | none needed | IRSA (IAM Roles for Service Accounts) |
| Logs/metrics storage | local PVC / emptyDir | S3-backed Loki, remote-write or managed Prometheus |
| NAT / egress | host network | NAT gateways per AZ |
| Cost | free | real money; see Terraform variables for sizing |

## What the local setup CAN demonstrate

Rolling updates, probes, graceful shutdown, HPA (CPU-based), PodDisruptionBudgets, quotas and LimitRanges, RBAC, NetworkPolicy enforcement (Calico), Pod Security Standards, GitOps flow, dashboards and alerts, config/secret handling, pod anti-affinity and topology spread *behaviour* (scheduler decisions).

## What it CANNOT demonstrate

True high availability, real AZ failure, load-balancer behaviour, cloud IAM, managed-service failover, cross-AZ latency, multi-node-group autoscaling, production-scale performance.
