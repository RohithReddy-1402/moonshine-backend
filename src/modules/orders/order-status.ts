import { OrderStatus } from '@prisma/client';

export const ORDER_FLOW: OrderStatus[] = ['New', 'Contacted', 'Confirmed', 'Preparing', 'Ready', 'Shipped', 'Delivered'];

const TERMINAL: OrderStatus[] = ['Delivered', 'Cancelled'];

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  if (from === to || TERMINAL.includes(from)) return false;
  if (to === 'Cancelled') return ORDER_FLOW.indexOf(from) < ORDER_FLOW.indexOf('Shipped');
  return ORDER_FLOW.indexOf(to) > ORDER_FLOW.indexOf(from);
}

export function allowedNext(from: OrderStatus): OrderStatus[] {
  return [...ORDER_FLOW, 'Cancelled' as OrderStatus].filter((to) => canTransition(from, to));
}

export const HOLDS_STOCK = (status: OrderStatus): boolean => status !== 'Cancelled';
