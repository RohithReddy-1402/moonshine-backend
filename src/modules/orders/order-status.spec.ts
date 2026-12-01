import { allowedNext, canTransition } from './order-status';

describe('order status workflow', () => {
  it('allows forward moves along the flow', () => {
    expect(canTransition('New', 'Contacted')).toBe(true);
    expect(canTransition('New', 'Preparing')).toBe(true);
    expect(canTransition('Ready', 'Shipped')).toBe(true);
    expect(canTransition('Shipped', 'Delivered')).toBe(true);
  });

  it('rejects backward moves and no-ops', () => {
    expect(canTransition('Confirmed', 'New')).toBe(false);
    expect(canTransition('Shipped', 'Ready')).toBe(false);
    expect(canTransition('New', 'New')).toBe(false);
  });

  it('allows cancelling only before shipping', () => {
    expect(canTransition('Ready', 'Cancelled')).toBe(true);
    expect(canTransition('Shipped', 'Cancelled')).toBe(false);
    expect(canTransition('Delivered', 'Cancelled')).toBe(false);
  });

  it('treats delivered and cancelled as terminal', () => {
    expect(allowedNext('Delivered')).toEqual([]);
    expect(allowedNext('Cancelled')).toEqual([]);
  });

  it('lists next statuses for a new order', () => {
    expect(allowedNext('New')).toEqual(['Contacted', 'Confirmed', 'Preparing', 'Ready', 'Shipped', 'Delivered', 'Cancelled']);
  });
});
