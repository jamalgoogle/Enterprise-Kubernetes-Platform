# Pod CrashLoopBackOff

> **Simulated output.** Illustrative example of what you would typically see; your names, ages and IPs will differ. Nothing here was captured from a live cluster.

## 1. Symptoms

A Pod's status is `CrashLoopBackOff`; restarts keep increasing; the `PodCrashLooping` alert fires.

## 2. Diagnostic commands

**1. List the pods and restarts**

```bash
kubectl --context kind-dev-cluster -n ecommerce get pods
```

Expected output *(simulated)*:

```text
NAME                              READY   STATUS             RESTARTS      AGE
orders-service-7c9d8b6f5-x2k4q    0/1     CrashLoopBackOff   6 (45s ago)   9m
```

**2. Read the logs of the PREVIOUS (crashed) container**

```bash
kubectl --context kind-dev-cluster -n ecommerce logs orders-service-7c9d8b6f5-x2k4q --previous
```

Expected output *(simulated)*:

```text
{"level":"error","service":"orders-service","msg":"fatal startup error","error":"Missing required environment variable: INTERNAL_SERVICE_TOKEN"}
```

**3. Check the exit code and reason**

```bash
kubectl --context kind-dev-cluster -n ecommerce describe pod orders-service-7c9d8b6f5-x2k4q | sed -n '/Last State/,/Ready:/p'
```

Expected output *(simulated)*:

```text
    Last State:     Terminated
      Reason:       Error
      Exit Code:    1
    Ready:          False
```

**4. Verify the referenced Secret / ConfigMap exist**

```bash
kubectl --context kind-dev-cluster -n ecommerce get secret app-secrets postgres-credentials
```

Expected output *(simulated)*:

```text
Error from server (NotFound): secrets "app-secrets" not found
```

## 3. Root-cause possibilities

- Missing Secret or ConfigMap key (most common here: `make secrets-create` was never run).
- Application bug at startup (unhandled exception, bad config value).
- `OOMKilled` (exit code 137): memory limit too low.
- Liveness probe failing: the container is killed repeatedly (events show `Liveness probe failed`).
- Dependency unreachable AND the app exits instead of retrying (the services here retry the database for ~2 minutes).

## 4. Resolution steps

1. Missing secret: `make secrets-create ENV=dev`, then `kubectl -n ecommerce rollout restart deployment/orders-service`.
2. Bad config: fix `kubernetes/overlays/<env>/kustomization.yaml` literals, commit, let Argo CD / `make app-deploy` apply.
3. OOMKilled: confirm with `kubectl describe pod` (`Reason: OOMKilled`); raise the memory limit in the base Deployment and re-check the quota/LimitRange.
4. Probe failures: `kubectl describe pod` events; check `/healthz` returns 200 (`kubectl port-forward` then `curl`).

## 5. Prevention

- Keep `app-deploy.sh` pre-flight check for Secrets (already included).
- Alert `PodCrashLooping` (already defined) pages before users notice.
- Roll out via Argo CD with `maxUnavailable: 0` (already set) so a crash-looping new version never replaces healthy Pods.
