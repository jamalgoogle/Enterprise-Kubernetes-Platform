# Failed deployments / rollouts

> **Simulated output.** Illustrative example of what you would typically see; your names, ages and IPs will differ. Nothing here was captured from a live cluster.

## 1. Symptoms

`kubectl rollout status` hangs or reports `ProgressDeadlineExceeded`; new ReplicaSet never becomes available; Argo CD shows `Degraded`.

## 2. Diagnostic commands

**1. Rollout status**

```bash
kubectl --context kind-dev-cluster -n ecommerce rollout status deployment/orders-service --timeout=60s
```

Expected output *(simulated)*:

```text
Waiting for deployment "orders-service" rollout to finish: 1 out of 2 new replicas have been updated...
```

**2. ReplicaSets and which one is healthy**

```bash
kubectl --context kind-dev-cluster -n ecommerce get rs -l app.kubernetes.io/name=orders-service
```

Expected output *(simulated)*:

```text
NAME                        DESIRED   CURRENT   READY   AGE
orders-service-7c9d8b6f5    1         1         0       4m
orders-service-5b7f9d4c8    2         2         2       2d
```

**3. Why the new Pod is not ready**

```bash
kubectl --context kind-dev-cluster -n ecommerce describe pod -l app.kubernetes.io/name=orders-service | grep -A6 Events
```

Expected output *(simulated)*:

```text
Warning  Unhealthy  Readiness probe failed: HTTP probe failed with statuscode: 503
```

**4. History for rollback**

```bash
kubectl --context kind-dev-cluster -n ecommerce rollout history deployment/orders-service
```

Expected output *(simulated)*:

```text
REVISION  CHANGE-CAUSE
5         <none>
6         <none>
```

## 3. Root-cause possibilities

- New image crashes or fails readiness (bad config, DB schema, missing secret).
- Image tag does not exist.
- ResourceQuota / insufficient capacity for the surge Pod.
- Strict anti-affinity (not used here) blocking scheduling.

## 4. Resolution steps

1. **Rollback (GitOps, preferred):** `git revert <deploy commit>` on the overlay and push; Argo CD re-syncs to the previous tag.
2. **Emergency rollback:** `kubectl -n ecommerce rollout undo deployment/orders-service` (Argo CD `selfHeal` will revert this on dev - disable auto-sync first: `argocd app set ecommerce-dev --sync-policy none`).
3. Then fix forward in Git.

## 5. Prevention

- `maxUnavailable: 0` + readiness probes (already set) keep old Pods serving while a bad release fails.
- Promote dev -> stage -> prod so failures surface early.
- Keep `revisionHistoryLimit: 5` (already set).
