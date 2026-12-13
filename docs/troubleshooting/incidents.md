# Simulated incident scenarios

> **Simulated output.** Illustrative example of what you would typically see; your names, ages and IPs will differ. Nothing here was captured from a live cluster.

Each scenario is a *tabletop exercise*: read the timeline, try to predict the next step, then compare with the recovery.

---

## Incident 1: a bad release reaches DEV (and is stopped there)

**Context:** CI published commit `a1b2c3d4e5f6`. `deploy-dev.yml` committed the new tag to `kubernetes/overlays/dev`. Argo CD auto-synced.

| Time | What happens | Signal |
|---|---|---|
| 10:02 | New `orders-service` ReplicaSet created | `kubectl get rs` shows 1 new, 1 old |
| 10:03 | New Pod fails readiness: a startup error in the new version (for example a failing schema change) | `describe pod`: `Readiness probe failed: 503` |
| 10:03 | Old Pod keeps serving (`maxUnavailable: 0`) | No user impact |
| 10:12 | `DeploymentDegraded` (warning) fires after 10 min | Slack `#ops-alerts` |
| 10:13 | **Known gap:** `deploy-stage.yml` triggers when the *Deploy to Dev* workflow succeeds, and that workflow only commits the tag - it does not wait for Argo CD health. Stage promotion therefore is NOT automatically blocked | Close the gap: implement the `argocd app wait` hook in `_promote.yml` (set `ARGOCD_ENABLED=true`), or require reviewers on the `stage` GitHub Environment |

**Recovery:**
1. `git revert <deploy commit>` and push to `main` (Argo CD re-syncs the previous tag).
2. Confirm: `kubectl -n ecommerce rollout status deployment/orders-service`.
3. Reproduce locally: `make images-build ENV=dev TAG=a1b2c3d4e5f6` then inspect logs.

**What this shows:** readiness probes + `maxUnavailable: 0` keep users safe from a bad release, and it shows why the promotion pipeline must wait for real health (the documented gap above) before moving to the next environment.

---

## Incident 2: PostgreSQL volume fills up (STAGE)

| Time | What happens | Signal |
|---|---|---|
| 02:10 | Order volume test fills the data volume to 86% | `PersistentVolumeAlmostFull` (warning) |
| 02:55 | Nobody acts; volume reaches 100% | `orders-service` p95 latency climbs, 5xx begin |
| 03:00 | `HighErrorRate` (critical) fires | Slack `#ops-critical` |
| 03:02 | Logs: `could not extend file: No space left on device` | Loki: `{namespace="ecommerce",app="orders-service"} |= "space"` |

**Recovery:**
1. Stop the bleeding: scale the writers down (`kubectl -n ecommerce scale deploy/orders-service --replicas=0`) or enable read-only mode at the gateway.
2. Free space (delete test rows, `VACUUM FULL` of the bloated table) or expand the volume (EBS: edit the PVC; Kind local-path cannot expand - recreate).
3. Scale writers back up; watch the *Database & Messaging* dashboard.
4. Post-incident: raise the alert earlier (70%), add auto-expanding storage (RDS `max_allocated_storage`), add a retention job.

**What this shows:** why warning alerts must have an owner, and why production uses RDS storage autoscaling.

---

## Incident 3: payments callback fails, orders stay PENDING (PROD)

**Context:** a NetworkPolicy change removed the `payments-service -> orders-service` egress rule.

| Time | What happens | Signal |
|---|---|---|
| 14:20 | Policy change synced | Argo CD sync success |
| 14:21 | Payments succeed, but the callback to Orders times out (3 s) | payments logs: `failed to notify orders-service`; responses contain `callbackDelivered:false` |
| 14:22 | Customers see orders stuck in `PENDING`; payments table shows `SUCCEEDED` | No 5xx anywhere, so `HighErrorRate` does **not** fire |
| 14:40 | Support ticket; engineer queries Loki: `{app="payments-service"} |= "failed to notify"` | Found |

**Recovery:**
1. `kubectl -n ecommerce describe networkpolicy allow-payments-service` shows the missing orders egress; revert the commit.
2. Reconcile stuck orders: payments are authoritative - for each `SUCCEEDED` payment with a `PENDING` order, call `PATCH /orders/:id/status` as admin with `PAID` (idempotent).
3. Add a business-level alert (orders older than 5 minutes in `PENDING`) - a metric/alert gap this incident exposes.

**What this shows:** technical health is not business health; and every service call needs its network edge (troubleshooting guide 05).
