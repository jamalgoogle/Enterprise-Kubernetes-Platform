# Cluster inventory

Three **independent** Kind clusters. Nothing is shared between them: separate API server, etcd, nodes, CNI, service CIDR and kubeconfig context.

| Property | dev | stage | prod |
|---|---|---|---|
| Cluster name | `dev-cluster` | `stage-cluster` | `prod-cluster` |
| kubectl context | `kind-dev-cluster` | `kind-stage-cluster` | `kind-prod-cluster` |
| Nodes | 1 control-plane + 2 workers | same | same |
| Node image | `kindest/node:v1.31.4` | same | same |
| API server (host) | `127.0.0.1:6441` | `127.0.0.1:6442` | `127.0.0.1:6443` |
| Ingress HTTP / HTTPS (host) | `8081` / `8441` | `8082` / `8442` | `8083` / `8443` |
| Ingress NodePorts (inside cluster) | `30080` / `30443` | same | same |
| Pod CIDR | `192.168.0.0/16` | same | same |
| Service CIDR | `10.96.0.0/16` | `10.97.0.0/16` | `10.98.0.0/16` |
| Frontend host | `shop.dev.local` | `shop.stage.local` | `shop.example.com` |
| API host | `api.dev.local` | `api.stage.local` | `api.example.com` |
| CNI | Calico `v3.29.1` | same | same |

Why the pod CIDR can be identical: pod networks never leave their own cluster, so overlap is harmless. Service CIDRs differ purely so the inventory is unambiguous.

## Node labels

| Label | Where | Purpose |
|---|---|---|
| `environment=<env>` | all nodes | identifies the cluster; `make clusters-validate` asserts it |
| `workload-type=general` | workers | every workload selects it (control-plane stays free of application Pods) |
| `topology.kubernetes.io/zone=zone-a` / `zone-b` | workers | **simulated** zones, used by topology spread constraints |
| `topology.kubernetes.io/region=local-<env>` | all nodes | simulated region |

The zones are labels only. Both "zones" are Docker containers on the same host, so they do not provide real fault isolation (see [local-vs-cloud.md](local-vs-cloud.md)).

## Namespaces (created in every cluster by `infrastructure/namespaces`)

| Namespace | Contents | Pod Security (enforce / warn) |
|---|---|---|
| `ecommerce` | microservices, PostgreSQL, Redis, RabbitMQ | `restricted` / `restricted` |
| `platform` | cert-manager | `baseline` / `restricted` |
| `monitoring` | Prometheus, Alertmanager, Grafana, Loki, Alloy | `privileged` / `baseline` (node-exporter needs host access) |
| `ingress-nginx` | ingress controller | `baseline` / `restricted` |
| `argocd` | Argo CD | `baseline` / `restricted` |

## Quotas (ecommerce namespace)

| Resource | dev | stage | prod |
|---|---:|---:|---:|
| requests.cpu / limits.cpu | 3 / 8 | 4 / 10 | 6 / 16 |
| requests.memory / limits.memory | 4Gi / 8Gi | 6Gi / 12Gi | 8Gi / 16Gi |
| pods | 40 | 60 | 80 |
| services | 20 | 20 | 30 |
| PVCs / requests.storage | 6 / 20Gi | 8 / 40Gi | 10 / 60Gi |

The arithmetic behind these numbers is in [../operations/capacity-and-scheduling.md](../operations/capacity-and-scheduling.md).

## Day-to-day commands

```bash
make clusters-status         # table: API health, nodes ready, ports
make clusters-validate       # assertions (exit code != 0 on drift)
make context ENV=stage       # switch your interactive kubectl context
```

All scripts address a cluster explicitly with `--context kind-<env>-cluster`; they never use whatever context happens to be current.
