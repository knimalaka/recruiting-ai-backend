import { PrismaClient } from '@prisma/client';
const g = globalThis;
export const db = g._prisma ?? (g._prisma = new PrismaClient());
