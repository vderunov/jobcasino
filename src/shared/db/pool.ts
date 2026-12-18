import "server-only";
import { Pool, type PoolClient } from "pg";
import { env } from "../env.ts";
import { pgConfig } from "./connection.ts";

const globalForPool = globalThis as unknown as { jcPool?: Pool };

/** One pool per server instance (reused across hot reloads in dev). */
export function getPool(): Pool {
  globalForPool.jcPool ??= new Pool({ ...pgConfig(env.databaseUrl), max: 5 });
  return globalForPool.jcPool;
}

type IsolationLevel = "READ COMMITTED" | "REPEATABLE READ" | "SERIALIZABLE";

/** Runs `fn` inside a transaction; rolls back on any error. */
export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>,
  isolation: IsolationLevel = "READ COMMITTED",
): Promise<T> {
  const client = await getPool().connect();
  let result: T;
  try {
    await client.query(`BEGIN ISOLATION LEVEL ${isolation}`);
    result = await fn(client);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  return result;
}
