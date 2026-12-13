# High CPU or memory usage

> **Simulated output.** Illustrative example of what you would typically see; your names, ages and IPs will differ. Nothing here was captured from a live cluster.

## 1. Symptoms

`HighCPUUsage` / `HighMemoryUsage` alerts, throttled latency, `OOMKilled` restarts.

## 2. Diagnostic commands

**1. Top consumers (needs metrics-server)**

```bash
kubectl --context kind-prod-cluster -n ecommerce top pods --sort-by=cpu
```

Expected output *(simulated)*:

```text
NAME                            CPU(cores)   MEMORY(bytes)
api-gateway-6d8f9c7b5-4xk2p     281m         203Mi
products-service-7b6c8d9f4-t8w5m 144m        171Mi
```

**2. Limits vs usage for one Pod**

```bash
kubectl --context kind-prod-cluster -n ecommerce get pod api-gateway-6d8f9c7b5-4xk2p -o jsonpath='{.spec.containers[0].resources}'
```

Expected output *(simulated)*:

```text
{"limits":{"cpu":"300m","memory":"256Mi"},"requests":{"cpu":"100m","memory":"128Mi"}}
```

**3. Was it OOMKilled?**

```bash
kubectl --context kind-prod-cluster -n ecommerce get pod -o jsonpath='{range .items[*]}{.metadata.name}{"  "}{.status.containerStatuses[0].lastState.terminated.reason}{"\n"}{end}'
```

Expected output *(simulated)*:

```text
orders-service-...  OOMKilled
```

**4. Is the HPA reacting?**

```bash
kubectl --context kind-prod-cluster -n ecommerce get hpa
```

Expected output *(simulated)*:

```text
NAME          REFERENCE                TARGETS   MINPODS   MAXPODS   REPLICAS
api-gateway   Deployment/api-gateway   94%/70%   3         6         6
```

## 3. Root-cause possibilities

- Traffic spike (legitimate) and HPA already at `maxReplicas`.
- CPU limit too low -> throttling (high latency without high usage).
- Memory leak or large payloads.
- Event-loop blocking work (e.g. bcrypt rounds too high in auth-service).
- Noisy neighbour on the node.

## 4. Resolution steps

1. Scale: raise `maxReplicas` in the overlay patch, or increase limits after confirming with `kubectl top`.
2. Leak: heap metrics (`nodejs_heap_size_used_bytes`) on the Application Performance dashboard; take a heap snapshot in a non-prod copy.
3. Check node pressure on the Node Health dashboard; add nodes (Cluster Autoscaler on EKS).

## 5. Prevention

- Load-test in stage before release.
- Right-size from real metrics; review quotas (docs/operations/capacity-and-scheduling.md).
- Alert at 85% CPU / 90% memory of *limits* (already defined).
