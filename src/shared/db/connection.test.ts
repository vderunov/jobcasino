import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { pgConfig } from "./connection.ts";

describe("pgConfig", () => {
  it("replaces sslmode=require with verified TLS and keeps other params", () => {
    const config = pgConfig(
      "postgres://u:p@host/db?sslmode=require&channel_binding=require",
    );
    assert.deepEqual(config.ssl, { rejectUnauthorized: true });
    assert.equal(
      config.connectionString,
      "postgres://u:p@host/db?channel_binding=require",
    );
  });

  it("leaves TLS off for local databases", () => {
    assert.equal(pgConfig("postgres://u:p@localhost/db").ssl, undefined);
    assert.equal(
      pgConfig("postgres://u:p@localhost/db?sslmode=disable").ssl,
      undefined,
    );
  });
});
