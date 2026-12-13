#!/usr/bin/env bash
# Install the observability stack: kube-prometheus-stack (Prometheus, Alertmanager, Grafana),
# Loki, Grafana Alloy, plus our ServiceMonitors, alert rules and dashboards.
# Optional: SLACK_WEBHOOK_URL=<url> to route alerts to Slack (otherwise a harmless placeholder is used).
# Usage: scripts/monitoring-deploy.sh dev|stage|prod
set -euo pipefail
# shellcheck source=lib/common.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib/common.sh"

main() {
  require_cmd kind kubectl helm openssl
  local env="${1:-}"
  [[ -n "$env" ]] || die "Usage: $0 dev|stage|prod"
  assert_env "$env"
  require_cluster "$env"

  helm repo add prometheus-community https://prometheus-community.github.io/helm-charts >/dev/null 2>&1 || true
  helm repo add grafana https://grafana.github.io/helm-charts >/dev/null 2>&1 || true
  helm repo update prometheus-community grafana >/dev/null

  kctl "$env" create namespace monitoring --dry-run=client -o yaml | kctl "$env" apply -f - >/dev/null

  # Alertmanager reads its Slack URL from this Secret (mounted as a file; never in Git).
  kctl "$env" -n monitoring create secret generic alertmanager-slack \
    --from-literal="url=${SLACK_WEBHOOK_URL:-https://hooks.slack.com/services/REPLACE/ME/PLEASE}" \
    --dry-run=client -o yaml | kctl "$env" apply -f - >/dev/null

  # Grafana admin credentials: random, created once, never stored in Git.
  if ! kctl "$env" -n monitoring get secret grafana-admin >/dev/null 2>&1; then
    kctl "$env" -n monitoring create secret generic grafana-admin \
      --from-literal=admin-user=admin --from-literal="admin-password=$(openssl rand -hex 12)" >/dev/null
  fi

  log_info "[$env] Installing kube-prometheus-stack ${KUBE_PROMETHEUS_STACK_VERSION}"
  hlm "$env" upgrade --install kube-prometheus-stack prometheus-community/kube-prometheus-stack \
    --namespace monitoring --version "$KUBE_PROMETHEUS_STACK_VERSION" \
    -f "${REPO_ROOT}/helm/monitoring/kube-prometheus-stack-values.yaml" \
    -f "${REPO_ROOT}/helm/monitoring/kube-prometheus-stack-values-${env}.yaml" \
    -f "${REPO_ROOT}/monitoring/alertmanager/values.yaml" --wait --timeout 600s

  log_info "[$env] Installing Loki ${LOKI_CHART_VERSION}"
  hlm "$env" upgrade --install loki grafana/loki \
    --namespace monitoring --version "$LOKI_CHART_VERSION" \
    -f "${REPO_ROOT}/monitoring/loki/loki-values.yaml" --wait --timeout 600s

  log_info "[$env] Installing Grafana Alloy ${ALLOY_CHART_VERSION}"
  hlm "$env" upgrade --install alloy grafana/alloy \
    --namespace monitoring --version "$ALLOY_CHART_VERSION" \
    -f "${REPO_ROOT}/monitoring/loki/alloy-values.yaml" --wait --timeout "$WAIT_TIMEOUT"

  log_info "[$env] Applying ServiceMonitors, alert rules and dashboards"
  kctl "$env" apply -k "${REPO_ROOT}/monitoring"

  log_info "Grafana admin password: kubectl --context $(kube_context "$env") -n monitoring get secret grafana-admin -o jsonpath='{.data.admin-password}' | base64 -d"
  log_ok "[$env] monitoring deployed. Grafana: kubectl --context $(kube_context "$env") -n monitoring port-forward svc/kube-prometheus-stack-grafana 3000:80"
}

main "$@"
