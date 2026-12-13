# Ingress routing problems

> **Simulated output.** Illustrative example of what you would typically see; your names, ages and IPs will differ. Nothing here was captured from a live cluster.

## 1. Symptoms

`curl http://shop.dev.local:8081` gives 404, 502/503, a connection error, or a certificate warning.

## 2. Diagnostic commands

**1. Is the hostname mapped to 127.0.0.1?**

```bash
curl -sv http://shop.dev.local:8081/healthz 2>&1 | head -5
```

Expected output *(simulated)*:

```text
* Could not resolve host: shop.dev.local
```

**2. Controller Pods and Service**

```bash
kubectl --context kind-dev-cluster -n ingress-nginx get pods,svc
```

Expected output *(simulated)*:

```text
service/ingress-nginx-controller   NodePort   10.96.52.18   <none>   80:30080/TCP,443:30443/TCP
```

**3. Is the Ingress accepted and has an address/class?**

```bash
kubectl --context kind-dev-cluster -n ecommerce get ingress
```

Expected output *(simulated)*:

```text
NAME            CLASS   HOSTS          ADDRESS   PORTS     AGE
shop-api        nginx   api.dev.local            80, 443   5m
shop-frontend   nginx   shop.dev.local           80, 443   5m
```

**4. Controller logs for the request**

```bash
kubectl --context kind-dev-cluster -n ingress-nginx logs deploy/ingress-nginx-controller --tail=20
```

Expected output *(simulated)*:

```text
[error] ... connect() failed (111: Connection refused) while connecting to upstream
```

**5. Certificate issued?**

```bash
kubectl --context kind-dev-cluster -n ecommerce get certificate
```

Expected output *(simulated)*:

```text
NAME                READY   SECRET              AGE
shop-frontend-tls   True    shop-frontend-tls   5m
```

## 3. Root-cause possibilities

- Hosts file entry missing (Windows: `C:\Windows\System32\drivers\etc\hosts`).
- Kind port mapping missing (cluster created from a different config): `docker port dev-cluster-control-plane`.
- `ingressClassName` mismatch / controller not installed (`make ingress-deploy`).
- Backend Service has no endpoints (see 05) -> 503.
- Certificate not ready (cert-manager not installed or issuer missing) -> default fake certificate.
- Browser distrusts the local CA (expected for the local simulation).

## 4. Resolution steps

1. Add hosts entries (docs/deployment/local-deployment.md).
2. `make ingress-deploy ENV=dev`; `make clusters-validate` checks the port mappings.
3. Certificates: `kubectl describe certificate` / `certificaterequest` / `order`.

## 5. Prevention

- `make clusters-validate` in onboarding docs.
- Keep Ingress annotations identical between Kustomize and Helm (CI renders both).
