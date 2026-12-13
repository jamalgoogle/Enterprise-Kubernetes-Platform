# Service connectivity failures

> **Simulated output.** Illustrative example of what you would typically see; your names, ages and IPs will differ. Nothing here was captured from a live cluster.

## 1. Symptoms

One service gets timeouts / connection refused calling another (e.g. gateway returns 502 `upstream_unavailable`).

## 2. Diagnostic commands

**1. Does the Service have endpoints?**

```bash
kubectl --context kind-dev-cluster -n ecommerce get endpoints orders-service
```

Expected output *(simulated)*:

```text
NAME             ENDPOINTS           AGE
orders-service   <none>              2h
```

**2. Selector vs Pod labels**

```bash
kubectl --context kind-dev-cluster -n ecommerce get svc orders-service -o jsonpath='{.spec.selector}'; echo; kubectl --context kind-dev-cluster -n ecommerce get pods -l app.kubernetes.io/name=orders-service
```

Expected output *(simulated)*:

```text
{"app.kubernetes.io/name":"orders-service"}
No resources found in ecommerce namespace.
```

**3. Test from inside the cluster (allowed source)**

```bash
kubectl --context kind-dev-cluster -n ecommerce exec deploy/api-gateway -- wget -qO- -T3 http://orders-service:3003/healthz
```

Expected output *(simulated)*:

```text
{"status":"ok"}
```

**4. Is a NetworkPolicy blocking it?**

```bash
kubectl --context kind-dev-cluster -n ecommerce get networkpolicy; kubectl --context kind-dev-cluster -n ecommerce describe networkpolicy allow-orders-service
```

Expected output *(simulated)*:

```text
Allowing ingress traffic: From: PodSelector app.kubernetes.io/name=api-gateway ...
```

## 3. Root-cause possibilities

- No ready Pods behind the Service (readiness failing) so endpoints are empty.
- Selector/label typo.
- NetworkPolicy does not allow the edge (new dependency added without a policy update).
- Wrong port in the config URL (`ORDERS_SERVICE_URL`).
- Service-to-service call missing the internal token returns 401 (not a network problem).

## 4. Resolution steps

1. Empty endpoints: fix readiness (see 01) or labels.
2. Blocked edge: add the edge to `infrastructure/network-policies/policies.yaml` (both the caller's *egress* and the callee's *ingress*), `make infra-apply`.
3. Wrong URL: fix `app-config` literals in the overlay.

## 5. Prevention

- Every new service-to-service call needs a NetworkPolicy change in the same PR (reviewers check this).
- Keep the call graph in docs/security/security-boundaries.md up to date.
