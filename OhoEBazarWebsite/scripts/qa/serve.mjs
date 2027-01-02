import { build, preview } from "vite";

// The preview uses a separate output directory and only synthetic, read-only API responses.
const port = 5197;
process.env.VITE_API_URL = `http://127.0.0.1:${port}/api`;
const category = { _id: "qa-audio", name: "Audio" };
const product = {
  _id: "qa-headphones",
  name: "QA headphones",
  category,
  vendor: { _id: "qa-vendor", name: "QA shop" },
  price: 999,
  stock: 4,
  inStock: true,
  moq: 1,
  thumbnail: "/media/qa-product.png",
  gallery: ["/media/qa-product.png"],
};
const pixel = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aXkAAAAASUVORK5CYII=",
  "base64",
);
const fixtures = new Map([
  ["/api/public/categories", [category]],
  ["/api/public/products", [product]],
  ["/api/public/product-detail/" + product._id, [product]],
  // Home-page story sections: present but empty, as on a fresh store.
  ["/api/public/app-config", [{ payment_methods: [{ type: "cod", isActive: true }] }]],
  ["/api/public/vendors", []],
  ["/api/public/nearby-vendors", []],
  ["/api/public/banners", []],
  ["/api/public/referrals/config", [{ enabled: false }]],
  ["/api/public/hot-deals", []],
  ["/api/public/product-reviews/" + product._id, []],
  ["/api/website/all-india-products", []],
]);
const dist = ".qa/dist";
await build({ build: { outDir: dist, emptyOutDir: true } });
const server = await preview({
  build: { outDir: dist },
  preview: { host: "127.0.0.1", port, strictPort: true, proxy: {} },
  plugins: [
    {
      name: "qa-catalog",
      configurePreviewServer(server) {
        server.middlewares.use((req, res, next) => {
          const { pathname } = new URL(req.url, "http://127.0.0.1");
          if (pathname.startsWith("/api/")) {
            const data = fixtures.get(pathname);
            res.writeHead(req.method === "GET" && data ? 200 : 404, {
              "Content-Type": "application/json",
            });
            res.end(
              JSON.stringify({ data: data ?? [], pagination: { pages: 1 } }),
            );
          } else if (
            /^\/(media\/|oho-logo\.|favicon|apple-touch-icon)/.test(pathname)
          ) {
            res.writeHead(200, { "Content-Type": "image/png" });
            res.end(pixel);
          } else next();
        });
      },
    },
  ],
});
server.printUrls();
