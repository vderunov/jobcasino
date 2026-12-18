// Fails unless every app source file is covered at 100% (lines, branches, functions).
// Node's coverage report only lists files the tests imported; this check also catches files
// no test touches. Reads the lcov report written by `pnpm test:coverage`.
import { globSync, readFileSync } from "node:fs";
import { relative } from "node:path";

/** Files that only run in a real browser or server, each with its reason. */
export const EXCLUDED: Record<string, string> = {
  "src/domain/test-db.ts": "test support, not app code",
  "src/app/[locale]/layout.tsx":
    "root layout: next/font and <html> only render inside Next.js",
};

const root = process.cwd();
const sources = globSync("{src,scripts}/**/*.{ts,tsx}").filter(
  (file) =>
    !/\.test\.tsx?$/.test(file) &&
    !file.endsWith(".d.ts") &&
    file !== "scripts/coverage-check.ts" &&
    !(file in EXCLUDED),
);

type Totals = {
  lines: [number, number];
  branches: [number, number];
  functions: [number, number];
};
const report = new Map<string, Totals>();
let current: Totals | null = null;
for (const line of readFileSync("coverage/lcov.info", "utf8").split("\n")) {
  const [tag, value = ""] = line.split(/:(.*)/s);
  if (tag === "SF") {
    current = { lines: [0, 0], branches: [0, 0], functions: [0, 0] };
    report.set(relative(root, value), current);
  } else if (current) {
    const n = Number(value);
    if (tag === "LF") current.lines[1] = n;
    if (tag === "LH") current.lines[0] = n;
    if (tag === "BRF") current.branches[1] = n;
    if (tag === "BRH") current.branches[0] = n;
    if (tag === "FNF") current.functions[1] = n;
    if (tag === "FNH") current.functions[0] = n;
  }
}

const problems: string[] = [];
for (const file of sources) {
  const totals = report.get(file);
  if (!totals) {
    problems.push(`${file}: no test imports it`);
    continue;
  }
  for (const [kind, [hit, found]] of Object.entries(totals))
    if (hit < found) problems.push(`${file}: ${kind} ${hit}/${found}`);
}

if (problems.length > 0) {
  console.error(
    `Coverage below 100% in ${problems.length} place(s):\n  ${problems.join("\n  ")}`,
  );
  process.exit(1);
}
console.log(`Coverage 100% across ${sources.length} files.`);
