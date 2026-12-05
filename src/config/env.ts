import { z } from 'zod';

const bool = z
  .union([z.boolean(), z.string()])
  .transform((v) => (typeof v === 'boolean' ? v : ['true', '1', 'yes'].includes(v.toLowerCase())));

const csv = z
  .string()
  .default('')
  .transform((v) =>
    v
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    APP_ROLE: z.enum(['api', 'worker', 'all']).default('all'),
    PORT: z.coerce.number().int().positive().default(4000),
    API_PREFIX: z.string().default('api/v1'),
    PUBLIC_BASE_URL: z.string().url().default('http://localhost:4000'),
    STOREFRONT_URL: z.string().url().default('https://www.moonshinestudio.in'),
    CORS_ORIGINS: csv,
    TRUST_PROXY: z.coerce.number().int().min(0).default(1),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

    DATABASE_URL: z.string().min(1),
    REDIS_URL: z.string().min(1).default('redis://localhost:6379'),

    JWT_SECRET: z.string().min(16),
    JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
    REFRESH_TTL_DAYS: z.coerce.number().int().positive().default(30),
    COOKIE_SECURE: bool.default(false),

    SWAGGER_ENABLED: bool.default(true),
    SWAGGER_USER: z.string().optional(),
    SWAGGER_PASSWORD: z.string().optional(),

    RAZORPAY_KEY_ID: z.string().optional(),
    RAZORPAY_KEY_SECRET: z.string().optional(),
    RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
    ORDER_PAYMENT_TTL_MINUTES: z.coerce.number().int().positive().default(30),

    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.coerce.number().int().positive().default(587),
    SMTP_SECURE: bool.default(false),
    SMTP_USER: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),
    MAIL_FROM: z.string().default('The Little Cozy Moonshine <no-reply@localhost>'),
    OWNER_NOTIFICATION_EMAIL: z.string().email().optional(),

    STORAGE_DRIVER: z.enum(['local', 'cloudinary']).default('local'),
    CLOUDINARY_URL: z.string().optional(),
    UPLOAD_MAX_BYTES: z.coerce.number().int().positive().default(5 * 1024 * 1024),

    OTP_TTL_SECONDS: z.coerce.number().int().positive().default(300),
    OTP_DEV_LOG: bool.default(true),

    ADMIN_EMAIL: z.string().email().optional(),
    ADMIN_PASSWORD: z.string().min(10).optional(),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') return;
    if (env.JWT_SECRET.length < 8) {
      ctx.addIssue({ code: 'custom', path: ['JWT_SECRET'], message: 'must be at least 8 characters in production' });
    }
    if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET || !env.RAZORPAY_WEBHOOK_SECRET) {
      ctx.addIssue({ code: 'custom', path: ['RAZORPAY_KEY_ID'], message: 'Razorpay keys and webhook secret are required in production' });
    }
    // if (env.STORAGE_DRIVER === 'cloudinary' && !env.CLOUDINARY_URL) {
    //   ctx.addIssue({ code: 'custom', path: ['CLOUDINARY_URL'], message: 'required when STORAGE_DRIVER=cloudinary' });
    // }
    // if (env.SWAGGER_ENABLED && (!env.SWAGGER_USER || !env.SWAGGER_PASSWORD)) {
    //   ctx.addIssue({ code: 'custom', path: ['SWAGGER_USER'], message: 'Swagger in production requires SWAGGER_USER and SWAGGER_PASSWORD' });
    // }
  });

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const cleaned = Object.fromEntries(Object.entries(raw).filter(([, v]) => v !== '' && v !== undefined));
  const parsed = envSchema.safeParse(cleaned);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}
