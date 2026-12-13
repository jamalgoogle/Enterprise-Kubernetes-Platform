import { config } from './config';
import type { Order, Product, User } from './types';

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const TOKEN_KEY = 'shop.token';
// sessionStorage keeps the token for the tab only. A production app would prefer an httpOnly cookie.
export const tokenStore = {
  get: (): string | null => sessionStorage.getItem(TOKEN_KEY),
  set: (t: string) => sessionStorage.setItem(TOKEN_KEY, t),
  clear: () => sessionStorage.removeItem(TOKEN_KEY),
};

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  const token = tokenStore.get();
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(`${config.apiBaseUrl}${path}`, { ...init, headers });
  const body = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, body?.error?.message ?? `Request failed (${res.status})`);
  return body as T;
}

export const api = {
  listProducts: (q = ''): Promise<{ items: Product[] }> => request(`/api/products?q=${encodeURIComponent(q)}`),
  register: (name: string, email: string, password: string) =>
    request<{ user: User }>('/api/auth/register', { method: 'POST', body: JSON.stringify({ name, email, password }) }),
  login: (email: string, password: string) =>
    request<{ token: string; user: User }>('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  me: () => request<{ user: User }>('/api/auth/me'),
  createOrder: (items: { productId: number; quantity: number }[]) =>
    request<{ order: Order }>('/api/orders', { method: 'POST', body: JSON.stringify({ items }) }),
  listOrders: (): Promise<{ items: Order[] }> => request('/api/orders'),
};
