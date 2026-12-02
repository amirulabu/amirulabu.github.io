import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";

const dir = path.join(process.cwd(), "public/sa/catalogs");
const YEAR = /-(\d{4})$/;

const scopeLabel = (scope) => {
  const words = scope.replace(/-/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

const entries = [];
for (const file of (await readdir(dir)).sort()) {
  if (!file.endsWith(".json") || file === "index.json") continue;
  const store = JSON.parse(await readFile(path.join(dir, file), "utf8"));
  const cars = Array.isArray(store.cars) ? store.cars : [];
  const variants = cars.reduce(
    (total, car) => total + (car.variants?.length ?? 0),
    0,
  );
  const brands = [...new Set(cars.map((car) => car.brand).filter(Boolean))];
  const stem = file.replace(/\.json$/, "");
  const yearMatch = stem.match(YEAR);
  const year = yearMatch ? yearMatch[1] : "";
  const scope = yearMatch ? stem.slice(0, yearMatch.index) : stem;

  let label;
  if (brands.length === 1 && cars.length === 1) {
    label = `${brands[0]} ${cars[0].name}`;
  } else if (brands.length === 1) {
    label = brands[0];
  } else {
    label = scopeLabel(scope);
  }

  entries.push({
    file,
    label: year ? `${label} (${year})` : label,
    cars: cars.length,
    variants,
  });
}

entries.sort((a, b) => b.cars - a.cars || a.label.localeCompare(b.label));

await writeFile(
  path.join(dir, "index.json"),
  JSON.stringify({ catalogs: entries }, null, 2) + "\n",
);
console.log(`catalogs index: ${entries.length} entries`);
