import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  loadMigrations,
  type Migration,
  pendingMigrations,
} from "./migrations.ts";

const m = (name: string, checksum = "x"): Migration => ({
  name,
  sql: "",
  checksum,
});

describe("loadMigrations", () => {
  it("loads NNNN_name.sql files in order and ignores others", async () => {
    const dir = await mkdtemp(join(tmpdir(), "jc-migrations-"));
    await writeFile(join(dir, "0002_b.sql"), "select 2;");
    await writeFile(join(dir, "0001_a.sql"), "select 1;");
    await writeFile(join(dir, "README.md"), "ignored");

    const loaded = await loadMigrations(dir);
    assert.deepEqual(
      loaded.map((x) => x.name),
      ["0001_a.sql", "0002_b.sql"],
    );
    assert.equal(loaded[0]?.checksum.length, 64);
  });
});

describe("pendingMigrations", () => {
  it("returns only unapplied migrations", () => {
    const pending = pendingMigrations(
      [m("0001_a.sql"), m("0002_b.sql")],
      new Map([["0001_a.sql", "x"]]),
    );
    assert.deepEqual(
      pending.map((x) => x.name),
      ["0002_b.sql"],
    );
  });

  it("rejects edited applied migrations", () => {
    assert.throws(
      () =>
        pendingMigrations(
          [m("0001_a.sql", "new")],
          new Map([["0001_a.sql", "old"]]),
        ),
      /modified/,
    );
  });

  it("rejects applied migrations missing from disk", () => {
    assert.throws(
      () => pendingMigrations([], new Map([["0001_a.sql", "x"]])),
      /missing/,
    );
  });
});
