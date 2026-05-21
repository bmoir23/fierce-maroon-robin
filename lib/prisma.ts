import { PrismaClient } from "@prisma/client";
import { PrismaBetterSQLite3 } from "@prisma/adapter-better-sqlite3";

declare global {
  var prisma: PrismaClient | undefined;
}

// Use SQLite adapter for the database
const adapter = new PrismaBetterSQLite3({
  url: process.env.DATABASE_URL || "file:./prisma/dev.db",
});

// Create a singleton Prisma client
const prisma = global.prisma || new PrismaClient({ adapter });

if (process.env.NODE_ENV !== "production") {
  global.prisma = prisma;
}

export default prisma;