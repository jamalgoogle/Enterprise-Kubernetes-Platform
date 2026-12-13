import { useEffect, useState } from 'react';
import { api } from '../api';
import { formatPrice } from '../cart';
import type { Product } from '../types';

export function ProductList({ onAdd }: { onAdd: (p: Product) => void }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      setLoading(true);
      api.listProducts(query)
        .then((r) => { setProducts(r.items); setError(''); })
        .catch((e: Error) => setError(e.message))
        .finally(() => setLoading(false));
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  return (
    <section>
      <input className="search" placeholder="Search products..." value={query} onChange={(e) => setQuery(e.target.value)} />
      {error && <p className="error" role="alert">{error}</p>}
      {loading && <p>Loading...</p>}
      <div className="grid">
        {products.map((p) => (
          <article className="card" key={p.id}>
            <span className="tag">{p.category}</span>
            <h3>{p.name}</h3>
            <p>{p.description}</p>
            <p className="price">{formatPrice(p.priceCents)}</p>
            <button disabled={p.stock === 0} onClick={() => onAdd(p)}>{p.stock === 0 ? 'Out of stock' : 'Add to cart'}</button>
          </article>
        ))}
      </div>
    </section>
  );
}
