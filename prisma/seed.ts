import { OrderStatus, Prisma, PrismaClient, ReviewStatus } from '@prisma/client';
import argon2 from 'argon2';
import { readFileSync } from 'fs';
import { join, resolve } from 'path';

interface LegacyVariant {
  id: string;
  name: string;
  price: number;
  salePrice?: number;
  stock: number;
  sku?: string;
}

interface LegacyProduct {
  id: string;
  slug: string;
  name: string;
  category: string;
  subcategory?: string;
  description: string;
  price: number;
  salePrice?: number;
  images: string[];
  stock: number;
  variants?: LegacyVariant[];
  dimensions?: string;
  weight?: string;
  materials?: string;
  fragranceInfo?: string;
  colorOptions?: string[];
  customizationFields?: unknown[];
  careInstructions?: string;
  shippingInfo?: string;
  tags?: string[];
  isFeatured?: boolean;
  isBestseller?: boolean;
  isNewArrival?: boolean;
  status: 'active' | 'out_of_stock' | 'hidden';
  createdAt?: string;
}

interface LegacyOrder {
  id: string;
  customerName: string;
  phone: string;
  email: string;
  instagramUsername?: string;
  deliveryAddress: string;
  city: string;
  state: string;
  pincode: string;
  items: { productId: string; productName: string; productImage?: string; variantId?: string; variantName?: string; price: number; quantity: number; customizationDetails?: Record<string, string> }[];
  subtotal: number;
  discountTotal: number;
  shippingFee: number;
  totalAmount: number;
  customerNotes?: string;
  giftMessage?: string;
  preferredContact?: 'Phone' | 'WhatsApp' | 'Email' | 'Instagram';
  status: OrderStatus;
  internalNotes?: string;
  statusHistory?: { status: OrderStatus; timestamp: string; note?: string }[];
  createdAt: string;
}

interface LegacyDb {
  categories: { id: string; name: string; slug: string; description?: string; image?: string }[];
  products: LegacyProduct[];
  reviews: { id: string; productId: string; orderId?: string; customerName: string; customerEmail?: string; rating: number; comment: string; images?: string[]; verifiedPurchase: boolean; status: ReviewStatus; isFeatured?: boolean; createdAt: string }[];
  discounts: { id: string; title: string; targetType: 'all' | 'category' | 'product'; targetId?: string; discountPercent: number; startDate?: string; endDate?: string; isActive: boolean; code?: string }[];
  settings: { businessName: string; tagline: string; email: string; phone: string; whatsapp: string; instagram: string; currency: string; currencySymbol: string; address: string; freeShippingThreshold: number; defaultShippingFee: number };
  orders?: LegacyOrder[];
  messages?: { id: string; name: string; phone: string; email: string; subject: string; message: string; imageUrl?: string; status: 'unread' | 'read' | 'replied'; replyNote?: string; repliedAt?: string; createdAt: string }[];
}

const prisma = new PrismaClient();
const paise = (rupees: number | undefined | null): number | null => (rupees === undefined || rupees === null ? null : Math.round(rupees * 100));
const digits = (phone: string): string => phone.replace(/\D/g, '').slice(-10);

async function seedAdmin(): Promise<void> {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) {
    console.warn('ADMIN_EMAIL / ADMIN_PASSWORD not set; skipping owner account');
    return;
  }
  const existing = await prisma.adminUser.findUnique({ where: { email } });
  if (existing) {
    console.log(`Owner ${email} already exists`);
    return;
  }
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 });
  await prisma.adminUser.create({ data: { email, name: 'Store Owner', role: 'OWNER', passwordHash } });
  console.log(`Created owner ${email}`);
}

async function seedCatalog(db: LegacyDb): Promise<void> {
  const s = db.settings;
  await prisma.storeSettings.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      businessName: s.businessName,
      tagline: s.tagline,
      email: s.email,
      phone: s.phone,
      whatsapp: s.whatsapp,
      instagram: s.instagram,
      currency: s.currency,
      currencySymbol: s.currencySymbol,
      address: s.address,
      freeShippingThresholdPaise: paise(s.freeShippingThreshold)!,
      defaultShippingFeePaise: paise(s.defaultShippingFee)!,
    },
  });

  for (const [i, c] of db.categories.entries()) {
    if (c.slug === 'new-arrivals' || c.slug === 'sale') continue;
    await prisma.category.upsert({
      where: { slug: c.slug },
      update: {},
      create: { id: c.id, name: c.name, slug: c.slug, description: c.description, image: c.image, sortOrder: i },
    });
  }

  for (const p of db.products) {
    const category = await prisma.category.findUnique({ where: { slug: p.category } });
    if (!category) {
      console.warn(`Skipping ${p.id}: unknown category ${p.category}`);
      continue;
    }
    const variants = p.variants ?? [];
    const stock = variants.length ? variants.reduce((n, v) => n + v.stock, 0) : p.stock;
    const price = paise(p.price)!;
    const sale = p.salePrice && p.salePrice < p.price ? paise(p.salePrice) : null;
    await prisma.product.upsert({
      where: { id: p.id },
      update: {},
      create: {
        id: p.id,
        slug: p.slug,
        name: p.name,
        categoryId: category.id,
        subcategory: p.subcategory,
        description: p.description,
        pricePaise: price,
        salePricePaise: sale,
        effectivePricePaise: sale ?? price,
        stock,
        images: p.images,
        dimensions: p.dimensions,
        weight: p.weight,
        materials: p.materials,
        fragranceInfo: p.fragranceInfo,
        colorOptions: p.colorOptions ?? [],
        customizationFields: (p.customizationFields ?? []) as Prisma.InputJsonValue,
        careInstructions: p.careInstructions,
        shippingInfo: p.shippingInfo,
        tags: p.tags ?? [],
        isFeatured: Boolean(p.isFeatured),
        isBestseller: Boolean(p.isBestseller),
        isNewArrival: Boolean(p.isNewArrival),
        status: p.status === 'hidden' ? 'hidden' : stock > 0 ? 'active' : 'out_of_stock',
        variants: {
          create: variants.map((v, i) => {
            const vp = paise(v.price)!;
            const vs = v.salePrice && v.salePrice < v.price ? paise(v.salePrice) : null;
            return { id: `${p.id}-${v.id}`, name: v.name, sku: v.sku, pricePaise: vp, salePricePaise: vs, effectivePricePaise: vs ?? vp, stock: v.stock, sortOrder: i };
          }),
        },
      },
    });
  }

  for (const d of db.discounts) {
    if (d.code && (await prisma.discount.findUnique({ where: { code: d.code.toUpperCase() } }))) continue;
    await prisma.discount.create({
      data: {
        title: d.title,
        percent: Math.round(d.discountPercent),
        targetType: d.targetType,
        targetId: d.targetType === 'all' ? null : d.targetId,
        code: d.code?.toUpperCase(),
        startsAt: d.startDate ? new Date(d.startDate) : new Date(),
        endsAt: d.endDate ? new Date(d.endDate) : null,
        isActive: d.isActive,
      },
    });
  }
}

async function seedOrdersAndMessages(db: LegacyDb): Promise<void> {
  for (const o of db.orders ?? []) {
    if (await prisma.order.findUnique({ where: { id: o.id } })) continue;
    const history = o.statusHistory?.length ? o.statusHistory : [{ status: o.status, timestamp: o.createdAt, note: 'Imported' }];
    const productIds = new Set((await prisma.product.findMany({ select: { id: true } })).map((p) => p.id));
    await prisma.order.create({
      data: {
        id: o.id,
        customerName: o.customerName,
        phone: digits(o.phone),
        email: o.email.toLowerCase(),
        instagramUsername: o.instagramUsername,
        deliveryAddress: o.deliveryAddress,
        city: o.city,
        state: o.state,
        pincode: o.pincode,
        subtotalPaise: paise(o.subtotal)!,
        discountPaise: paise(o.discountTotal) ?? 0,
        shippingPaise: paise(o.shippingFee) ?? 0,
        totalPaise: paise(o.totalAmount)!,
        customerNotes: o.customerNotes,
        giftMessage: o.giftMessage,
        preferredContact: o.preferredContact ?? 'WhatsApp',
        status: o.status,
        paymentMethod: o.internalNotes?.toLowerCase().includes('razorpay') ? 'RAZORPAY' : 'PAY_LATER',
        paymentStatus: ['Confirmed', 'Preparing', 'Ready', 'Shipped', 'Delivered'].includes(o.status) ? 'PAID' : 'PENDING',
        internalNotes: o.internalNotes,
        stockReleased: true,
        createdAt: new Date(o.createdAt),
        items: {
          create: o.items.map((i) => ({
            productId: productIds.has(i.productId) ? i.productId : null,
            variantId: i.variantId ? `${i.productId}-${i.variantId}` : null,
            productName: i.productName,
            productImage: i.productImage,
            variantName: i.variantName,
            unitPricePaise: paise(i.price)!,
            listPricePaise: paise(i.price)!,
            quantity: i.quantity,
            customization: i.customizationDetails ?? {},
          })),
        },
        events: { create: history.map((h) => ({ status: h.status, note: h.note, actorType: 'import', createdAt: new Date(h.timestamp) })) },
      },
    });
  }

  for (const m of db.messages ?? []) {
    if (await prisma.contactMessage.findUnique({ where: { id: m.id } })) continue;
    await prisma.contactMessage.create({
      data: {
        id: m.id,
        name: m.name,
        phone: m.phone,
        email: m.email.toLowerCase(),
        subject: m.subject,
        message: m.message,
        imageUrl: m.imageUrl,
        status: m.status,
        replyNote: m.replyNote,
        repliedAt: m.repliedAt ? new Date(m.repliedAt) : null,
        createdAt: new Date(m.createdAt),
      },
    });
  }

  const year = new Date().getFullYear();
  const maxOrder = await prisma.order.findFirst({ where: { id: { startsWith: `ORD-${year}-` } }, orderBy: { id: 'desc' } });
  if (maxOrder) {
    const n = Number(maxOrder.id.split('-')[2]);
    await prisma.sequence.upsert({ where: { key: `order:${year}` }, update: { value: { set: n } }, create: { key: `order:${year}`, value: n } });
  }
}

async function seedReviews(db: LegacyDb): Promise<void> {
  for (const r of db.reviews) {
    if (await prisma.review.findUnique({ where: { id: r.id } })) continue;
    const product = await prisma.product.findUnique({ where: { id: r.productId } });
    if (!product) continue;
    const order = r.orderId ? await prisma.order.findUnique({ where: { id: r.orderId } }) : null;
    await prisma.review.create({
      data: {
        id: r.id,
        productId: r.productId,
        orderId: order?.id ?? null,
        customerName: r.customerName,
        customerEmail: r.customerEmail,
        rating: r.rating,
        comment: r.comment,
        images: r.images ?? [],
        verifiedPurchase: r.verifiedPurchase,
        status: r.status,
        isFeatured: Boolean(r.isFeatured),
        createdAt: new Date(r.createdAt),
      },
    });
  }
  const products = await prisma.product.findMany({ select: { id: true } });
  for (const p of products) {
    const agg = await prisma.review.aggregate({ where: { productId: p.id, status: 'approved' }, _avg: { rating: true }, _count: { _all: true } });
    await prisma.product.update({
      where: { id: p.id },
      data: { ratingAvg: agg._avg.rating ? Math.round(agg._avg.rating * 10) / 10 : null, reviewCount: agg._count._all },
    });
  }
}

async function main(): Promise<void> {
  const source = process.env.SEED_SOURCE ? resolve(process.env.SEED_SOURCE) : join(__dirname, 'seed-data', 'catalog.json');
  const db = JSON.parse(readFileSync(source, 'utf8')) as LegacyDb;
  console.log(`Seeding from ${source}`);
  await seedAdmin();
  await seedCatalog(db);
  await seedOrdersAndMessages(db);
  await seedReviews(db);
  console.log('Seed complete');
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
