# enterprise-k8s-platform - developer entry point. Run `make help`.
# Every target delegates to a script in scripts/ (single implementation, no duplicated logic).
# NOTE: this file MUST be indented with TABS.

SHELL := /usr/bin/env bash
.DEFAULT_GOAL := help
ENV ?= dev
SERVICES := frontend api-gateway auth-service products-service orders-service payments-service

.PHONY: help
help: ## Show this help
	@awk 'BEGIN {FS = ":.*## "} /^[a-zA-Z0-9_-]+:.*## / {printf "  \033[36m%-22s\033[0m %s\n", $$1, $$2}' $(MAKEFILE_LIST)
	@echo ""
	@echo "  Variables: ENV=dev|stage|prod (default: dev)   IMAGE_TAG=<tag> (local app-deploy override)"

# ---------------------------------------------------------------- Phase 01: clusters
.PHONY: clusters-create clusters-delete clusters-status clusters-validate context
clusters-create: ## Create all Kind clusters (or one: make clusters-create ENV=dev)
	@scripts/clusters-create.sh $(if $(filter command line,$(origin ENV)),$(ENV),)

clusters-delete: ## Delete all Kind clusters (asks for confirmation; ENV=<env> for one)
	@scripts/clusters-delete.sh $(if $(filter command line,$(origin ENV)),$(ENV),)

clusters-status: ## Show API health and node readiness of every cluster
	@scripts/clusters-status.sh

clusters-validate: ## Assert the clusters match the architecture (nodes, labels, zones, CNI, ports)
	@scripts/clusters-validate.sh

context: ## Switch the kubectl context: make context ENV=stage
	@scripts/switch-context.sh $(ENV)

# ---------------------------------------------------------------- Phases 02-09: platform + application
.PHONY: infra-apply infra-validate secrets-create images-build ingress-deploy app-deploy app-status monitoring-deploy argocd-install
infra-apply: ## Namespaces, quotas, limit ranges, RBAC, NetworkPolicies, metrics-server
	@scripts/infra-apply.sh $(ENV)

infra-validate: ## Render + schema-check the infrastructure overlays (no cluster needed)
	@for e in dev stage prod; do \
	  echo "== infrastructure/overlays/$$e"; \
	  kubectl kustomize infrastructure/overlays/$$e | kubeconform -strict -summary -kubernetes-version 1.31.0 - || exit 1; \
	done

secrets-create: ## Generate random Secrets in the cluster (never overwrites; --rotate via script)
	@scripts/secrets-create.sh $(ENV)

images-build: ## Build all images and load them into the Kind cluster
	@scripts/images-build.sh $(ENV) $(TAG)

ingress-deploy: ## Install cert-manager + ingress-nginx (Helm)
	@scripts/ingress-deploy.sh $(ENV)

app-deploy: ## Deploy apps + data stores + ingress (Kustomize overlay for ENV)
	@scripts/app-deploy.sh $(ENV)

app-status: ## Deployments, pods, services, ingress, HPA, PDB, PVC, quota
	@scripts/app-status.sh $(ENV)

monitoring-deploy: ## Prometheus, Alertmanager, Grafana, Loki, Alloy + dashboards/alerts
	@scripts/monitoring-deploy.sh $(ENV)

argocd-install: ## Install Argo CD and register the Application for ENV
	@scripts/argocd-install.sh $(ENV)

.PHONY: bootstrap
bootstrap: ## One command: cluster -> infra -> secrets -> ingress -> images -> app (for ENV)
	@scripts/clusters-create.sh $(ENV)
	@scripts/infra-apply.sh $(ENV)
	@scripts/secrets-create.sh $(ENV)
	@scripts/ingress-deploy.sh $(ENV)
	@scripts/images-build.sh $(ENV) $(TAG)
	@scripts/app-deploy.sh $(ENV)

# ---------------------------------------------------------------- quality gates (no cluster needed)
.PHONY: helm-lint manifests-validate lint test test-integration shellcheck tf-fmt validate
helm-lint: ## Lint and render the Helm chart for dev/stage/prod
	@scripts/helm-lint.sh

manifests-validate: ## Kustomize build + kubeconform for every overlay
	@scripts/manifests-validate.sh

lint: ## ESLint / tsc for every service
	@for s in $(SERVICES); do echo "== $$s"; (cd apps/$$s && npm run --silent lint) || exit 1; done

test: ## Unit tests for every service
	@for s in $(SERVICES); do echo "== $$s"; (cd apps/$$s && npm test --silent) || exit 1; done

test-integration: ## Integration tests (needs INTEGRATION_DB_* env vars pointing at a PostgreSQL)
	@for s in auth-service products-service; do echo "== $$s"; (cd apps/$$s && npm run --silent test:integration) || exit 1; done

shellcheck: ## Static analysis of all shell scripts
	@shellcheck -x -P SCRIPTDIR scripts/*.sh scripts/lib/common.sh

tf-fmt: ## Terraform format check
	@terraform fmt -check -recursive terraform/aws-eks

validate: shellcheck lint test manifests-validate helm-lint tf-fmt ## Run every offline check
