# Design decisions

| # | Decision | Reason | Trade-off / alternative |
|---|---|---|---|
| 1 | **Three separate Kind clusters**, not namespaces | the brief requires independent API servers, state and lifecycles | ~9 containers on one machine: needs 8-12 GB RAM; run one env at a time if constrained |
| 2 | **Calico** instead of Kind's default CNI | NetworkPolicies must actually be enforced to be meaningful | Nodes stay `NotReady` until Calico is installed (the create script handles it) |
| 3 | **Ingress via NodePort + Kind port mapping** (not hostPort) | keeps `ingress-nginx` in a `baseline` Pod Security namespace (hostPort is forbidden by `baseline`) | one extra hop through kube-proxy |
| 4 | **ingress-nginx stays, with a warning** | required by the brief and fine for a local simulation. The upstream project was retired in March 2026 (no further releases/security fixes) | Production uses the AWS Load Balancer Controller. Migration options: Gateway API with another controller |
| 5 | **Kustomize for apps, Helm for third parties** (+ an app Helm chart) | overlays make env differences explicit and reviewable; Helm gives packaged add-ons | The app Helm chart is an equivalent packaging, kept in sync by CI rendering both |
| 6 | **GitOps: CI never deploys** | one source of truth; rollbacks are `git revert`; CI credentials never touch clusters | promotion is a Git commit (slower than `kubectl apply`, auditable) |
| 7 | **One Argo CD per cluster** | matches independent clusters; failure of one does not affect others | hub-and-spoke (one Argo CD managing all) reduces operational overhead and is a valid alternative |
| 8 | **Image tags = 12-char commit SHA, promoted by editing the overlay** | immutable, traceable, never `latest` | needs the commit-back step in CI |
| 9 | **Secrets created out-of-band** (`secrets-create.sh`, External Secrets on AWS) | no credentials in Git, ever | Argo CD does not manage them; recreating a cluster needs the step again |
| 10 | **Gateway allow-list + internal token** | defence in depth on top of NetworkPolicies | one shared token (rotate it); mTLS/service mesh would be the next step |
| 11 | **Node services in plain JavaScript (CommonJS)** with a tiny shared library copied per service | keeps services independently buildable (no monorepo tooling); easy to read | shared code is duplicated, which a real team would publish as an internal package |
| 12 | **Per-service database on one PostgreSQL** | data ownership per service without 4 database Pods locally | one instance is a shared failure domain locally; RDS uses one instance too (databases are still separate) |
| 13 | **Frontend runtime config via ConfigMap** (`config.js`) | the same image is promoted across environments | the SPA fetches one extra file |
| 14 | **HPA `minReplicas` = overlay replicas; Argo ignores `spec.replicas`** | avoids HPA/Argo fighting | replica count is controlled in two overlay places |
| 15 | **Terraform: S3 backend with native locking (`use_lockfile`)** | no DynamoDB table needed with Terraform >= 1.10 | requires Terraform 1.10+ |
| 16 | **Community Terraform modules (vpc, eks, iam) wrapped by local modules** | battle-tested, less code to get wrong | pinned with `~>`; review upgrade notes |
