# Pods stuck in Pending

> **Simulated output.** Illustrative example of what you would typically see; your names, ages and IPs will differ. Nothing here was captured from a live cluster.

## 1. Symptoms

Pods stay `Pending`; no container is created.

## 2. Diagnostic commands

**1. List pending pods**

```bash
kubectl --context kind-dev-cluster -n ecommerce get pods --field-selector=status.phase=Pending
```

Expected output *(simulated)*:

```text
NAME                              READY   STATUS    RESTARTS   AGE
products-service-6f8c7d5b9-q9w2e  0/1     Pending   0          6m
```

**2. Read the scheduler's reason**

```bash
kubectl --context kind-dev-cluster -n ecommerce describe pod products-service-6f8c7d5b9-q9w2e | sed -n '/Events:/,$p'
```

Expected output *(simulated)*:

```text
  Warning  FailedScheduling  6m  default-scheduler  0/3 nodes are available: 1 node(s) had untolerated taint {node-role.kubernetes.io/control-plane: }, 2 Insufficient memory.
```

**3. Check node capacity vs requests**

```bash
kubectl --context kind-dev-cluster describe nodes | grep -A8 'Allocated resources'
```

Expected output *(simulated)*:

```text
  Resource           Requests      Limits
  cpu                1850m (46%)   5200m (130%)
  memory             3400Mi (87%)  6100Mi (156%)
```

**4. Check quota (pod rejected rather than pending?)**

```bash
kubectl --context kind-dev-cluster -n ecommerce describe resourcequota ecommerce-quota
```

Expected output *(simulated)*:

```text
requests.memory  3900Mi  4Gi
```

## 3. Root-cause possibilities

- Insufficient CPU/memory on the two workers (Docker Desktop memory too small for three clusters).
- Unbound PersistentVolumeClaim (see 09).
- `nodeSelector`/affinity matches no node (`workload-type: general`).
- Namespace ResourceQuota exhausted (pods are then *rejected*, with events on the ReplicaSet).

## 4. Resolution steps

1. Free capacity: delete unused clusters (`make clusters-delete ENV=stage`), raise Docker Desktop memory, or lower replicas in the overlay.
2. Quota: raise it in `infrastructure/resource-quotas/<env>/quota.yaml` and `make infra-apply`.
3. Selector mismatch: `kubectl get nodes --show-labels`.

## 5. Prevention

- Run only the clusters you need locally.
- Keep quota arithmetic documented (docs/operations/capacity-and-scheduling.md).
- Alert on `kube_pod_status_phase{phase="Pending"}` lasting > 10m.
