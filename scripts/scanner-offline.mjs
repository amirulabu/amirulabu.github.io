import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

// Follow the generated island and its lazy imports, including the PDF worker.
const root = "/pdf-scanner/";
const files = new Set([
  root,
  "/css/mirul.min.css",
  "/js/mirul.js",
  "/favicon.svg",
  ...readdirSync("public/pdf-scanner")
    .sort()
    .map((f) => root + f),
]);
const chunks = readdirSync("docs/_astro").sort();
const hash = createHash("sha256");
for (const url of files) {
  const data = readFileSync(
    "docs" + (url === root ? root + "index.html" : url),
  );
  hash.update(url).update(data);
  if (url === root || url.endsWith(".js")) {
    const source = data.toString();
    for (const chunk of chunks)
      if (source.includes(chunk)) files.add("/_astro/" + chunk);
  }
}
const worker = readFileSync("scripts/scanner-worker.js", "utf8");
const version = hash.update(worker).digest("hex").slice(0, 16);
writeFileSync(
  "docs" + root + "sw.js",
  worker
    .replace('"VERSION"', JSON.stringify(version))
    .replace('["ASSETS"]', JSON.stringify([...files])),
);
