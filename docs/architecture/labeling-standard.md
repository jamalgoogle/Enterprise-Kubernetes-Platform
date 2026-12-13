# Labeling standard

All resources carry the Kubernetes recommended labels plus two platform labels.

| Label | Example | Applied by | Meaning |
|---|---|---|---|
| `app.kubernetes.io/name` | `orders-service` | manifests | unique workload name; **used by selectors and NetworkPolicies** |
| `app.kubernetes.io/part-of` | `enterprise-k8s-platform` | manifests | the system the object belongs to |
| `app.kubernetes.io/component` | `backend` | manifests | `frontend`, `gateway`, `backend`, `database`, `cache`, `broker`, `ingress` |
| `app.kubernetes.io/version` | `0.1.0` | Helm chart | application version |
| `environment` | `prod` | Kustomize overlay | `dev` / `stage` / `prod` |
| `managed-by` | `kustomize` / `helm` | overlay / chart | which tool owns the object |
| `monitoring.enterprise-k8s-platform/scrape` | `"true"` | Services | opt-in marker used by the ServiceMonitor |

Rules:

1. **Selectors use only `app.kubernetes.io/name`.** Labels that change over time (`environment`, `managed-by`, `version`) must never be in a selector, because selectors are immutable.
2. Kustomize overlays add `environment` and `managed-by` with `includeSelectors: false, includeTemplates: true`, so Pods carry them but selectors stay untouched.
3. Annotations are for non-identifying metadata (descriptions, checksums, cert-manager/nginx settings).
4. New workloads must carry all five of the first labels above, or the NetworkPolicies and monitoring will not recognise them.
