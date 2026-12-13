# Argo CD synchronisation failures

> **Simulated output.** Illustrative example of what you would typically see; your names, ages and IPs will differ. Nothing here was captured from a live cluster.

## 1. Symptoms

Application is `OutOfSync`, `Degraded`, `SyncFailed`, or `Unknown`; changes in Git are not reaching the cluster.

## 2. Diagnostic commands

**1. Application state**

```bash
kubectl --context kind-dev-cluster -n argocd get applications
```

Expected output *(simulated)*:

```text
NAME             SYNC STATUS   HEALTH STATUS
ecommerce-dev    OutOfSync     Degraded
```

**2. Detailed conditions and last operation**

```bash
kubectl --context kind-dev-cluster -n argocd describe application ecommerce-dev | sed -n '/Conditions:/,/Events:/p'
```

Expected output *(simulated)*:

```text
  Message:  rpc error: code = Unknown desc = kubernetes/overlays/dev: app path does not exist
```

**3. Repo server logs (render errors)**

```bash
kubectl --context kind-dev-cluster -n argocd logs deploy/argocd-repo-server --tail=20
```

Expected output *(simulated)*:

```text
kustomize build failed: ... accumulating resources: ... '../../../databases/redis' not found
```

**4. What differs?**

```bash
argocd app diff ecommerce-dev
```

Expected output *(simulated)*:

```text
(diff of live vs desired manifests)
```

## 3. Root-cause possibilities

- Wrong `repoURL` / `targetRevision` / `path` in the Application.
- Private repo without credentials.
- Kustomize render error (bad patch, missing file) - CI's `manifests-validate` should have caught it.
- Resource rejected by the cluster (quota, Pod Security, immutable field such as StatefulSet `volumeClaimTemplates`).
- `selfHeal` fighting a manual `kubectl` edit; or HPA vs `replicas` diffs (handled by `ignoreDifferences`).
- AppProject blocks the resource kind or destination.

## 4. Resolution steps

1. Fix the Application source; `kubectl apply -f gitops/argocd/application-dev.yaml`.
2. Render locally: `kubectl kustomize kubernetes/overlays/dev`.
3. Immutable field: delete the StatefulSet with `--cascade=orphan` then sync (data is kept), or avoid changing `volumeClaimTemplates`.
4. Add repo credentials: `argocd repo add <url> --username ... --password ...`.

## 5. Prevention

- CI renders and schema-validates every overlay before merge (already in ci.yml).
- Never `kubectl edit` in Argo-managed namespaces; change Git.
- Sync waves/`PruneLast` are configured to avoid deleting before create.
