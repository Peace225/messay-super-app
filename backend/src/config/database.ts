import './messayBootstrap';
import { PrismaClient } from '@prisma/client';


if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL n'est pas défini dans le fichier .env");
}

// Initialisation simple et efficace
const prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
});

export default prisma;