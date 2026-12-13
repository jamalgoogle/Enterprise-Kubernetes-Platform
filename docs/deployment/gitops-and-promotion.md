# CI/CD, GitOps and promotion

## Responsibilities

| Stage | Tool | Output |
|---|---|---|
| Build, test, scan, publish | GitHub Actions `ci.yml` | immutable images `ghcr.io/<owner>/enterprise-k8s-platform/<service>:<12-char-sha>` |
| Decide *what* runs where | Git (`kubernetes/overlays/<env>/kustomization.yaml` -> `images[].newTag`) | a commit |
| Make the cluster match Git | Argo CD (one per cluster) | running Pods |

**CI never touches a cluster.** That keeps cluster credentials out of CI and makes every deployment a reviewable Git change.

```mermaid
flowchart LR
  dev[Developer push / PR] --> ci
  subgraph ci [ci.yml]
    direction TB
    g[Gitleaks] --- v[Validate manifests / Helm / shell]
    v --- t[Lint + unit tests x6]
    t --- i[Integration tests - PostgreSQL]
    i --- f[Trivy fs + IaC]
    f --- s[SonarQube optional]
    s --> b[Build x6] --> sc[Trivy image scan] --> pub[Push to GHCR - main only]
  end
  pub --> dd[deploy-dev.yml<br/>commit tag to overlays/dev]
  dd --> argoD[Argo CD dev: auto-sync]
  dd --> ds[deploy-stage.yml<br/>copy dev tag to overlays/stage]
  ds --> argoS[Argo CD stage: manual sync]
  ds --> dp{{deploy-prod.yml<br/>manual dispatch +<br/>required reviewers}}
  dp --> argoP[Argo CD prod: manual sync<br/>+ sync window]
```

## Pipelines

| Workflow | Trigger | What it does |
|---|---|---|
| `ci.yml` | PR, push to `main`, weekly, manual | secrets scan, validation, unit + integration tests, dependency audit, Trivy (fs and image), optional SonarQube, build, image validation (non-root), publish with SBOM/provenance |
| `deploy-dev.yml` | CI succeeded on `main` | commits the new SHA to `overlays/dev` |
| `deploy-stage.yml` | *Deploy to Dev* finished, or manual | copies dev's tag to `overlays/stage` |
| `deploy-prod.yml` | manual only | copies stage's tag (or a tag you type) to `overlays/prod` **after approval** |
| `_promote.yml` | called by the three above | validates the tag format (rejects `latest`), verifies the six images exist in GHCR, runs `kustomize edit set image`, validates the render with kubeconform, commits and pushes |
| `terraform.yml` | PR touching `terraform/`, manual | fmt, validate, config scan; plan on AWS when configured; apply only after environment approval |

## One-time GitHub setup

1. Repository settings -> Actions -> Workflow permissions: allow **read and write** (the promotion job commits to `main`).
2. If `main` is protected, allow the `github-actions[bot]` to push, or change `_promote.yml` to open a pull request instead.
3. Create **Environments**: `dev`, `stage`, `production`. On **`production`, add Required reviewers** - this is the approval gate. (Optional: reviewers on `stage`.)
4. Create `infrastructure-stage` and `infrastructure-prod` environments (with reviewers) for Terraform apply.
5. Optional secrets/variables: `SONAR_TOKEN`, `SONAR_HOST_URL`, `AWS_ROLE_ARN`; variables `AWS_REGION`, `TF_STATE_BUCKET`, `ARGOCD_ENABLED`.
6. Replace `jamalgoogle/enterprise-k8s-platform` in the repository if your GitHub owner/name differs (search for it: `Makefile`-independent, see `scripts/lib/common.sh`, `kubernetes/*`, `gitops/argocd/*`, `helm/application/values.yaml`).

## Drift detection and reconciliation

- Argo CD compares live objects with Git every 3 minutes (`timeout.reconciliation`). Differences show as **OutOfSync**.
- **dev** has `selfHeal: true` and `prune: true`: manual `kubectl edit`s are reverted and removed objects are deleted automatically.
- **stage/prod** are *not* auto-synced: an operator reviews the diff (`argocd app diff ecommerce-prod`) and syncs.
- `spec.replicas` is excluded from comparison (owned by the HPA).

## Rollback procedures

1. **Preferred (GitOps):** `git revert <deploy commit>` and push. Argo CD (auto in dev, manual sync in stage/prod) returns to the previous tag. The history *is* the audit log.
2. **Fast path in an incident:** `argocd app rollback ecommerce-prod <revision>` or `kubectl -n ecommerce rollout undo deployment/<svc>`. Because Argo CD self-heal would undo this in dev, pause auto-sync first (`argocd app set ecommerce-dev --sync-policy none`), and **follow up with a Git revert** so Git again matches reality.
3. Data changes are *not* rolled back by any of the above: ship backwards-compatible schema changes (expand, migrate, contract).
