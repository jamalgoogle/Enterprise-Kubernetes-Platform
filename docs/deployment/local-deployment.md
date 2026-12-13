# Local deployment guide (Windows, macOS, Linux)

> The scripts are Bash. On **Windows use WSL2 (recommended) or Git Bash**, with Docker Desktop running. Run everything from the repository root.

## 0. Prerequisites

| Tool | Version used | Check |
|---|---|---|
| Docker Desktop / Engine | recent | `docker info` |
| kind | v0.26 or newer | `kind version` |
| kubectl | 1.31.x | `kubectl version --client` |
| helm | 3.16+ | `helm version` |
| openssl | any | `openssl version` |
| (optional) kubeconform, shellcheck, node 22 | for `make validate` | |

**Resources:** one environment needs roughly 3-4 GB RAM; all three about 8-12 GB. Give Docker Desktop enough memory, or create one cluster at a time.

## 1. Hostnames

Add to your hosts file (Windows: `C:\Windows\System32\drivers\etc\hosts`, edit as Administrator; Linux/macOS: `/etc/hosts`):

```text
127.0.0.1 shop.dev.local api.dev.local
127.0.0.1 shop.stage.local api.stage.local
127.0.0.1 shop.example.com api.example.com
```

## 2. Fast path for one environment

```bash
make bootstrap ENV=dev
```

This runs, in order: `clusters-create` -> `infra-apply` -> `secrets-create` -> `ingress-deploy` -> `images-build` -> `app-deploy`. The steps individually:

```bash
make clusters-create ENV=dev       # 1 control-plane + 2 workers, Calico
make clusters-validate             # assert nodes, labels, zones, ports
make infra-apply ENV=dev           # namespaces, quotas, RBAC, NetworkPolicies, metrics-server
make secrets-create ENV=dev        # random credentials, created in-cluster only
make ingress-deploy ENV=dev        # cert-manager + ingress-nginx
make images-build ENV=dev          # docker build x6 + kind load
make app-deploy ENV=dev            # kustomize overlay: apps + postgres/redis/rabbitmq + ingress
make app-status ENV=dev
```

Then open <http://shop.dev.local:8081> (HTTPS: <https://shop.dev.local:8441>, your browser will warn about the local CA).

Stage and prod: repeat with `ENV=stage` (ports 8082/8442) and `ENV=prod` (8083/8443).

## 3. Use the application

```bash
# admin password generated for this cluster
kubectl --context kind-dev-cluster -n ecommerce get secret app-secrets -o jsonpath='{.data.ADMIN_PASSWORD}' | base64 -d; echo

# login as admin (admin@example.com) and create a product (prod has no sample data)
TOKEN=$(curl -s -X POST http://api.dev.local:8081/api/auth/login -H 'content-type: application/json' \
  -d '{"email":"admin@example.com","password":"<password>"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])')
curl -s -X POST http://api.dev.local:8081/api/products -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"name":"Desk Lamp","priceCents":2500,"stock":10,"category":"home"}'
```

## 4. Observability and GitOps (optional)

```bash
make monitoring-deploy ENV=dev
kubectl --context kind-dev-cluster -n monitoring port-forward svc/kube-prometheus-stack-grafana 3000:80
# Grafana admin password is printed by the script (Secret grafana-admin)

make argocd-install ENV=dev        # requires the repo to be pushed to GitHub (see gitops/argocd/*.yaml)
```

If you use Argo CD for the app, do not also run `app-deploy` against the same cluster (Argo would then own the objects).

## 5. Trusting the local CA (optional, removes browser warnings)

```bash
kubectl --context kind-dev-cluster -n platform get secret local-ca-secret -o jsonpath='{.data.ca\.crt}' | base64 -d > dev-local-ca.crt
```

Import `dev-local-ca.crt` into your OS/browser trust store. Never commit it (`*.crt` is git-ignored) and remove it when you delete the cluster.

## 6. Clean up

```bash
make clusters-delete            # all (asks for confirmation)
make clusters-delete ENV=dev    # just one
```

## What was and was not executed when this repository was produced

The author could not run Docker/Kind in the build environment. Everything that can be checked offline was (see the README "Verification status"), but **the cluster steps above have not been executed by the author**. Expect to fix small environment-specific problems on first run; the troubleshooting guides are written for exactly that.
