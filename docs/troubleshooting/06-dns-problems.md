# DNS resolution problems

> **Simulated output.** Illustrative example of what you would typically see; your names, ages and IPs will differ. Nothing here was captured from a live cluster.

## 1. Symptoms

Errors like `getaddrinfo ENOTFOUND postgresql` or `EAI_AGAIN`; intermittent name resolution failures.

## 2. Diagnostic commands

**1. Resolve a Service name from a Pod**

```bash
kubectl --context kind-dev-cluster -n ecommerce exec deploy/api-gateway -- nslookup auth-service
```

Expected output *(simulated)*:

```text
Server:    10.96.0.10
Address:   10.96.0.10:53
Name:   auth-service.ecommerce.svc.cluster.local
Address: 10.96.14.207
```

**2. Is CoreDNS healthy?**

```bash
kubectl --context kind-dev-cluster -n kube-system get pods -l k8s-app=kube-dns
```

Expected output *(simulated)*:

```text
NAME                       READY   STATUS    RESTARTS   AGE
coredns-7c65d6cfc9-4k2xr   1/1     Running   0          2d
coredns-7c65d6cfc9-vn8tq   1/1     Running   0          2d
```

**3. CoreDNS logs**

```bash
kubectl --context kind-dev-cluster -n kube-system logs -l k8s-app=kube-dns --tail=20
```

Expected output *(simulated)*:

```text
[ERROR] plugin/errors: 2 ... read udp ...: i/o timeout
```

**4. Is DNS egress allowed by the NetworkPolicy?**

```bash
kubectl --context kind-dev-cluster -n ecommerce get networkpolicy allow-orders-service -o yaml | grep -B3 -A8 'port: 53'
```

Expected output *(simulated)*:

```text
- protocol: UDP
  port: 53
```

## 3. Root-cause possibilities

- CoreDNS Pods down or restarting.
- NetworkPolicy missing the DNS egress rule (every policy in this project includes it).
- Service does not exist or is in another namespace (use `name.namespace` form).
- Node-level connectivity problems in Docker Desktop (VPN, stale `resolv.conf`).

## 4. Resolution steps

1. Restart CoreDNS: `kubectl -n kube-system rollout restart deployment/coredns`.
2. Add the DNS egress rule to any new policy.
3. Docker Desktop: disconnect VPN, restart Docker; recreate the cluster as last resort.

## 5. Prevention

- Copy the existing policy structure for new workloads (it already carries DNS egress).
- Monitor CoreDNS with the default kube-prometheus-stack rules.
