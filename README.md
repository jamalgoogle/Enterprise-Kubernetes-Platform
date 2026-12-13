# enterprise-k8s-platform

A complete, portfolio-grade **Kubernetes platform for a microservices e-commerce application**, built to show how an engineering team designs, deploys, secures, operates, monitors and continuously delivers software across **Development, Staging and Production**.

- **Local simulation:** three fully independent [Kind](https://kind.sigs.k8s.io/) clusters (`dev-cluster`, `stage-cluster`, `prod-cluster`).
- **Production design:** an AWS EKS architecture written in Terraform (VPC, EKS, RDS, ElastiCache, ALB controller, ACM, IRSA, remote state).
- **Everything in Git:** application code, Dockerfiles, Kubernetes manifests, Helm chart, GitOps definitions, CI/CD, monitoring, runbooks.

> **Honesty box - read this first.**
> - The local Kind setup is an **educational simulation**. It is *not* a highly available production cluster (see [docs/architecture/local-vs-cloud.md](docs/architecture/local-vs-cloud.md)).
> - This repository was generated and checked **offline**. The application code was actually run (unit tests, integration tests against PostgreSQL, an end-to-end smoke test) and manifests/Helm/shell/workflows/Terraform formatting were linted and schema-validated. **No Kind cluster, Docker build, Helm install, Argo CD sync or AWS deployment was executed by the author.** See [Verification status](#verification-status).
> - Payments are **simulated**. No payment processor is integrated and no card data is ever collected or stored.

---

## Table of contents

1. [Business use case](#1-business-use-case)
2. [Quick start](#2-quick-start)
3. [Architecture](#3-architecture)
4. [Technology stack and versions](#4-technology-stack-and-versions)
5. [Repository structure, explained](#5-repository-structure-explained)
6. [How the project is built: phases 01-15](#6-how-the-project-is-built-phases-01-15)
7. [Scripts and Makefile reference](#7-scripts-and-makefile-reference)
8. [Configuration and secrets](#8-configuration-and-secrets)
9. [Security architecture](#9-security-architecture)
10. [Monitoring, logging and alerting architecture](#10-monitoring-logging-and-alerting-architecture)
11. [CI/CD and GitOps](#11-cicd-and-gitops)
12. [AWS production architecture](#12-aws-production-architecture)
13. [Troubleshooting](#13-troubleshooting)
14. [Limitations and assumptions](#14-limitations-and-assumptions)
15. [Verification status](#verification-status)
16. [Customising for your own GitHub account](#16-customising-for-your-own-github-account)

---

## 1. Business use case

An online shop needs a platform where:

- customers browse products, register, log in, fill a cart and place orders;
- the shop team ships changes **several times a day** without downtime;
- a bad release is caught in **dev**, then **stage**, long before it reaches **production**;
- the system **scales** under load, **self-heals**, and tells operators **before customers notice** a problem;
- credentials never live in Git and services cannot talk to each other unless explicitly allowed.

This repository is that platform: the shop itself (six deployable components) **and** everything around it that a platform/SRE team owns.

---

## 2. Quick start

Prerequisites: Docker, `kind`, `kubectl`, `helm`, `openssl`. On Windows use **WSL2 or Git Bash**. Full guide: [docs/deployment/local-deployment.md](docs/deployment/local-deployment.md).

```bash
# 1) host names (see the guide for the Windows hosts-file path)
echo '127.0.0.1 shop.dev.local api.dev.local' | sudo tee -a /etc/hosts

# 2) everything for one environment: cluster -> infra -> secrets -> ingress -> images -> app
make bootstrap ENV=dev

# 3) open it
#    http://shop.dev.local:8081     (HTTPS on :8441 uses a local CA, so the browser warns)
make app-status ENV=dev

# optional
make monitoring-deploy ENV=dev     # Prometheus, Grafana, Alertmanager, Loki
make argocd-install   ENV=dev      # GitOps (requires the repo on GitHub)

make help                          # every command
make validate                      # all offline checks (no cluster needed)
```

Run only the environments you need: three clusters need roughly 8-12 GB of RAM.

---

## 3. Architecture

### 3.1 Cluster topology (local)

```mermaid
flowchart TB
  subgraph host["Your machine (Docker)"]
    subgraph dev["dev-cluster  |  API :6441  |  HTTP :8081  HTTPS :8441"]
      d0["control-plane<br/>(NodePorts 30080/30443)"]
      d1["worker<br/>zone-a"]
      d2["worker<br/>zone-b"]
    end
    subgraph stg["stage-cluster  |  API :6442  |  HTTP :8082  HTTPS :8442"]
      s0["control-plane"]
      s1["worker zone-a"]
      s2["worker zone-b"]
    end
    subgraph prd["prod-cluster  |  API :6443  |  HTTP :8083  HTTPS :8443"]
      p0["control-plane"]
      p1["worker zone-a"]
      p2["worker zone-b"]
    end
  end
```

Each cluster has its own API server, etcd, nodes, service CIDR, Calico CNI, kubectl context, ingress controller, Argo CD and monitoring. Details: [cluster-inventory.md](docs/architecture/cluster-inventory.md).

### 3.2 Application (microservices)

```mermaid
flowchart LR
  user([Browser]) -->|HTTPS| ing[NGINX Ingress]
  ing --> fe["frontend<br/>React + nginx"]
  ing --> gw["api-gateway<br/>Express"]
  gw --> auth[auth-service]
  gw --> prod[products-service]
  gw --> ord[orders-service]
  gw --> pay[payments-service]
  ord --> prod
  ord --> pay
  pay -->|status callback| ord
  auth --> pg[("PostgreSQL<br/>4 databases")]
  prod --> pg
  ord --> pg
  pay --> pg
  prod --> redis[("Redis cache")]
  ord -->|events| mq{{RabbitMQ}}
```

| Component | What it does |
|---|---|
| **frontend** | React + TypeScript + Vite SPA served by non-root nginx. Reads its API URL from a runtime `config.js` (a ConfigMap), so **one image is promoted across all environments**. |
| **api-gateway** | The only public API. Verifies JWTs, applies an explicit route allow-list, rate limits, CORS, security headers, request ids, centralised errors, structured logs. |
| **auth-service** | Register/login, bcrypt password hashing, JWT issuing, roles (`customer`, `admin`), admin seeding. |
| **products-service** | Catalogue CRUD, search/filter/pagination, Redis cache-aside, **atomic stock reservation** (no overselling). |
| **orders-service** | Order lifecycle and state machine, calls Products and Payments, compensates stock on failure, publishes `order.*` events to RabbitMQ. |
| **payments-service** | **Simulated** payments: decides success/failure, stores a payment reference, calls Orders back. |
| **PostgreSQL / Redis / RabbitMQ** | Relational data (one database per service), caching, asynchronous messaging (exchange `orders.events`, queues defined declaratively). |

Every Node.js service has: `/healthz` (liveness), `/readyz` (readiness; includes a DB check; returns 503 while shutting down), `/metrics` (Prometheus), JSON logs with secret redaction, graceful shutdown on SIGTERM, a multi-stage non-root Dockerfile, and automated tests. Full detail, API reference and sequence diagram: [application-architecture.md](docs/architecture/application-architecture.md).

### 3.3 Network traffic flow

```mermaid
flowchart LR
  c[Client] -->|"shop.dev.local:8081"| m["Docker port map<br/>host 8081 -> node 30080"]
  m --> np["NodePort Service<br/>ingress-nginx-controller"]
  np --> ic[ingress-nginx Pod]
  ic -->|Host: shop.dev.local| fe[Service frontend :8080]
  ic -->|Host: api.dev.local| gw[Service api-gateway :3000]
  gw --> be["auth / products / orders / payments<br/>(ClusterIP, never exposed)"]
  be --> data[(PostgreSQL / Redis / RabbitMQ)]
```

Inside the cluster, services find each other with Kubernetes DNS (`http://orders-service:3003`). NetworkPolicies allow only the edges drawn above. More: [networking/docs/ingress-flow.md](networking/docs/ingress-flow.md).

### 3.4 CI/CD and GitOps

```mermaid
flowchart LR
  push[Push / PR] --> ci
  subgraph ci["CI (GitHub Actions)"]
    a[Gitleaks] --> b[Validate manifests/Helm/shell]
    b --> c[Lint + unit + integration tests]
    c --> d[Trivy fs + deps audit]
    d --> e[Build x6 + validate + Trivy image]
    e --> f[Publish to GHCR<br/>tag = commit SHA]
  end
  f --> g[Commit tag to overlays/dev]
  g -->|auto sync| ad[Argo CD dev]
  g --> h[Commit tag to overlays/stage]
  h -->|manual sync| as[Argo CD stage]
  h --> i{{Approval gate<br/>GitHub Environment}}
  i --> j[Commit tag to overlays/prod]
  j -->|manual sync + sync window| ap[Argo CD prod]
```

**CI builds and verifies images; GitOps deploys.** CI never has cluster credentials. Promotion = a reviewed Git commit. See [docs/deployment/gitops-and-promotion.md](docs/deployment/gitops-and-promotion.md).

### 3.5 Observability

```mermaid
flowchart LR
  subgraph ecommerce
    apps["Node.js services<br/>/metrics"]
    pgx[postgres-exporter]
    rdx[redis-exporter]
    mqx["RabbitMQ prometheus plugin"]
  end
  ksm[kube-state-metrics] --> prom
  ne[node-exporter] --> prom
  apps --> prom[Prometheus]
  pgx --> prom
  rdx --> prom
  mqx --> prom
  prom -->|alert rules| am[Alertmanager] --> slack[Slack / on-call]
  prom --> graf[Grafana<br/>7 dashboards]
  pods[Pod logs] --> alloy[Grafana Alloy] --> loki[Loki] --> graf
```

### 3.6 AWS EKS (production design)

```mermaid
flowchart TB
  u([Users]) --> r53[Route 53] --> alb["ALB + ACM certificate"]
  subgraph vpc["VPC - 3 Availability Zones"]
    alb
    subgraph priv["Private subnets"]
      eks["EKS managed node groups<br/>apps, Argo CD, monitoring"]
      rds[("RDS PostgreSQL<br/>Multi-AZ")]
      ec[("ElastiCache Redis")]
    end
    nat[NAT gateways]
  end
  alb --> eks --> rds
  eks --> ec
  eks -.IRSA.-> iam[IAM]
  eks -.logs.-> cw[CloudWatch]
```

---

## 4. Technology stack and versions

Versions are pinned once and reused everywhere (scripts read them from `scripts/lib/common.sh`). **Verify chart/image versions with `helm search repo --versions` before relying on them**: they were chosen from knowledge of stable releases, not queried live.

| Area | Choice | Version |
|---|---|---|
| Local Kubernetes | Kind node image | `kindest/node:v1.31.4` (Kubernetes 1.31) |
| CNI | Calico | v3.29.1 |
| Runtime | Node.js (Alpine) | 22 LTS |
| Backend | Express, pg, bcryptjs, jsonwebtoken, prom-client, redis, amqplib, helmet, cors, express-rate-limit | see each `package.json` / lockfile |
| Frontend | React 18.3, TypeScript 5.6, Vite 5.4, Vitest 2.1; nginx-unprivileged | 1.27-alpine |
| Data | PostgreSQL / Redis / RabbitMQ | 16-alpine / 7.4-alpine / 3.13-management-alpine |
| Exporters | postgres-exporter / redis_exporter | v0.15.0 / v1.62.0 |
| Ingress | ingress-nginx chart | 4.11.3 |
| Certificates | cert-manager | v1.16.2 |
| Autoscaling metrics | metrics-server chart | 3.12.2 |
| Observability | kube-prometheus-stack / Loki / Alloy charts | 66.2.1 / 6.22.0 / 0.9.2 |
| GitOps | Argo CD chart | 7.7.5 |
| Config tooling | Kustomize (via kubectl) / Helm | 5.5 / 3.16 |
| IaC | Terraform / AWS provider | >= 1.10 / ~> 5.80 |
| CI | GitHub Actions, GHCR, Trivy, Gitleaks, SonarQube (optional) | |

---

## 5. Repository structure, explained

```text
enterprise-k8s-platform/
├── apps/                    application source, one folder per deployable component
├── clusters/                Kind configuration, one folder per environment
├── infrastructure/          cluster foundation (platform team): namespaces, quotas, RBAC, policies
├── kubernetes/              application manifests: Kustomize base + per-environment overlays
├── databases/               PostgreSQL, Redis, RabbitMQ manifests (local data stores)
├── networking/              ingress controller values, Ingress objects, certificate issuers, docs
├── helm/                    app Helm chart + values for third-party charts
├── gitops/argocd/           Argo CD values, project and per-environment Applications
├── monitoring/              ServiceMonitors, alert rules, dashboards, Alertmanager, Loki/Alloy
├── security/                secret templates, scanner configuration, policy index
├── terraform/aws-eks/       AWS production architecture (bootstrap + modules + environments)
├── .github/                 CI/CD workflows and Dependabot
├── scripts/                 automation (one script per operation) + shared library
├── docs/                    architecture, deployment, operations, security, troubleshooting
├── Makefile                 developer entry point (`make help`)
└── README.md                you are here
```

### 5.1 `apps/`: application source

Each service folder is **independently buildable** (own `package.json`, lockfile, Dockerfile, tests):

| Path | Purpose |
|---|---|
| `apps/<svc>/src/index.js` | process entry: loads config, opens the DB pool (with retry), starts the server, wires graceful shutdown |
| `apps/<svc>/src/app.js` | the Express app factory: routes, validation, error handling. Dependencies are *injected*, which is what makes the unit tests fast and database-free |
| `src/config.js` | typed environment parsing; fails fast on missing required variables |
| `src/repo.js` | all SQL (parameterised queries only) |
| `src/logger.js` | JSON logs, secret redaction, request-id access log |
| `src/metrics.js` | Prometheus registry + HTTP latency histogram |
| `src/internalAuth.js` | internal-token check, role checks, header builder |
| `src/health.js`, `src/server.js` | `/healthz` `/readyz` `/metrics`; start + graceful shutdown |
| `src/errors.js`, `src/env.js`, `src/db.js` | central error handler; env helpers; pg pool + wait-for-db |
| `test/*.test.js` | unit tests (Node's built-in test runner) |
| `test/integration/*` | tests against a real PostgreSQL (auth, products); skipped unless `INTEGRATION_DB_HOST` is set |
| `Dockerfile` | 2-stage build, `npm ci --omit=dev`, runs as UID 10001 |
| `apps/frontend/nginx.conf` | complete nginx config for a non-root, read-only-root container (port 8080) |
| `apps/frontend/public/config.js` | default runtime config; replaced by a ConfigMap in Kubernetes |

The small shared library (logger, metrics, errors...) is **copied** into each service on purpose, so services stay independently deployable (a real team would publish it as an internal package).

### 5.2 `clusters/`

`clusters/<env>/kind-config.yaml`: 1 control-plane + 2 workers; fixed API port; Calico (`disableDefaultCNI`); node labels (`environment`, `workload-type=general`, simulated `zone-a`/`zone-b`); host port mappings to the ingress NodePorts (30080/30443).

### 5.3 `infrastructure/`: the foundation, applied with `make infra-apply`

| Path | Purpose |
|---|---|
| `namespaces/` | `ecommerce`, `platform`, `monitoring`, `ingress-nginx`, `argocd`, with Pod Security Standards labels |
| `resource-quotas/<env>/` | ceilings per environment (consistent with HPA maxima, see capacity doc) |
| `limit-ranges/<env>/` | default/min/max container resources and PVC sizes |
| `storage/` | StorageClass `ecommerce-data` (`Retain`, `WaitForFirstConsumer`) |
| `rbac/` | `ecommerce-viewer` and `ecommerce-deployer` Roles (no Secret access) + group bindings |
| `network-policies/` | default-deny + one allow policy per workload (generated from the call graph) |
| `scheduling/` | PriorityClasses `data-critical` > `business-critical` > `standard` |
| `overlays/<env>/` | composes the above for one environment and adds the `environment`/`managed-by` labels |

### 5.4 `kubernetes/`: the application

- `base/<svc>/`: `serviceaccount`, `deployment`, `service`, `hpa`, `pdb`. **Environment-neutral.** The Deployments contain everything from the "enterprise" checklist: labels/selectors, resources, startup/readiness/liveness probes, `preStop` sleep, rolling update (`maxUnavailable: 0`), non-root + read-only root FS + dropped capabilities + seccomp, anti-affinity, zone spread, priority class, no service-account token.
- `overlays/<env>/kustomization.yaml`: the **only** place environments differ: replicas, HPA bounds, image tags, `app-config` values, frontend runtime config, PVC sizes, and which databases/ingress to include. CI promotes a release by editing `images[].newTag` here.

### 5.5 `databases/`, `networking/`, `helm/`

- `databases/*`: StatefulSets with PVCs, exporters as sidecars, init script (creates the four databases), RabbitMQ definitions (exchange, queues, bindings, dead-letter). Credentials come from Secrets.
- `networking/ingress-nginx/values*.yaml`, `networking/cert-manager/` (self-signed local CA issuers + a Let's Encrypt **template**), `networking/ingress/<env>/` (the two Ingress objects), `networking/docs/` (traffic flow, AWS ALB mapping).
- `helm/application/`: a reusable chart that renders **all six services** with `values.yaml` + `values-dev|stage|prod.yaml` (equivalent to the Kustomize base+overlay; CI renders both). `helm/monitoring/`: values for metrics-server and kube-prometheus-stack.

### 5.6 `gitops/`, `monitoring/`, `security/`

- `gitops/argocd/`: chart values, `AppProject` (guard-rails + a Friday-evening prod deny window), `Application` per environment (dev auto-sync with self-heal; stage/prod manual).
- `monitoring/`: `prometheus/servicemonitors.yaml`, `prometheus/alert-rules.yaml` (16 alerts), `grafana/dashboards/*.json` (7 dashboards), `alertmanager/values.yaml` (routing), `loki/` (Loki + Alloy values).
- `security/`: `*.example` secret templates (placeholders only), Gitleaks/Trivy configuration.

### 5.7 `scripts/`

One script per operation, all `set -euo pipefail`, all addressing clusters with an explicit `--context` (never the current one). Shared helpers, versions and ports live in `scripts/lib/common.sh`.

---

## 6. How the project is built: phases 01-15

| Phase | Goal | Where it lives |
|---|---|---|
| **01** Cluster provisioning | 3 independent clusters + admin tooling | `clusters/`, `scripts/clusters-*.sh`, `switch-context.sh` |
| **02** Infrastructure foundation | namespaces, quotas, limit ranges, labels | `infrastructure/`, [labeling standard](docs/architecture/labeling-standard.md) |
| **03** Containerisation & deployment | services, Dockerfiles, Deployments/Services | `apps/`, `kubernetes/base/` |
| **04** Networking & ingress | ingress-nginx, Ingress, TLS, DNS | `networking/`, `scripts/ingress-deploy.sh` |
| **05** Config & secrets | ConfigMaps/Secrets per environment | `kubernetes/overlays/*`, `scripts/secrets-create.sh`, [secrets doc](docs/security/secrets-management.md) |
| **06** Storage & databases | PostgreSQL, Redis, RabbitMQ with PVCs | `databases/`, `infrastructure/storage/` |
| **07** Scheduling | requests/limits, quotas, affinity, taints/tolerations, priority | [capacity & scheduling](docs/operations/capacity-and-scheduling.md) |
| **08** Reliability | probes, graceful shutdown, rolling updates, HPA, PDB | `kubernetes/base/*`, `helm/monitoring/metrics-server-values.yaml` |
| **09** Security | RBAC, NetworkPolicies, PSS, hardening | [security boundaries](docs/security/security-boundaries.md) |
| **10** Helm | reusable chart + env values | `helm/application/` |
| **11** CI/CD | build, test, scan, publish, promote, approve | `.github/workflows/` |
| **12** GitOps | Argo CD, drift detection, rollback | `gitops/argocd/` |
| **13** Observability | metrics, dashboards, logs, alerts | `monitoring/`, `helm/monitoring/` |
| **14** AWS EKS | Terraform production architecture | `terraform/aws-eks/` |
| **15** Operations | runbooks, troubleshooting, incidents | `docs/operations`, `docs/troubleshooting` |

---

## 7. Scripts and Makefile reference

| `make` target | Script | What it does |
|---|---|---|
| `clusters-create [ENV=]` | `clusters-create.sh` | creates the Kind cluster(s), installs Calico, waits for Ready |
| `clusters-delete [ENV=]` | `clusters-delete.sh` | deletes cluster(s) after confirmation |
| `clusters-status` | `clusters-status.sh` | table of API health, nodes ready, ports |
| `clusters-validate` | `clusters-validate.sh` | asserts nodes, labels, zones, CNI, port mappings (non-zero exit on failure) |
| `context ENV=` | `switch-context.sh` | switch your interactive kubectl context |
| `infra-apply ENV=` | `infra-apply.sh` | foundation + metrics-server |
| `infra-validate` | (Makefile) | renders and schema-checks the infrastructure overlays |
| `secrets-create ENV=` | `secrets-create.sh` | random Secrets in the cluster |
| `images-build ENV= [TAG=]` | `images-build.sh` | `docker build` x6 and `kind load` |
| `ingress-deploy ENV=` | `ingress-deploy.sh` | cert-manager, issuers, ingress-nginx |
| `app-deploy ENV=` | `app-deploy.sh` | Kustomize overlay + waits for rollouts (`IMAGE_TAG=` for local override) |
| `app-status ENV=` | `app-status.sh` | deployments, pods, services, ingress, HPA, PDB, PVC, quota |
| `monitoring-deploy ENV=` | `monitoring-deploy.sh` | Prometheus/Alertmanager/Grafana, Loki, Alloy, rules, dashboards |
| `argocd-install ENV=` | `argocd-install.sh` | Argo CD + project + application |
| `bootstrap ENV=` | (chains the above) | one command from nothing to a running environment |
| `helm-lint` | `helm-lint.sh` | lint and render the chart for 3 environments |
| `manifests-validate` | `manifests-validate.sh` | build every overlay, validate against Kubernetes schemas |
| `lint`, `test`, `test-integration`, `shellcheck`, `tf-fmt`, `validate` | | quality gates |

---

## 8. Configuration and secrets

- **Non-sensitive config:** ConfigMap `app-config` (generated per overlay; its name carries a content hash, so a config change automatically rolls the Pods). Frontend: ConfigMap `frontend-runtime-config` mounted over `/config.js`.
- **Sensitive config:** Secrets `app-secrets`, `postgres-credentials`, `redis-credentials`, `rabbitmq-credentials`, created out-of-band with random values (`make secrets-create`). They are **not in Git** and not in images. Templates: `security/secrets/*.example`.
- Injection: environment variables (`envFrom` + `secretKeyRef`) and one mounted file (`config.js`).
- Each environment has its own values (`kubernetes/overlays/<env>`), its own cluster and its own secrets.
- Production encryption-at-rest requirements and the External Secrets design: [docs/security/secrets-management.md](docs/security/secrets-management.md).

---

## 9. Security architecture

Defence in depth, summarised (full matrix and exceptions in [docs/security/security-boundaries.md](docs/security/security-boundaries.md)):

1. **Edge:** only `frontend` and `api-gateway` are exposed; gateway route allow-list, rate limits, CORS allow-list, helmet headers.
2. **Identity:** JWT verified at the gateway; roles enforced again in services; client-supplied identity headers are discarded.
3. **Service trust:** shared internal token (constant-time compare) on every backend call.
4. **Network:** Calico NetworkPolicies, default-deny, one allow-policy per workload, DNS-only egress otherwise.
5. **Pods:** `restricted` Pod Security in `ecommerce`; non-root, read-only root FS, no capabilities, seccomp, no API token.
6. **RBAC:** least-privilege roles; deployers cannot read Secrets; apps have no API permissions.
7. **Supply chain:** Gitleaks, Trivy (filesystem, image, IaC), `npm audit`, immutable SHA tags, SBOM + provenance.
8. **Resource abuse:** quotas, limit ranges, PDBs, rate limiting.

---

## 10. Monitoring, logging and alerting architecture

- **Metrics:** each service exposes `/metrics`; PostgreSQL, Redis and RabbitMQ are scraped through exporters/plugin; the kube-prometheus-stack supplies node, pod and Kubernetes object metrics.
- **Dashboards (Grafana, provisioned from `monitoring/grafana/dashboards`):** Cluster Overview, Node Health, Namespace Resource Usage, Kubernetes Workload Health, Application Performance, API Gateway Performance, Database & Messaging Performance.
- **Logs:** JSON logs -> Grafana Alloy -> Loki -> Grafana (an error-log panel is on the Application Performance dashboard).
- **Alerts:** 16 rules (crash loops, CPU, memory, deployment/StatefulSet availability, error rate, p95 latency, node not ready, PVC full/pending, Postgres/Redis down, RabbitMQ backlog, HPA maxed out, target down). Routing by severity to Slack, with inhibition of warnings by criticals. Details and thresholds: [docs/operations/alerting.md](docs/operations/alerting.md).

---

## 11. CI/CD and GitOps

- `ci.yml`: Gitleaks, manifest/Helm/shell validation, lint + unit tests (matrix of 6), integration tests (real PostgreSQL), dependency audit, Trivy filesystem scan, optional SonarQube, then build/validate/scan/publish each image (publishing only from `main`).
- `deploy-dev.yml` (automatic) -> `deploy-stage.yml` (promotes dev's tag) -> `deploy-prod.yml` (**manual + required reviewers**). All three call `_promote.yml`, which refuses `latest`, verifies that the images exist, edits the overlay with `kustomize edit set image`, validates the rendered manifests and commits.
- `terraform.yml`: fmt, validate, scan, plan, and apply behind an approval environment.
- Argo CD: auto-sync + self-heal + prune in dev; manual sync in stage/prod; prod also has a sync window. Drift detection and rollback: [docs/deployment/gitops-and-promotion.md](docs/deployment/gitops-and-promotion.md).

---

## 12. AWS production architecture

[`terraform/aws-eks`](terraform/aws-eks/README.md) provisions: VPC (public/private subnets over 3 AZs, IGW, NAT, flow logs), EKS (managed node groups, KMS-encrypted secrets, IRSA), EBS CSI driver, AWS Load Balancer Controller, metrics-server, Cluster Autoscaler, RDS PostgreSQL (Multi-AZ in prod, Secrets Manager password), ElastiCache Redis (TLS + AUTH), ACM + Route 53, optional ECR, an S3 state bucket with native locking, and a GitHub OIDC role. What maps to what, the apply order and the application changes needed on AWS: [docs/deployment/aws-eks.md](docs/deployment/aws-eks.md).

---

## 13. Troubleshooting

[docs/troubleshooting/](docs/troubleshooting/README.md): 13 guides (CrashLoopBackOff, ImagePullBackOff, Pending Pods, failed scheduling, service connectivity, DNS, ingress routing, failed deployments, PV issues, Argo CD sync failures, high CPU/memory, HPA not scaling, database connectivity), each with symptoms, diagnostics with example output, root causes, resolution and prevention, plus three simulated incident timelines. All example outputs are **simulated and labelled as such**.

---

## 14. Limitations and assumptions

- **Not HA locally.** One control plane per cluster, "zones" are labels, data stores are single Pods.
- **ingress-nginx is retired upstream** (March 2026): kept for the local simulation per the brief; production uses the ALB controller. See [design decisions](docs/architecture/design-decisions.md).
- **Unexecuted cluster workflows.** Scripts, Kind configs, Helm installs and Argo CD flows are statically checked, not run. Chart and image versions were not queried live.
- **Terraform is `fmt`-checked only**: `terraform validate/plan` need provider downloads that were not possible in the build environment. Treat it as a reviewed design to validate with `plan`.
- **RabbitMQ on AWS** is documented (Amazon MQ) but not provisioned; **no message consumers** exist yet; event publishing is best-effort (no outbox).
- **Promotion does not yet wait for Argo CD health** (a documented hook in `_promote.yml`); enable it or add reviewers on `stage`.
- Payments are simulated and not idempotent. The shared internal token is a stand-in for mTLS.
- The GitHub owner in image names is `jamalgoogle` ([change it](#16-customising-for-your-own-github-account)).
- Quotas are consistent with the declared HPA maxima but the sizes are *assumptions* for a demo, not measured.

---

## Verification status

What was **actually run** while producing this repository (Linux sandbox, no Docker/cluster/cloud):

| Check | Result |
|---|---|
| ESLint on 5 backend services; `tsc --noEmit` on the frontend | pass |
| Unit tests: gateway 7, auth 5, products 4, orders 5, payments 5; frontend 4 (Vitest) | pass |
| Integration tests (auth, products repositories) against a real PostgreSQL 16 incl. concurrent-oversell test | pass |
| End-to-end smoke test: all 5 backend services started against PostgreSQL; register -> login -> admin creates product -> order -> payment -> `PAID`; RBAC (403), internal endpoints hidden (404), token required (401) | pass (Redis and RabbitMQ were not available, so cache and events degraded gracefully) |
| Frontend production build (`vite build`) | pass |
| `kustomize build` + `kubeconform -strict` (Kubernetes 1.31) for the 3 app overlays, 3 infrastructure overlays, monitoring and issuers | pass (custom-resource kinds without schemas skipped) |
| `helm lint` + `helm template` + `kubeconform` for dev/stage/prod | pass |
| `shellcheck` on all scripts; `actionlint` on all workflows; YAML parse of every file | pass |
| `terraform fmt -check -recursive` | pass |
| **Not run:** `docker build`, `kind create cluster`, `helm install`, Argo CD, Prometheus rules (`promtool`), Grafana dashboard import, `terraform validate/plan/apply` | n/a: requires Docker/cluster/network access |

Run the offline subset yourself: `make validate` (needs `kubectl`, `kubeconform`, `helm`, `shellcheck`, `terraform`, Node 22).

---

## 16. Customising for your own GitHub account

The image path `ghcr.io/jamalgoogle/enterprise-k8s-platform/<service>` and the repository URL appear in a few places. Replace `jamalgoogle` with your GitHub username (lowercase) in:

```bash
grep -rIl "jamalgoogle" . --exclude-dir=node_modules --exclude-dir=.git
# typical hits: scripts/lib/common.sh, kubernetes/base/*/deployment.yaml, kubernetes/overlays/*/kustomization.yaml,
#               helm/application/values.yaml, gitops/argocd/*.yaml, terraform/aws-eks/bootstrap/variables.tf
sed -i 's/jamalgoogle/<your-username>/g' $(grep -rIl "jamalgoogle" . --exclude-dir=node_modules --exclude-dir=.git)
```

Then push to GitHub, create the Environments described in [gitops-and-promotion.md](docs/deployment/gitops-and-promotion.md#one-time-github-setup), and CI will publish the first images.
