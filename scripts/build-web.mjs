// Copies the browser-safe core (src/check.js and src/sources.js) into docs/lib, so the live checker on the
// GitHub Pages site runs the same code as the CLI and the MCP server. Run `npm run build:web` after changing
// either file; test/web.test.js fails if the copies drift.
import { copyFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
mkdirSync(path.join(root, "docs", "lib"), { recursive: true });
for (const file of ["check.js", "sources.js"]) {
  copyFileSync(path.join(root, "src", file), path.join(root, "docs", "lib", file));
  console.log(`docs/lib/${file}`);
}
