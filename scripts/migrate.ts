import { fileURLToPath } from "node:url";
import pg from "pg";
import { pgConfig } from "../src/shared/db/connection.ts";
import { migrate, scriptDatabaseUrl } from "./migrations.ts";

// Direct (non-pooled) connection: DDL and session advisory locks need a real session.
const client = new pg.Client(pgConfig(scriptDatabaseUrl()));
await client.connect();
try {
  await migrate(
    client,
    fileURLToPath(new URL("../db/migrations", import.meta.url)),
  );
} finally {
  await client.end();
}
