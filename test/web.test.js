import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

test("the live checker on the project page runs the same core as the CLI and MCP server", () => {
  for (const file of ["check.js", "sources.js"]) {
    const src = readFileSync(path.join(root, "src", file), "utf8");
    const web = readFileSync(path.join(root, "docs", "lib", file), "utf8");
    assert.equal(web, src, `docs/lib/${file} differs from src/${file}: run npm run build:web`);
  }
});

test("the core stays browser-safe: no imports, no Node globals", () => {
  for (const file of ["check.js", "sources.js"]) {
    const code = readFileSync(path.join(root, "src", file), "utf8");
    assert.doesNotMatch(code, /^\s*import\s/m, `${file} must not import anything`);
    assert.doesNotMatch(code, /\b(process|Buffer|require)\b[.(]/, `${file} must not use Node globals`);
  }
});
