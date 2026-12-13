# Operations runbook

All commands: replace `dev` with `stage` / `prod`. Context shortcut: `K="kubectl --context kind-dev-cluster -n ecommerce"`.

## Daily checks

```bash
make clusters-status
make app-status ENV=dev
$K get pods | grep -v Running            # anything not Running?
$K top pods                              # needs metrics-server
$K get events --sort-by=.lastTimestamp | tail -20
```
Dashboards: *Cluster Overview*, *Kubernetes Workload Health*, *Application Performance*. Alerts: Slack `#ops-critical` / `#ops-alerts` (see [alerting.md](alerting.md)).

## Releasing

1. Merge to `main` -> CI publishes images -> `deploy-dev` commits the tag -> Argo CD syncs dev automatically.
2. Verify dev (dashboards, smoke test below). `deploy-stage` copies the tag to stage; sync it in Argo CD (`argocd app sync ecommerce-stage`).
3. Run the production workflow (`Deploy to Production`), approve it, then sync prod in Argo CD within the sync window.

Smoke test:
```bash
curl -fsS http://api.dev.local:8081/api/products | head -c 200
curl -fsS -o /dev/null -w '%{http_code}\n' http://shop.dev.local:8081/healthz
```

## Rollback
See [../deployment/gitops-and-promotion.md](../deployment/gitops-and-promotion.md) - `git revert` of the deploy commit is the standard path.

## Scaling

```bash
$K get hpa
# manual, temporary (HPA will take over again):
$K scale deployment/api-gateway --replicas=4
# permanent: change replicas / maxReplicas in kubernetes/overlays/<env>/kustomization.yaml and commit
```

## Draining a node (maintenance)

```bash
kubectl --context kind-prod-cluster drain prod-cluster-worker --ignore-daemonsets --delete-emptydir-data
# PodDisruptionBudgets (maxUnavailable: 1) make the drain evict gateway/services one at a time
kubectl --context kind-prod-cluster uncordon prod-cluster-worker
```
Data-store Pods have no PDB (single replica): draining the node hosting them causes a short outage. That is a documented limitation of the single-node data stores.

## Rotating secrets

Application secrets (`app-secrets`): `scripts/secrets-create.sh <env> --rotate`, then restart the services (`kubectl rollout restart deployment -l app.kubernetes.io/part-of=enterprise-k8s-platform`). All JWTs are invalidated (users must log in again). **Do not rotate `postgres-credentials` this way on an initialised database** (see troubleshooting 13). On AWS use Secrets Manager rotation + External Secrets.

## Useful one-liners

```bash
$K logs deploy/orders-service --tail=100 -f                 # logs (JSON lines)
$K port-forward svc/rabbitmq 15672:15672                    # RabbitMQ management UI (credentials: secret rabbitmq-credentials)
$K exec -it postgresql-0 -c postgresql -- psql -U ecommerce -d orders_db
$K auth can-i get secrets --as=jane --as-group=platform:ecommerce-deployers   # RBAC check (expect "no")
```
