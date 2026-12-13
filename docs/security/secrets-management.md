# Secrets management

## Rules enforced by this repository

1. **No real credentials in Git.** `.gitignore` blocks `.env*`, keys, certificates and `security/secrets/*` (except `*.example`). Gitleaks runs in CI on every push.
2. **No secrets in images.** Dockerfiles contain none; services read configuration from environment variables at run time.
3. **No secrets in logs.** The shared logger redacts any key matching `pass|secret|token|authorization|cookie|card`. Payments never receive card data.
4. **Separation:** non-sensitive settings -> ConfigMap `app-config`; sensitive -> Secrets (`app-secrets`, `postgres-credentials`, `redis-credentials`, `rabbitmq-credentials`).
5. **Independent per environment:** every cluster generates its own random values.

| Secret | Keys | Consumed by |
|---|---|---|
| `app-secrets` | `JWT_SECRET`, `INTERNAL_SERVICE_TOKEN`, `ADMIN_PASSWORD` | gateway, auth (+ internal token: products, orders, payments) |
| `postgres-credentials` | `POSTGRES_USER`, `POSTGRES_PASSWORD` | PostgreSQL, exporter, auth/products/orders/payments |
| `redis-credentials` | `REDIS_PASSWORD` | Redis, exporter, products |
| `rabbitmq-credentials` | `RABBITMQ_DEFAULT_USER`, `RABBITMQ_DEFAULT_PASS` | RabbitMQ, orders |
| `alertmanager-slack` | `url` | Alertmanager |
| `grafana-admin` | `admin-user`, `admin-password` | Grafana |

## How local secrets are supplied

`make secrets-create ENV=dev` (script `scripts/secrets-create.sh`) generates random values with `openssl rand` and creates the Secrets **directly in the cluster**. Existing secrets are never overwritten; values are never printed. Templates showing the shape live in `security/secrets/*.example`.

Read one when you need it:
```bash
kubectl --context kind-dev-cluster -n ecommerce get secret app-secrets -o jsonpath='{.data.ADMIN_PASSWORD}' | base64 -d
```

## Encryption at rest (production requirements)

Kubernetes Secrets are only base64-encoded objects in etcd. For production:

- **EKS:** envelope encryption of Secrets with a customer-managed KMS key (enabled in `modules/eks`: `create_kms_key = true`). EBS volumes (`encrypted: "true"` in the StorageClass), RDS (`storage_encrypted`), ElastiCache (`at_rest_encryption_enabled`) and the S3 state bucket (KMS) are encrypted.
- **Source of truth outside the cluster:** AWS Secrets Manager (RDS manages its own master password there; the Redis token is stored by Terraform). Sync into Kubernetes with the **External Secrets Operator**:

```yaml
# sketch - requires the External Secrets Operator and a ClusterSecretStore named aws-secrets-manager
apiVersion: external-secrets.io/v1beta1
kind: ExternalSecret
metadata: {name: redis-credentials, namespace: ecommerce}
spec:
  refreshInterval: 1h
  secretStoreRef: {name: aws-secrets-manager, kind: ClusterSecretStore}
  target: {name: redis-credentials}
  data:
    - secretKey: REDIS_PASSWORD
      remoteRef: {key: enterprise-k8s-platform-prod-redis/redis-auth-token}
```
- **GitOps-friendly alternative:** Sealed Secrets or SOPS (encrypted values may then be committed).
- **Access control:** RBAC grants nobody except admins `get secrets` in `ecommerce` (the `ecommerce-deployer` role has none); on AWS use IRSA with least-privilege `secretsmanager:GetSecretValue` on specific ARNs.
- **Rotation:** automate (Secrets Manager rotation); applications must tolerate restarts. Rotating the JWT secret logs everyone out; rotating the internal token needs all services restarted together.

## Known weaknesses of the local setup

- The Redis password appears in the container's process arguments (`redis-server --requirepass ...`); acceptable locally, use a config file mounted from a Secret in production.
- One shared database role is used by all four services locally; with RDS create one role per database.
- The internal token is a single shared secret; a service mesh with mTLS would replace it.
