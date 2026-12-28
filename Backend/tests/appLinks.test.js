const { test } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const appLinks = require("../utils/appLinks");

test("app links bypass the SPA and handle missing association explicitly", async (context) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "oho-applinks-"));
  const assetLinksPath = path.join(directory, "assetlinks.json");
  const middleware = appLinks({ assetLinksPath });
  const server = http.createServer((req, res) => middleware(req, res, () => res.end("SPA")));
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  context.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await fs.rm(directory, { recursive: true });
  });
  const base = "http://127.0.0.1:" + server.address().port;
  const missing = await fetch(base + "/.well-known/assetlinks.json");
  assert.equal(missing.status, 503);
  assert.match(await missing.text(), /configuration is pending/);
  const statements = [{ relation: ["delegate_permission/common.handle_all_urls"], target: {
    namespace: "android_app", package_name: "com.example.testfixture",
    sha256_cert_fingerprints: [Array(32).fill("AA").join(":")],
  } }];
  await fs.writeFile(assetLinksPath, JSON.stringify(statements));
  const association = await fetch(base + "/.well-known/assetlinks.json");
  assert.equal(association.status, 200);
  assert.match(association.headers.get("content-type"), /^application\/json/);
  assert.deepEqual(await association.json(), statements);
  const product = await fetch(base + "/app/6a4e50f1529a137a76680f49");
  assert.equal(product.status, 200);
  assert.match(await product.text(), /Opening Oho eBazar/);
  assert.equal((await fetch(base + "/app/invalid")).status, 404);
  const head = await fetch(base + "/app/6a4e50f1529a137a76680f49", { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");
  assert.equal((await fetch(base + "/app/6a4e50f1529a137a76680f49", { method: "POST" })).status, 405);
  assert.equal(await (await fetch(base + "/shop")).text(), "SPA");
});
