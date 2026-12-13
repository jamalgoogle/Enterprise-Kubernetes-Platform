# HPA not scaling

> **Simulated output.** Illustrative example of what you would typically see; your names, ages and IPs will differ. Nothing here was captured from a live cluster.

## 1. Symptoms

Load is high but replica count stays flat; HPA shows `<unknown>` targets or `ScalingLimited`.

## 2. Diagnostic commands

**1. HPA status and conditions**

```bash
kubectl --context kind-dev-cluster -n ecommerce describe hpa api-gateway
```

Expected output *(simulated)*:

```text
Metrics:  ( current / target )
  resource cpu on pods  (as a percentage of request):  <unknown> / 70%
Conditions:
  AbleToScale     True
  ScalingActive   False  FailedGetResourceMetric  the HPA was unable to compute the replica count: failed to get cpu utilization: unable to get metrics for resource cpu
```

**2. Is metrics-server running and serving?**

```bash
kubectl --context kind-dev-cluster -n kube-system get deploy metrics-server; kubectl --context kind-dev-cluster get apiservice v1beta1.metrics.k8s.io
```

Expected output *(simulated)*:

```text
NAME                     SERVICE                      AVAILABLE
v1beta1.metrics.k8s.io   kube-system/metrics-server   False (FailedDiscoveryCheck)
```

**3. Does `kubectl top` work?**

```bash
kubectl --context kind-dev-cluster top nodes
```

Expected output *(simulated)*:

```text
error: Metrics API not available
```

**4. Do the containers declare CPU requests?**

```bash
kubectl --context kind-dev-cluster -n ecommerce get deploy api-gateway -o jsonpath='{.spec.template.spec.containers[0].resources.requests}'
```

Expected output *(simulated)*:

```text
{"cpu":"100m","memory":"128Mi"}
```

## 3. Root-cause possibilities

- metrics-server not installed or failing TLS to kubelets (Kind needs `--kubelet-insecure-tls`; included in `helm/monitoring/metrics-server-values.yaml`).
- Containers have no CPU **requests** (utilisation is relative to requests).
- Already at `maxReplicas`, or quota/capacity blocks new Pods (`ScalingLimited`).
- Scale-up policy (max 2 Pods/min) and stabilisation windows make it look slow.
- Load is not CPU-bound (use custom/external metrics, e.g. request rate).

## 4. Resolution steps

1. `make infra-apply ENV=dev` (installs metrics-server).
2. Add requests; raise `maxReplicas`; add quota headroom.
3. Generate load: `kubectl -n ecommerce run load --rm -it --image=busybox -- sh -c 'while true; do wget -qO- http://api-gateway:3000/healthz; done'`.

## 5. Prevention

- Alert `HPAMaxedOut` (already defined).
- Keep requests realistic: HPA percentages are relative to them.
