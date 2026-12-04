import fs from "node:fs/promises";
import path from "node:path";

const argumentsList = process.argv.slice(2);
const option = (name) => {
  const index = argumentsList.indexOf(name);
  return index < 0 ? undefined : argumentsList[index + 1];
};
const api = new URL(option("--api") || "http://127.0.0.1:5001/api");
const output = option("--out");
if (
  !output ||
  !["localhost", "127.0.0.1", "[::1]"].includes(api.hostname) ||
  !["http:", "https:"].includes(api.protocol) ||
  api.username ||
  api.password ||
  api.search ||
  api.hash
) {
  throw new Error(
    "Use --api with a loopback public API origin/path and --out with a local JSON path.",
  );
}
const allowedFields = [
  "_id",
  "name",
  "shortDescription",
  "description",
  "thumbnail",
  "price",
  "finalPrice",
  "inStock",
  "stock",
  "rating",
  "ratingCount",
  "isDemo",
];
async function catalogue(endpoint) {
  const rows = [];
  const identities = new Set();
  for (let page = 1; ; page++) {
    const response = await fetch(
      api.href.replace(/\/$/, "") + endpoint + "?limit=100&page=" + page,
      { redirect: "error", signal: AbortSignal.timeout(15000) },
    );
    if (!response.ok)
      throw new Error(`Public catalogue returned HTTP ${response.status}`);
    const body = await response.json();
    if (!Array.isArray(body.data))
      throw new Error("Public catalogue response needs a data array");
    for (const row of body.data) {
      if (
        !/^[a-f\d]{24}$/i.test(row._id) ||
        typeof row.name !== "string" ||
        !row.name.trim()
      )
        throw new Error(
          "Public catalogue contains an invalid product identity",
        );
      if (identities.has(row._id))
        throw new Error(
          "Public catalogue pagination repeated a product identity",
        );
      identities.add(row._id);
      rows.push(
        Object.fromEntries(
          allowedFields
            .filter((key) => row[key] !== undefined)
            .map((key) => [key, row[key]]),
        ),
      );
    }
    if (rows.length > 49997)
      throw new Error("Catalogue requires a sitemap index");
    if (!body.data.length || page >= (body.pagination?.pages || 1)) return rows;
  }
}
const snapshot = {
  generatedAt: new Date().toISOString(),
  products: await catalogue("/public/products"),
  allIndiaProducts: await catalogue("/website/all-india-products"),
};
await fs.mkdir(path.dirname(path.resolve(output)), { recursive: true });
await fs.writeFile(output, JSON.stringify(snapshot, null, 2) + "\n");
console.log(
  JSON.stringify({
    products: snapshot.products.length,
    allIndiaProducts: snapshot.allIndiaProducts.length,
    generatedAt: snapshot.generatedAt,
  }),
);
