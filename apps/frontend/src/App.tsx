import { useEffect, useState } from 'react';
import { api, tokenStore } from './api';
import { addToCart, cartCount, setQuantity } from './cart';
import { config } from './config';
import { AuthForm } from './components/AuthForm';
import { CartView } from './components/CartView';
import { OrdersView } from './components/OrdersView';
import { ProductList } from './components/ProductList';
import type { CartLine, User } from './types';

type View = 'products' | 'cart' | 'orders' | 'auth';

export default function App() {
  const [view, setView] = useState<View>('products');
  const [user, setUser] = useState<User | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);

  // Restore the session if a token exists for this tab.
  useEffect(() => {
    if (!tokenStore.get()) return;
    api.me().then((r) => setUser(r.user)).catch(() => tokenStore.clear());
  }, []);

  function logout() {
    tokenStore.clear();
    setUser(null);
    setView('products');
  }

  return (
    <>
      <header>
        <strong>Enterprise Shop</strong>
        <span className="env">{config.environment}</span>
        <nav>
          <button className="link" onClick={() => setView('products')}>Products</button>
          <button className="link" onClick={() => setView('cart')}>Cart ({cartCount(cart)})</button>
          {user && <button className="link" onClick={() => setView('orders')}>Orders</button>}
          {user
            ? <button className="link" onClick={logout}>Sign out ({user.name})</button>
            : <button className="link" onClick={() => setView('auth')}>Sign in</button>}
        </nav>
      </header>
      <main>
        {view === 'products' && <ProductList onAdd={(p) => setCart((c) => addToCart(c, p))} />}
        {view === 'cart' && (
          <CartView lines={cart} user={user}
            onQuantity={(id, q) => setCart((c) => setQuantity(c, id, q))}
            onOrdered={() => setCart([])} onNeedLogin={() => setView('auth')} />
        )}
        {view === 'orders' && user && <OrdersView />}
        {view === 'auth' && <AuthForm onLogin={(u) => { setUser(u); setView('products'); }} />}
      </main>
    </>
  );
}
