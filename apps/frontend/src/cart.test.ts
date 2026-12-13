import { describe, expect, it } from 'vitest';
import { addToCart, cartCount, cartTotalCents, formatPrice, setQuantity } from './cart';
import type { Product } from './types';

const keyboard: Product = { id: 1, name: 'Keyboard', description: '', category: 'electronics', priceCents: 8999, stock: 3 };
const mouse: Product = { id: 2, name: 'Mouse', description: '', category: 'electronics', priceCents: 3499, stock: 10 };

describe('cart', () => {
  it('adds products and merges quantities', () => {
    let cart = addToCart([], keyboard);
    cart = addToCart(cart, keyboard);
    cart = addToCart(cart, mouse, 2);
    expect(cartCount(cart)).toBe(4);
    expect(cartTotalCents(cart)).toBe(8999 * 2 + 3499 * 2);
  });

  it('never exceeds available stock', () => {
    const cart = addToCart(addToCart([], keyboard, 2), keyboard, 5);
    expect(cart[0].quantity).toBe(3);
  });

  it('removes a line when quantity drops to zero', () => {
    const cart = setQuantity(addToCart([], mouse), 2, 0);
    expect(cart).toHaveLength(0);
  });

  it('formats cents as currency', () => {
    expect(formatPrice(8999)).toBe('$89.99');
  });
});
