# Database connectivity failures

> **Simulated output.** Illustrative example of what you would typically see; your names, ages and IPs will differ. Nothing here was captured from a live cluster.

## 1. Symptoms

Services log `database not ready`; `/readyz` returns 503; orders/auth/products fail with 500/503; `PostgresDown` fires.

## 2. Diagnostic commands

**1. Is PostgreSQL up?**

```bash
kubectl --context kind-dev-cluster -n ecommerce get pods -l app.kubernetes.io/name=postgresql
```

Expected output *(simulated)*:

```text
NAME           READY   STATUS    RESTARTS   AGE
postgresql-0   2/2     Running   0          3d
```

**2. Service readiness reason**

```bash
kubectl --context kind-dev-cluster -n ecommerce exec deploy/api-gateway -- wget -qO- http://auth-service:3001/readyz
```

Expected output *(simulated)*:

```text
(401 without the internal token is expected - use port-forward + token, or read the logs below)
```

**3. Application logs**

```bash
kubectl --context kind-dev-cluster -n ecommerce logs deploy/auth-service --tail=10
```

Expected output *(simulated)*:

```text
{"level":"warn","msg":"database not ready","attempt":3,"reason":"password authentication failed for user \"ecommerce\""}
```

**4. Test the connection from the database Pod itself**

```bash
kubectl --context kind-dev-cluster -n ecommerce exec postgresql-0 -c postgresql -- sh -c 'pg_isready -U "$POSTGRES_USER" && psql -U "$POSTGRES_USER" -d postgres -c "\l"'
```

Expected output *(simulated)*:

```text
accepting connections
 auth_db | orders_db | payments_db | products_db
```

**5. NetworkPolicy allows app -> postgres?**

```bash
kubectl --context kind-dev-cluster -n ecommerce describe networkpolicy allow-postgresql | head -15
```

Expected output *(simulated)*:

```text
Allowing ingress traffic on port 5432 from: auth-service, products-service, orders-service, payments-service
```

## 3. Root-cause possibilities

- Password mismatch: Secret was rotated (or recreated) after the database volume was initialised - PostgreSQL keeps the ORIGINAL password inside the data volume.
- Database Pod down / PVC problems (see 09).
- NetworkPolicy edge missing (see 05).
- Databases not created: the init script runs only on a *fresh* volume.
- Connection exhaustion (`pg_stat_activity_count` on the Database dashboard).

## 4. Resolution steps

1. Password mismatch: either restore the old Secret value, or change the password inside PostgreSQL (`ALTER USER ecommerce PASSWORD '...'`) to match the Secret.
2. Missing databases: create them manually: `CREATE DATABASE auth_db OWNER ecommerce;` (repeat for each).
3. Down: fix the Pod/PVC first; services reconnect automatically (60 retries x 2 s).

## 5. Prevention

- Never rotate the DB secret with `secrets-create.sh --rotate` against an initialised volume without also changing the DB password (the script warns about this).
- Production: RDS-managed rotation via Secrets Manager.
- Alerts `PostgresDown` and `StatefulSetNotReady` (already defined).
