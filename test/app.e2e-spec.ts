import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { createHmac } from 'crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service';

describe('Moonshine API (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let adminToken: string;
  let productId: string;
  const api = '/api/v1';

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRole('api')] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ rawBody: true, bufferLogs: true });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('reports readiness', async () => {
    const res = await request(app.getHttpServer()).get('/health/ready').expect(200);
    expect(res.body.status).toBe('ok');
  });

  it('serves the OpenAPI document', async () => {
    const res = await request(app.getHttpServer()).get('/docs-json').expect(200);
    expect(res.body.openapi).toMatch(/^3\./);
    expect(Object.keys(res.body.paths)).toContain('/api/v1/orders');
  });

  it('logs in the seeded owner', async () => {
    const res = await request(app.getHttpServer())
      .post(`${api}/auth/admin/login`)
      .send({ email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD })
      .expect(200);
    adminToken = res.body.data.tokens.accessToken;
    expect(res.body.data.admin.role).toBe('OWNER');
  });

  it('blocks admin routes without a token', async () => {
    const res = await request(app.getHttpServer()).get(`${api}/admin/orders`).expect(401);
    expect(res.body).toMatchObject({ success: false, error: { code: 'UNAUTHORIZED' } });
  });

  it('rejects unknown fields', async () => {
    const res = await request(app.getHttpServer()).post(`${api}/checkout/quote`).send({ items: [], hacker: true }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
  });

  it('creates a product as admin and lists it publicly', async () => {
    const cats = await request(app.getHttpServer()).get(`${api}/categories`).expect(200);
    const res = await request(app.getHttpServer())
      .post(`${api}/admin/products`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: `E2E Candle ${Date.now()}`, category: cats.body.data[0].slug, price: 450, stock: 3 })
      .expect(201);
    productId = res.body.data.id;
    const list = await request(app.getHttpServer()).get(`${api}/products`).query({ search: 'E2E Candle', limit: 50 }).expect(200);
    expect(list.body.data.some((p: { id: string }) => p.id === productId)).toBe(true);
    expect(list.body.meta.total).toBeGreaterThan(0);
  });

  it('prices a cart on the server and flags over-ordering', async () => {
    const res = await request(app.getHttpServer())
      .post(`${api}/checkout/quote`)
      .send({ items: [{ productId, quantity: 5 }] })
      .expect(200);
    expect(res.body.data.subtotal).toBe(2250);
    expect(res.body.data.shipping).toBe(0);
    expect(res.body.data.issues[0].code).toBe('OUT_OF_STOCK');
  });

  it('keeps a listed colour on the cart line and flags any other colour', async () => {
    const cats = await request(app.getHttpServer()).get(`${api}/categories`).expect(200);
    const created = await request(app.getHttpServer())
      .post(`${api}/admin/products`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: `E2E Pillar ${Date.now()}`, category: cats.body.data[0].slug, price: 300, stock: 5, colorOptions: ['Ivory', 'Sage'] })
      .expect(201);
    const quote = (colour: string) =>
      request(app.getHttpServer())
        .post(`${api}/checkout/quote`)
        .send({ items: [{ productId: created.body.data.id, quantity: 1, customization: { Colour: colour } }] })
        .expect(200);
    const listed = await quote('Sage');
    expect(listed.body.data.lines[0].customization).toEqual({ Colour: 'Sage' });
    expect(listed.body.data.issues).toEqual([]);
    const unlisted = await quote('Neon');
    expect(unlisted.body.data.issues[0].code).toBe('VALIDATION_FAILED');
  });

  it('places a Razorpay order, verifies payment once, and tracks it', async () => {
    const order = await request(app.getHttpServer())
      .post(`${api}/orders`)
      .send({
        customerName: 'Test Buyer',
        phone: '9876543210',
        email: 'buyer@example.com',
        deliveryAddress: '12 Lake Road, Banjara Hills',
        city: 'Hyderabad',
        state: 'Telangana',
        pincode: '500034',
        paymentMethod: 'RAZORPAY',
        items: [{ productId, quantity: 2 }],
      })
      .expect(201);
    const { order: created, payment } = order.body.data;
    expect(created.totalAmount).toBe(970);
    expect(payment.amount).toBe(97000);

    const stockAfter = await prisma.product.findUniqueOrThrow({ where: { id: productId } });
    expect(stockAfter.stock).toBe(1);

    const secret = process.env.RAZORPAY_KEY_SECRET ?? '';
    const paymentId = `pay_test_${Date.now()}`;
    const signature = secret ? createHmac('sha256', secret).update(`${payment.razorpayOrderId}|${paymentId}`).digest('hex') : 'simulated-signature';
    const body = { orderId: created.id, razorpay_order_id: payment.razorpayOrderId, razorpay_payment_id: paymentId, razorpay_signature: signature };

    const first = await request(app.getHttpServer()).post(`${api}/payments/razorpay/verify`).send(body).expect(200);
    expect(first.body.data.alreadyProcessed).toBe(false);
    const second = await request(app.getHttpServer()).post(`${api}/payments/razorpay/verify`).send(body).expect(200);
    expect(second.body.data.alreadyProcessed).toBe(true);

    await request(app.getHttpServer()).get(`${api}/orders/track`).query({ orderId: created.id, contact: '1111111111' }).expect(404);
    const tracked = await request(app.getHttpServer()).get(`${api}/orders/track`).query({ orderId: created.id, contact: 'buyer@example.com' }).expect(200);
    expect(tracked.body.data.status).toBe('Confirmed');
    expect(tracked.body.data.paymentStatus).toBe('PAID');
    expect(tracked.body.data.maskedPhone).toBe('******3210');
  });

  it('refuses an order that exceeds stock', async () => {
    const res = await request(app.getHttpServer())
      .post(`${api}/orders`)
      .send({
        customerName: 'Late Buyer',
        phone: '9876500000',
        email: 'late@example.com',
        deliveryAddress: '1 Hill Street, Jubilee Hills',
        city: 'Hyderabad',
        state: 'Telangana',
        pincode: '500033',
        paymentMethod: 'PAY_LATER',
        items: [{ productId, quantity: 2 }],
      })
      .expect(409);
    expect(res.body.error.code).toBe('OUT_OF_STOCK');
  });

  it('logs a customer in with an OTP and lists their orders', async () => {
    const req = await request(app.getHttpServer()).post(`${api}/auth/customer/otp/request`).send({ channel: 'email', identifier: 'buyer@example.com' }).expect(200);
    const code = req.body.data.devCode;
    expect(code).toMatch(/^\d{6}$/);
    const verify = await request(app.getHttpServer())
      .post(`${api}/auth/customer/otp/verify`)
      .send({ channel: 'email', identifier: 'buyer@example.com', code })
      .expect(200);
    const token = verify.body.data.tokens.accessToken;
    const orders = await request(app.getHttpServer()).get(`${api}/me/orders`).set('Authorization', `Bearer ${token}`).expect(200);
    expect(orders.body.data.length).toBeGreaterThan(0);

    const refreshed = await request(app.getHttpServer()).post(`${api}/auth/refresh`).send({ refreshToken: verify.body.data.tokens.refreshToken }).expect(200);
    expect(refreshed.body.data.refreshToken).not.toBe(verify.body.data.tokens.refreshToken);
    await request(app.getHttpServer()).post(`${api}/auth/refresh`).send({ refreshToken: verify.body.data.tokens.refreshToken }).expect(401);
    await request(app.getHttpServer()).post(`${api}/auth/refresh`).send({ refreshToken: refreshed.body.data.refreshToken }).expect(401);
  });
});
