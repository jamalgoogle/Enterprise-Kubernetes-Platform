# ImagePullBackOff / ErrImagePull

> **Simulated output.** Illustrative example of what you would typically see; your names, ages and IPs will differ. Nothing here was captured from a live cluster.

## 1. Symptoms

Pod stuck in `ErrImagePull` then `ImagePullBackOff`; the container never starts.

## 2. Diagnostic commands

**1. Find the failing pods**

```bash
kubectl --context kind-dev-cluster -n ecommerce get pods
```

Expected output *(simulated)*:

```text
NAME                            READY   STATUS             RESTARTS   AGE
frontend-5d4f7c9b8-m2n7p        0/1     ImagePullBackOff   0          3m
```

**2. Read the pull error in the events**

```bash
kubectl --context kind-dev-cluster -n ecommerce describe pod frontend-5d4f7c9b8-m2n7p | tail -8
```

Expected output *(simulated)*:

```text
  Warning  Failed   2m  kubelet  Failed to pull image "ghcr.io/jamalgoogle/enterprise-k8s-platform/frontend:0.1.0": rpc error: ... not found
  Warning  Failed   2m  kubelet  Error: ErrImagePull
  Normal   BackOff  1m  kubelet  Back-off pulling image
```

**3. Is the image loaded into the Kind nodes? (local flow)**

```bash
docker exec dev-cluster-worker crictl images | grep enterprise-k8s-platform
```

Expected output *(simulated)*:

```text
(no output = image not loaded)
```

**4. Does the tag exist in the registry?**

```bash
docker manifest inspect ghcr.io/jamalgoogle/enterprise-k8s-platform/frontend:0.1.0
```

Expected output *(simulated)*:

```text
no such manifest: ghcr.io/jamalgoogle/enterprise-k8s-platform/frontend:0.1.0
```

## 3. Root-cause possibilities

- LOCAL: images were never built/loaded into Kind (`make images-build ENV=dev`). Kind nodes cannot see your host's Docker images.
- Wrong tag or registry path in `kubernetes/overlays/<env>/kustomization.yaml` (`images:`).
- Private GHCR package without an `imagePullSecret`.
- Registry rate limits or network egress blocked.

## 4. Resolution steps

1. Local: `make images-build ENV=dev` then `kubectl -n ecommerce rollout restart deployment/frontend`.
2. Wrong tag: correct `newTag`, commit, sync.
3. Private registry: create a pull secret (`kubectl create secret docker-registry ghcr-pull ...`) and reference it via `imagePullSecrets` (Helm: `global.imagePullSecrets`), or make the package public.

## 5. Prevention

- The promotion workflow verifies every image exists (`docker manifest inspect`) BEFORE committing a new tag (already implemented in `_promote.yml`).
- Use immutable SHA tags, never `latest` (already enforced).
- Keep `imagePullPolicy: IfNotPresent` so kind-loaded images are used.
