import type { CartLine, Product } from './types';

// Pure functions: easy to unit test, no React or browser dependencies.
export function addToCart(lines: CartLine[], product: Product, quantity = 1): CartLine[] {
  const existing = lines.find((l) => l.product.id === product.id);
  if (!existing) return [...lines, { product, quantity: Math.min(quantity, product.stock) }];
  return lines.map((l) =>
    l.product.id === product.id ? { ...l, quantity: Math.min(l.quantity + quantity, product.stock) } : l,
  );
}

export function setQuantity(lines: CartLine[], productId: number, quantity: number): CartLine[] {
  if (quantity <= 0) return lines.filter((l) => l.product.id !== productId);
  return lines.map((l) =>
    l.product.id === productId ? { ...l, quantity: Math.min(quantity, l.product.stock) } : l,
  );
}

export const cartCount = (lines: CartLine[]): number => lines.reduce((n, l) => n + l.quantity, 0);

export const cartTotalCents = (lines: CartLine[]): number =>
  lines.reduce((sum, l) => sum + l.product.priceCents * l.quantity, 0);

export const formatPrice = (cents: number): string =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
