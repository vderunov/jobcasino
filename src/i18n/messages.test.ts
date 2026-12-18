import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { locales } from "./config.ts";

type Tree = { [key: string]: string | Tree };

const PLURAL_KEYS = new Set(["zero", "one", "two", "few", "many", "other"]);
const isPluralNode = (node: Tree) =>
  Object.keys(node).every((k) => PLURAL_KEYS.has(k)) && "other" in node;

/** Leaf paths; plural groups count as one leaf since languages use different forms. */
function paths(tree: Tree, prefix = ""): string[] {
  return Object.entries(tree).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string" || isPluralNode(value)) return [path];
    return paths(value, path);
  });
}

const load = async (locale: string): Promise<Tree> =>
  JSON.parse(
    await readFile(
      new URL(`./messages/${locale}.json`, import.meta.url),
      "utf8",
    ),
  );

describe("message dictionaries", () => {
  it("every locale has exactly the English keys", async () => {
    const reference = paths(await load("en")).sort();
    for (const locale of locales) {
      assert.deepEqual(
        paths(await load(locale)).sort(),
        reference,
        `keys differ in ${locale}.json`,
      );
    }
  });
});
