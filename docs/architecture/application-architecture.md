# Application architecture

```mermaid
flowchart LR
  user([Browser]) -->|HTTPS| ing[NGINX Ingress]
  ing --> fe[frontend<br/>React + nginx :8080]
  ing --> gw[api-gateway :3000]
  gw -->|/api/auth| auth[auth-service :3001]
  gw -->|/api/products| prod[products-service :3002]
  gw -->|/api/orders| ord[orders-service :3003]
  gw -->|/api/payments/order| pay[payments-service :3004]
  ord -->|reserve / release stock| prod
  ord -->|charge| pay
  pay -->|status callback| ord
  auth --> pg[(PostgreSQL<br/>auth_db)]
  prod --> pg2[(products_db)]
  ord --> pg3[(orders_db)]
  pay --> pg4[(payments_db)]
  prod --> redis[(Redis cache)]
  ord -->|order.* events| mq{{RabbitMQ<br/>orders.events}}
```

## Services

| Service | Port | Responsibility | Data |
|---|---|---|---|
| frontend | 8080 | React SPA: products, auth, cart, checkout, order history | none (runtime `config.js`) |
| api-gateway | 3000 | single entry point: JWT verification, allow-listed routing, rate limiting, CORS, request ids, security headers | none |
| auth-service | 3001 | register, login (bcrypt + JWT), `/me`, admin seeding | `auth_db.users` |
| products-service | 3002 | catalogue CRUD, search/filter, **atomic stock reservation**, Redis cache | `products_db.products`, Redis |
| orders-service | 3003 | order lifecycle, state machine, stock compensation, publishes events | `orders_db.orders`, RabbitMQ |
| payments-service | 3004 | **simulated** payments (no card data), records payments, calls Orders back | `payments_db.payments` |

## Trust model between services

1. The browser only talks to the gateway. The gateway verifies the JWT (HS256, issuer checked) and **builds fresh headers**: it forwards `x-user-id` / `x-user-role` derived from the token and the shared `x-internal-token`. Any identity headers sent by the client are dropped.
2. Backend services refuse every request without the correct `x-internal-token` (constant-time comparison). NetworkPolicies are the first barrier; the token is the second.
3. Routes are an **allow-list**. Internal endpoints (`/products/:id/reserve`, `POST /payments`, `PATCH /orders/:id/status` for the payments callback) are not reachable from outside.

## Order flow

```mermaid
sequenceDiagram
  participant C as Client
  participant G as Gateway
  participant O as Orders
  participant P as Products
  participant Y as Payments
  participant Q as RabbitMQ
  C->>G: POST /api/orders (JWT)
  G->>O: POST /orders (+user headers, internal token)
  O->>P: GET product (price, stock)
  O->>P: POST reserve (atomic UPDATE ... WHERE stock >= qty)
  O->>O: INSERT order (PENDING)
  O-->>Q: order.created
  O->>Y: POST /payments
  Y->>Y: simulate decision, INSERT payment
  Y->>O: PATCH /orders/:id/status (PAID | PAYMENT_FAILED)
  O-->>Q: order.paid | order.payment_failed
  O->>G: 201 {order}
  G->>C: 201 {order}
```

Order states: `PENDING -> PAID -> SHIPPED -> DELIVERED`; `PENDING -> PAYMENT_FAILED`; `PENDING|PAID -> CANCELLED`. Failed payments and cancellations release the reserved stock.

## API reference (through the gateway)

| Method & path | Auth | Notes |
|---|---|---|
| `POST /api/auth/register` | public | `{name, email, password>=8}`; strict rate limit (20/min) |
| `POST /api/auth/login` | public | returns `{token, user}`; strict rate limit |
| `GET /api/auth/me` | user | |
| `GET /api/products?q=&category=&minPrice=&maxPrice=&limit=&offset=` | public | cached in Redis (`x-cache: HIT/MISS`) |
| `GET /api/products/:id` | public | |
| `POST/PUT/DELETE /api/products[/:id]` | admin | prices in **cents** (`priceCents`) |
| `POST /api/orders` | user | `{items:[{productId, quantity}]}` |
| `GET /api/orders`, `GET /api/orders/:id` | user | users see only their own orders (others get 404) |
| `PATCH /api/orders/:id/status` | admin | state-machine validated |
| `GET /api/payments/order/:orderId` | user | own payments only (admins: all) |

Operational endpoints on every service: `/healthz` (liveness), `/readyz` (readiness, checks the database; flips to 503 during shutdown), `/metrics` (Prometheus).

## Known limitations (deliberate, documented)

- **Event publishing is best-effort.** If RabbitMQ is down when an order changes state, the event is logged and dropped. A production system would use the transactional outbox pattern.
- **No consumers** subscribe to the queues yet; they exist to demonstrate the messaging topology and the queue metrics/alerts.
- **Payments are not idempotent** across retries of `POST /payments`; a real PSP integration would use idempotency keys.
- Money is stored in integer cents; there is no tax/shipping/currency model.
- JWTs are stored in `sessionStorage` by the demo frontend; production should prefer `httpOnly` cookies.
