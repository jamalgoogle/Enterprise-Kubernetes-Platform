# Security boundaries

```text
Internet
   |  TLS
[ Ingress ] ----------------- boundary 1: only frontend + api-gateway are reachable
   |
[ ecommerce namespace  (PSS: restricted, default-deny NetworkPolicies) ]
   |   gateway --(allow-list routes, JWT)--> backend services   boundary 2: token + NetworkPolicy
   |   backend services --(per-edge policies)--> PostgreSQL / Redis / RabbitMQ   boundary 3
[ monitoring ] may scrape metrics ports only
```

| # | Boundary | Mechanism | Threat addressed | Where |
|---|---|---|---|---|
| 1 | Edge | TLS, ingress allow-list by Host, gateway rate limiting, helmet headers, CORS allow-list | exposure of internals, brute force, XSS clickjacking | `networking/`, `apps/api-gateway` |
| 2 | Identity | JWT (HS256, issuer + expiry checked), role checks at gateway **and** service | unauthenticated / privilege escalation | gateway, services |
| 3 | Service trust | `x-internal-token` (constant-time compare) + gateway rebuilds identity headers | header spoofing, lateral calls | `internalAuth.js` |
| 4 | Network | Calico NetworkPolicies: default deny, one policy per workload, DNS egress only | lateral movement, data exfiltration | `infrastructure/network-policies` |
| 5 | Pod hardening | `runAsNonRoot`, fixed UID, `readOnlyRootFilesystem` (apps, Redis), `drop: ALL`, no privilege escalation, `seccomp: RuntimeDefault`, no service-account token | container breakout, persistence | `kubernetes/base/*`, Pod Security `restricted` on `ecommerce` |
| 6 | Control plane | RBAC roles (viewer, deployer without Secret access), no app ServiceAccount permissions | API abuse | `infrastructure/rbac` |
| 7 | Supply chain | Trivy (fs/image/IaC), Gitleaks, `npm audit`, non-root image check, immutable SHA tags, SBOM + provenance | vulnerable deps, leaked secrets, tag tampering | `.github/workflows/ci.yml` |
| 8 | Resource abuse | ResourceQuota, LimitRange, HPA bounds, PDBs, rate limits | noisy neighbour / DoS | `infrastructure/` |

## NetworkPolicy matrix (allowed calls)

| From \ To | frontend | gateway | auth | products | orders | payments | postgres | redis | rabbitmq |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| ingress-nginx | yes | yes | | | | | | | |
| gateway | | | yes | yes | yes | yes | | | |
| auth | | | | | | | yes | | |
| products | | | | | | | yes | yes | |
| orders | | | | yes | | yes | yes | | yes |
| payments | | | | | yes | | yes | | |
| monitoring (metrics ports) | | yes | yes | yes | yes | yes | yes | yes | yes |

Everything not in the table is denied (including all egress to the internet and to other namespaces except DNS).

## Pod hardening exceptions (honest list)

- PostgreSQL and RabbitMQ run with `readOnlyRootFilesystem: false` (the official images write to paths inside the root filesystem). They still run as non-root with all capabilities dropped and seccomp enabled.
- The `monitoring` namespace is `privileged` because node-exporter needs host namespaces. It is isolated from `ecommerce` by NetworkPolicies on the `ecommerce` side.
- ingress-nginx is `baseline` (its chart adds `NET_BIND_SERVICE`).

## Testing the boundaries

```bash
# a Pod without a matching policy cannot reach the database:
kubectl --context kind-dev-cluster -n ecommerce run probe --rm -it --image=busybox:1.36 --restart=Never -- wget -qO- -T3 http://postgresql:5432
# expected: timeout (denied)  -- the Pod is not allowed by default-deny
# RBAC: deployers cannot read secrets
kubectl --context kind-dev-cluster -n ecommerce auth can-i get secrets --as=jane --as-group=platform:ecommerce-deployers   # no
```
(`kubectl run` Pods in `ecommerce` must satisfy the `restricted` Pod Security profile; add a securityContext or run the probe from a throw-away namespace to test.)

## Not covered (out of scope, next steps)

mTLS / service mesh, image signing (cosign) and admission policy (Kyverno/OPA), runtime threat detection (Falco), WAF, audit-log shipping, secret scanning of container layers, SSO for Argo CD/Grafana.
