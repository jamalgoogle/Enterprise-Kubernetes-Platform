# Backup and recovery

| Data | Local (Kind) | AWS production |
|---|---|---|
| PostgreSQL | manual `pg_dump` (below); PV has `Retain` policy | RDS automated backups + point-in-time recovery (14 days in prod), Multi-AZ failover, final snapshot on delete |
| Redis | cache only: **no backup needed**, data is rebuildable | ElastiCache daily snapshots (3 kept); still treated as a cache |
| RabbitMQ | definitions are in Git (`databases/rabbitmq/configmap.yaml`); messages are transient | Amazon MQ snapshots, or quorum queues across 3 nodes |
| Kubernetes objects | **Git is the backup** (Kustomize + Argo CD) | same; add Velero only for objects that are not in Git |
| Terraform state | n/a | S3 versioning (90 days of old versions) |
| Grafana/Prometheus history | emptyDir/PVC, disposable | persistent volumes; long-term: remote storage |

## PostgreSQL backup and restore (local)

```bash
K="kubectl --context kind-dev-cluster -n ecommerce"
for db in auth_db products_db orders_db payments_db; do
  $K exec postgresql-0 -c postgresql -- sh -c "pg_dump -U \$POSTGRES_USER -Fc $db" > "backup-$db-$(date +%F).dump"
done
```

Restore into an empty database:

```bash
$K exec -i postgresql-0 -c postgresql -- sh -c 'pg_restore -U $POSTGRES_USER -d orders_db --clean --if-exists' < backup-orders_db-2026-12-12.dump
```

Dumps contain customer data: store them encrypted, off the cluster, with a retention policy, and **test restores regularly** (an untested backup is not a backup).

## Disaster scenarios

| Scenario | Recovery |
|---|---|
| Lost a namespace's objects | Argo CD re-syncs from Git; recreate Secrets (`make secrets-create`) |
| Corrupted/lost PostgreSQL volume | recreate StatefulSet + PVC; restore latest dump; services reconnect automatically |
| Lost a whole cluster | `make bootstrap ENV=<env>`; restore data from dump; (AWS: `terraform apply` + RDS snapshot restore) |
| Bad data written by a bug | restore to a *new* database from backup/PITR, compare, repair; do not restore over live data blindly |

Define and rehearse an **RPO/RTO** per environment. Example targets for production: RPO <= 5 minutes (RDS PITR), RTO <= 1 hour.
