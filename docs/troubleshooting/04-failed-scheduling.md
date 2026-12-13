# Failed scheduling (affinity, taints, topology)

> **Simulated output.** Illustrative example of what you would typically see; your names, ages and IPs will differ. Nothing here was captured from a live cluster.

## 1. Symptoms

Events show `FailedScheduling` with affinity / taint / topology messages even though resources are available.

## 2. Diagnostic commands

**1. Show scheduling events cluster-wide**

```bash
kubectl --context kind-prod-cluster get events -A --field-selector reason=FailedScheduling
```

Expected output *(simulated)*:

```text
ecommerce  2m  Warning  FailedScheduling  pod/api-gateway-...  0/3 nodes are available: 3 node(s) didn't match Pod's node affinity/selector.
```

**2. Compare required labels with node labels**

```bash
kubectl --context kind-prod-cluster get nodes -L workload-type,topology.kubernetes.io/zone
```

Expected output *(simulated)*:

```text
NAME                          STATUS   ROLES           WORKLOAD-TYPE   ZONE
prod-cluster-control-plane    Ready    control-plane                   
prod-cluster-worker           Ready    <none>          general         zone-a
prod-cluster-worker2          Ready    <none>          general         zone-b
```

**3. List taints**

```bash
kubectl --context kind-prod-cluster get nodes -o custom-columns=NAME:.metadata.name,TAINTS:.spec.taints[*].key
```

Expected output *(simulated)*:

```text
prod-cluster-control-plane   node-role.kubernetes.io/control-plane
```

## 3. Root-cause possibilities

- Node labels missing (cluster created from a different Kind config).
- A required (not preferred) anti-affinity or topology spread with `DoNotSchedule` and too few nodes.
- Taints without matching tolerations.
- PriorityClass preemption evicting lower-priority Pods under pressure.

## 4. Resolution steps

1. Re-create the cluster from `clusters/<env>/kind-config.yaml` or label nodes: `kubectl label node <n> workload-type=general`.
2. Prefer `preferredDuringScheduling` / `ScheduleAnyway` (what this project uses) unless strict spreading is a hard requirement.
3. Add a toleration or remove the taint.

## 5. Prevention

- `make clusters-validate` asserts labels and zones.
- Keep anti-affinity *preferred* so rollouts never deadlock on a 2-worker cluster.
