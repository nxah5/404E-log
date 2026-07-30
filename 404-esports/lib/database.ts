import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { SCHEMA_STATEMENTS } from "../db/schema";

type Queryable = Pick<Pool, "query"> | Pick<PoolClient, "query">;

type GlobalDatabase = typeof globalThis & {
  four04PgPool?: Pool;
  four04SchemaPromise?: Promise<void>;
};

const globalDatabase = globalThis as GlobalDatabase;

function databaseUrl() {
  const value = process.env.DATABASE_URL?.trim() ?? "";
  if (!value) return "";
  try {
    const parsed = new URL(value);
    const sslMode = parsed.searchParams.get("sslmode");
    if (sslMode && ["prefer", "require", "verify-ca"].includes(sslMode)) {
      parsed.searchParams.set("sslmode", "verify-full");
    }
    return parsed.toString();
  } catch {
    return value;
  }
}

export function isDatabaseConfigured() {
  return Boolean(databaseUrl());
}

function createPool() {
  const connectionString = databaseUrl();
  if (!connectionString) {
    throw new Error("DATABASE_URL 환경 변수가 설정되지 않았습니다.");
  }
  return new Pool({
    connectionString,
    max: Math.max(1, Math.min(10, Number(process.env.PG_POOL_MAX ?? 5))),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 15_000,
  });
}

export function getPool() {
  globalDatabase.four04PgPool ??= createPool();
  return globalDatabase.four04PgPool;
}

export function postgresSql(sql: string) {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

function aliasesFor(sql: string) {
  const aliases = new Map<string, string>();
  for (const match of sql.matchAll(/\bAS\s+"?([A-Za-z_][A-Za-z0-9_]*)"?/gi)) {
    aliases.set(match[1].toLowerCase(), match[1]);
  }
  return aliases;
}

function normalizeValue(value: unknown) {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "bigint") {
    const numeric = Number(value);
    return Number.isSafeInteger(numeric) ? numeric : value.toString();
  }
  return value;
}

function normalizeRows<T extends QueryResultRow>(sql: string, rows: T[]) {
  const aliases = aliasesFor(sql);
  return rows.map((row) => {
    const normalized: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(row)) {
      normalized[aliases.get(key.toLowerCase()) ?? key] = normalizeValue(value);
    }
    return normalized;
  });
}

export class PgStatement {
  readonly sql: string;
  readonly values: unknown[];

  constructor(sql: string, values: unknown[] = []) {
    this.sql = sql;
    this.values = values;
  }

  bind(...values: unknown[]) {
    return new PgStatement(this.sql, values);
  }

  async execute(queryable: Queryable = getPool()) {
    return queryable.query(postgresSql(this.sql), this.values);
  }

  async all<T extends QueryResultRow = QueryResultRow>() {
    const result = await this.execute();
    return { results: normalizeRows(this.sql, result.rows as T[]) as T[] };
  }

  async first<T extends QueryResultRow = QueryResultRow>() {
    const result = await this.execute();
    return (normalizeRows(this.sql, result.rows as T[])[0] as T | undefined) ?? null;
  }

  async run() {
    const result = await this.execute();
    return {
      success: true,
      meta: { changes: result.rowCount ?? 0 },
    };
  }
}

export const database = {
  prepare(sql: string) {
    return new PgStatement(sql);
  },

  async batch(statements: PgStatement[]) {
    const client = await getPool().connect();
    try {
      await client.query("BEGIN");
      const results = [];
      for (const statement of statements) {
        results.push(await statement.execute(client));
      }
      await client.query("COMMIT");
      return results;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  },
};

export async function ensureDatabaseSchema() {
  if (!globalDatabase.four04SchemaPromise) {
    globalDatabase.four04SchemaPromise = (async () => {
      for (const statement of SCHEMA_STATEMENTS) {
        await getPool().query(statement);
      }
    })().catch((error) => {
      globalDatabase.four04SchemaPromise = undefined;
      throw error;
    });
  }
  await globalDatabase.four04SchemaPromise;
}

export async function databaseHealth() {
  const startedAt = Date.now();
  await ensureDatabaseSchema();
  await getPool().query("SELECT 1");
  return { latencyMs: Date.now() - startedAt };
}
