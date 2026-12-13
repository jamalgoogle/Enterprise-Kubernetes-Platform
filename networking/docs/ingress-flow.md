# Ingress and traffic flow

```text
Browser -> http(s)://shop.dev.local:8081|8441          (hosts file -> 127.0.0.1)
        -> Docker port mapping (host 8081/8441 -> dev-cluster-control-plane :30080/:30443)
        -> NodePort Service ingress-nginx-controller -> controller Pod
        -> Ingress rule by Host header
              shop.dev.local -> Service frontend:8080  -> frontend Pods (nginx, static SPA)
              api.dev.local  -> Service api-gateway:3000 -> gateway Pods
                                  -> auth / products / orders / payments Services (ClusterIP, internal only)
```

Internal service discovery uses Kubernetes DNS inside the `ecommerce` namespace: `http://orders-service:3003` resolves to `orders-service.ecommerce.svc.cluster.local`. Only `frontend` and `api-gateway` are reachable from the ingress controller (NetworkPolicy `allow-frontend`, `allow-api-gateway`); backends accept traffic only from named callers.

## Hostnames and ports per environment

| Env | Frontend | API | HTTP | HTTPS |
|---|---|---|---|---|
| dev | `shop.dev.local` | `api.dev.local` | 8081 | 8441 |
| stage | `shop.stage.local` | `api.stage.local` | 8082 | 8442 |
| prod | `shop.example.com` | `api.example.com` | 8083 | 8443 |

The prod hostnames are mapped to `127.0.0.1` locally. `example.com` is reserved documentation space, so there is no real DNS record or public certificate involved.

## TLS

- Local: cert-manager creates a self-signed CA (`networking/cert-manager/issuers.yaml`) and signs one certificate per Ingress host (annotation `cert-manager.io/cluster-issuer: local-ca-issuer`). Secrets are named `shop-frontend-tls` and `shop-api-tls`.
- `ssl-redirect` is `"false"` locally because a redirect to `https://host/` would drop the non-standard port.
- Real public deployment: DNS A/CNAME records pointing at the load balancer, ports 80/443, `clusterissuer-letsencrypt.example.yaml` (HTTP-01) or ACM on AWS, and `ssl-redirect: "true"`.

## Real DNS and certificate requirements for a public production deployment

1. A registered domain and a hosted zone (Route 53 or other).
2. Records for `shop.<domain>` and `api.<domain>` -> the load balancer DNS name.
3. A publicly trusted certificate: Let's Encrypt via cert-manager (needs port 80 reachable for HTTP-01, or DNS-01 credentials) or ACM (free for ALB; DNS validation).
4. HSTS and a redirect from HTTP to HTTPS once everything works.
5. Update `CORS_ORIGINS` (gateway) and the frontend `apiBaseUrl` to the real origins.
