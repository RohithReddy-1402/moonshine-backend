export const QUEUES = {
  NOTIFICATIONS: 'notifications',
  ORDERS: 'orders',
  MAINTENANCE: 'maintenance',
} as const;

export const JOBS = {
  SEND_EMAIL: 'send-email',
  EXPIRE_ORDER: 'expire-order',
  RECOMPUTE_PRICES: 'recompute-prices',
} as const;
