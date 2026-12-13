# Security policies

Kubernetes security controls live next to the things they protect:

| Control | Where |
|---|---|
| Pod Security Standards (restricted/baseline/privileged per namespace) | `infrastructure/namespaces/namespaces.yaml` |
| NetworkPolicies (default-deny + per-workload allow rules) | `infrastructure/network-policies/policies.yaml` |
| RBAC roles/bindings | `infrastructure/rbac/roles.yaml` |
| Container hardening (non-root, read-only rootfs, drop ALL, seccomp) | `kubernetes/base/*/deployment.yaml` |
| Scanner configuration (Trivy, Gitleaks) | `security/scanning/` |

`docs/security/security-boundaries.md` explains the boundaries and the threat each one addresses.
