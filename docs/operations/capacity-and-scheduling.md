# Capacity, resources and scheduling policy

## Resource assumptions (per container)

| Workload | requests (cpu / mem) | limits (cpu / mem) | Why |
|---|---|---|---|
| api-gateway, products, orders | 100m / 128Mi | 300m / 256Mi | Node.js idles around 60-90 MiB; headroom for bursts and JSON parsing |
| auth-service | 100m / 128Mi | 300m / 256Mi | bcrypt is CPU-bound for short bursts |
| payments-service | 50m / 64Mi | 200m / 192Mi | simulation: tiny |
| frontend (nginx) | 25m / 32Mi | 100m / 64Mi | static files |
| PostgreSQL (+ exporter) | 100m / 256Mi (+25m/32Mi) | 500m / 512Mi (+100m/64Mi) | sample workload |
| Redis (+ exporter) | 50m / 64Mi (+25m/24Mi) | 200m / 192Mi (+100m/48Mi) | `maxmemory 128mb` keeps it inside the limit |
| RabbitMQ | 100m / 384Mi | 500m / 768Mi | Erlang VM baseline; memory watermark 0.6 of the limit |

These are *starting points for a demo*, not measured values: tune them from the dashboards.

## Quota arithmetic (worst case = every HPA at max + one extra Pod per Deployment for a rolling update)

| | dev | stage | prod |
|---|---:|---:|---:|
| HPA max replicas | 3 | 4 | 6 |
| Pods (worst case, incl. data stores) | 27 | 33 | 45 |
| requests.cpu needed / quota | 2.20 / 3 | 2.67 / 4 | 3.63 / 6 |
| requests.memory needed / quota | 3.1Gi / 4Gi | 3.7Gi / 6Gi | 4.9Gi / 8Gi |
| limits.cpu needed / quota | 7.4 / 8 | 8.9 / 10 | 11.9 / 16 |
| limits.memory needed / quota | 6.5Gi / 8Gi | 7.8Gi / 12Gi | 10.3Gi / 16Gi |
| pod quota | 40 | 60 | 80 |

A quota is a *ceiling*: a laptop will run out of real memory long before dev reaches its quota. The numbers keep the namespaces internally consistent (HPA can always scale to its maximum without being rejected).

## LimitRange

Per environment (`infrastructure/limit-ranges/<env>`): default request 50m/64Mi, default limit 200-300m / 256-384Mi, min 10m/16Mi, max 1-2 CPU / 1-2Gi, PVC 1Gi to 10-50Gi. A container that forgets its resources is given defaults instead of becoming "unbounded".

## Placement policy

| Mechanism | Setting | Effect |
|---|---|---|
| `nodeSelector` | `workload-type: general`, `kubernetes.io/os: linux` | application and data Pods run on workers only |
| Control-plane taint | default `node-role.kubernetes.io/control-plane:NoSchedule` | blocks anything without a toleration |
| `podAntiAffinity` (preferred, hostname) | weight 100 | replicas of one service spread over nodes when possible |
| `topologySpreadConstraints` (zone, `ScheduleAnyway`, maxSkew 1) | | replicas spread over the two simulated zones |
| Tolerations | `not-ready` / `unreachable` for 60 s | faster failover than the 300 s default |
| `PriorityClass` | `data-critical` (200000) > `business-critical` (100000) > `standard` (10000, default) | under pressure data stores are evicted last, ad-hoc Pods first |

Preferred (soft) rules are deliberate: with only two workers, *required* anti-affinity would make rolling updates impossible (the surge Pod could not be placed).

## Dedicating nodes (pattern, not enabled)

```bash
kubectl taint nodes <node> dedicated=data:NoSchedule
kubectl label nodes <node> workload-type=data
```
then add the matching `toleration` and `nodeSelector: workload-type: data` to the StatefulSets.
