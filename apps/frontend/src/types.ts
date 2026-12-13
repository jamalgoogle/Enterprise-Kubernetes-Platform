export interface Product {
  id: number;
  name: string;
  description: string;
  category: string;
  priceCents: number;
  stock: number;
}

export interface User {
  id: number;
  email: string;
  name: string;
  role: 'customer' | 'admin';
}

export interface OrderItem {
  productId: number;
  name: string;
  unitPriceCents: number;
  quantity: number;
}

export interface Order {
  id: number;
  status: string;
  totalCents: number;
  items: OrderItem[];
  paymentReference?: string | null;
  createdAt: string;
}

export interface CartLine {
  product: Product;
  quantity: number;
}
