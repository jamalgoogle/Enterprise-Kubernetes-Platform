# Troubleshooting guide

Every guide follows the same structure: **symptoms -> diagnostic commands (with example output) -> root causes -> resolution -> prevention**.

All command examples target the **dev** cluster (`--context kind-dev-cluster`). Substitute `kind-stage-cluster` / `kind-prod-cluster`; on EKS use your own context. Namespaces: `ecommerce` (app), `monitoring`, `ingress-nginx`, `argocd`, `platform`.

> **Simulated output.** Illustrative example of what you would typically see; your names, ages and IPs will differ. Nothing here was captured from a live cluster.

| # | Problem | Guide |
|---|---|---|
| 01 | Pod CrashLoopBackOff | [01-crashloopbackoff.md](01-crashloopbackoff.md) |
| 02 | ImagePullBackOff / ErrImagePull | [02-imagepullbackoff.md](02-imagepullbackoff.md) |
| 03 | Pods stuck in Pending | [03-pending-pods.md](03-pending-pods.md) |
| 04 | Failed scheduling (affinity, taints, topology) | [04-failed-scheduling.md](04-failed-scheduling.md) |
| 05 | Service connectivity failures | [05-service-connectivity.md](05-service-connectivity.md) |
| 06 | DNS resolution problems | [06-dns-problems.md](06-dns-problems.md) |
| 07 | Ingress routing problems | [07-ingress-routing.md](07-ingress-routing.md) |
| 08 | Failed deployments / rollouts | [08-failed-deployments.md](08-failed-deployments.md) |
| 09 | PersistentVolume / PersistentVolumeClaim issues | [09-persistent-volume-issues.md](09-persistent-volume-issues.md) |
| 10 | Argo CD synchronisation failures | [10-argocd-sync-failures.md](10-argocd-sync-failures.md) |
| 11 | High CPU or memory usage | [11-high-cpu-memory.md](11-high-cpu-memory.md) |
| 12 | HPA not scaling | [12-hpa-not-scaling.md](12-hpa-not-scaling.md) |
| 13 | Database connectivity failures | [13-database-connectivity.md](13-database-connectivity.md) |

See also: [incidents.md](incidents.md) for three worked, simulated incident timelines and recoveries.
