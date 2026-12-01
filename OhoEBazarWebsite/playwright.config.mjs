import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/browser",
  outputDir: ".qa/playwright",
  webServer: {
    command: "node scripts/qa/serve.mjs",
    url: "http://127.0.0.1:5197/api/public/products",
    timeout: 120_000,
  },
  use: {
    baseURL: "http://127.0.0.1:5197",
    channel: "chrome",
    screenshot: "only-on-failure",
    reducedMotion: "reduce",
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
    {
      name: "mobile",
      use: {
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
});
