import { execSync } from 'child_process';
import { PrismaClient } from '@prisma/client';

async function main(): Promise<void> {
  const url = new URL(process.env.DATABASE_URL!);
  const name = url.pathname.slice(1);
  const admin = new URL(url.toString());
  admin.pathname = '/postgres';
  const prisma = new PrismaClient({ datasources: { db: { url: admin.toString() } } });
  const exists = await prisma.$queryRawUnsafe<unknown[]>(`SELECT 1 FROM pg_database WHERE datname = '${name.replace(/'/g, '')}'`);
  if (!exists.length) await prisma.$executeRawUnsafe(`CREATE DATABASE "${name.replace(/"/g, '')}"`);
  await prisma.$disconnect();
  execSync('npx prisma migrate deploy', { stdio: 'inherit', env: process.env });
  execSync('npx ts-node --transpile-only prisma/seed.ts', { stdio: 'inherit', env: process.env });
}

void main();
