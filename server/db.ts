import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "@shared/schema";

const { Pool } = pg;

// O Supabase fornece uma DATABASE_URL que já inclui as credenciais necessárias.
// Certifique-se de usar o modo "Transaction" ou "Session" conforme sua necessidade.
const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error(
    "DATABASE_URL deve estar configurada nas variáveis de ambiente.",
  );
}

export const pool = new Pool({ 
  connectionString,
  ssl: { rejectUnauthorized: false }
});

export const db = drizzle(pool, { schema });
