import { useState } from 'react';
import { api } from '../api';
import { cartTotalCents, formatPrice } from '../cart';
import type { CartLine, Order, User } from '../types';

interface Props {
  lines: CartLine[];
  user: User | null;
  onQuantity: (productId: number, quantity: number) => void;
  onOrdered: () => void;
  onNeedLogin: () => void;
}

export function CartView({ lines, user, onQuantity, onOrdered, onNeedLogin }: Props) {
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function checkout() {
    if (!user) return onNeedLogin();
    setBusy(true);
    setError('');
    try {
      const { order: created } = await api.createOrder(lines.map((l) => ({ productId: l.product.id, quantity: l.quantity })));
      setOrder(created);
      onOrdered();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout failed');
    } finally {
      setBusy(false);
    }
  }

  if (order) {
    return (
      <div className="card narrow">
        <h2>Order #{order.id}: {order.status}</h2>
        <p>Total {formatPrice(order.totalCents)}</p>
        {order.paymentReference && <p>Payment reference: <code>{order.paymentReference}</code></p>}
      </div>
    );
  }
  if (lines.length === 0) return <p>Your cart is empty.</p>;

  return (
    <div className="card">
      <h2>Your cart</h2>
      <table>
        <tbody>
          {lines.map((l) => (
            <tr key={l.product.id}>
              <td>{l.product.name}</td>
              <td>
                <input type="number" min={0} max={l.product.stock} value={l.quantity}
                  onChange={(e) => onQuantity(l.product.id, Number(e.target.value))} />
              </td>
              <td>{formatPrice(l.product.priceCents * l.quantity)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="price">Total {formatPrice(cartTotalCents(lines))}</p>
      <p className="note">Payments are simulated. No card details are collected or stored.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button disabled={busy} onClick={checkout}>{user ? (busy ? 'Processing...' : 'Place order (simulated payment)') : 'Sign in to checkout'}</button>
    </div>
  );
}
