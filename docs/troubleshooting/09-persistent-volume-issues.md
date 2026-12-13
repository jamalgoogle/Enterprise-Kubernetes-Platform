# PersistentVolume / PersistentVolumeClaim issues

> **Simulated output.** Illustrative example of what you would typically see; your names, ages and IPs will differ. Nothing here was captured from a live cluster.

## 1. Symptoms

A database Pod is `Pending`, or the PVC is `Pending`/`Lost`, or the database stops accepting writes (disk full).

## 2. Diagnostic commands

**1. PVC status**

```bash
kubectl --context kind-dev-cluster -n ecommerce get pvc
```

Expected output *(simulated)*:

```text
NAME                 STATUS    VOLUME   CAPACITY   STORAGECLASS     AGE
data-postgresql-0    Pending                                ecommerce-data   3m
```

**2. Why is it pending?**

```bash
kubectl --context kind-dev-cluster -n ecommerce describe pvc data-postgresql-0
```

Expected output *(simulated)*:

```text
  Normal  WaitForFirstConsumer  3m  persistentvolume-controller  waiting for first consumer to be created before binding
```

**3. StorageClass and provisioner**

```bash
kubectl --context kind-dev-cluster get storageclass
```

Expected output *(simulated)*:

```text
NAME                 PROVISIONER             RECLAIMPOLICY   VOLUMEBINDINGMODE
ecommerce-data       rancher.io/local-path   Retain          WaitForFirstConsumer
standard (default)   rancher.io/local-path   Delete          WaitForFirstConsumer
```

**4. Disk usage inside the database Pod**

```bash
kubectl --context kind-dev-cluster -n ecommerce exec postgresql-0 -c postgresql -- df -h /var/lib/postgresql/data
```

Expected output *(simulated)*:

```text
/dev/sda1  59G  54G  1.2G  98% /var/lib/postgresql/data
```

## 3. Root-cause possibilities

- `WaitForFirstConsumer` + Pod unschedulable (PVC is fine; fix the Pod - see 03/04).
- StorageClass `ecommerce-data` missing (`make infra-apply` not run).
- Quota `requests.storage` / PVC count exceeded.
- Disk full (Kind local-path shares the node's disk).
- `Retain` policy: a deleted PVC leaves a `Released` PV that must be cleaned manually.

## 4. Resolution steps

1. Apply infra first: `make infra-apply ENV=dev`.
2. Disk full: free space, then (AWS) expand the volume - `allowVolumeExpansion: true` on EBS, edit the PVC size.
3. Reuse a Released PV: remove `spec.claimRef` (`kubectl patch pv <pv> -p '{"spec":{"claimRef":null}}'`).

## 5. Prevention

- Alerts `PersistentVolumeAlmostFull` and `PersistentVolumeClaimPending` (already defined).
- Production: managed RDS with autoscaling storage (see terraform/aws-eks/modules/rds).
