import { useEffect, useState } from 'react';
import { api } from '../api';
import { formatPrice } from '../cart';
import type { Order } from '../types';

export function OrdersView() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    api.listOrders().then((r) => setOrders(r.items)).catch((e: Error) => setError(e.message));
  }, []);

  if (error) return <p className="error" role="alert">{error}</p>;
  if (orders.length === 0) return <p>No orders yet.</p>;
  return (
    <div className="card">
      <h2>Order history</h2>
      <table>
        <thead><tr><th>#</th><th>Status</th><th>Items</th><th>Total</th><th>Placed</th></tr></thead>
        <tbody>
          {orders.map((o) => (
            <tr key={o.id}>
              <td>{o.id}</td><td>{o.status}</td>
              <td>{o.items.map((i) => `${i.quantity}x ${i.name}`).join(', ')}</td>
              <td>{formatPrice(o.totalCents)}</td>
              <td>{new Date(o.createdAt).toLocaleString()}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
