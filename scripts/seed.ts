import pg from "pg";
import { pgConfig } from "../src/shared/db/connection.ts";
import { scriptDatabaseUrl } from "./migrations.ts";
import { seedReference } from "./seed-reference.ts";

const client = new pg.Client(pgConfig(scriptDatabaseUrl()));
await client.connect();
try {
  console.log(await seedReference(client));
} finally {
  await client.end();
}
