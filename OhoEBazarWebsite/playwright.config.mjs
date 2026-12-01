import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/browser",
  outputDir: ".qa/playwright",
  snapshotPathTemplate: "{testDir}/../__screenshots__/{projectName}/{arg}{ext}",
  webServer: {
    command: "node scripts/qa/serve.mjs",
    url: "http://127.0.0.1:5197/api/public/products",
    timeout: 120_000,
  },
  use: {
    baseURL: "http://127.0.0.1:5197",
    screenshot: "only-on-failure",
    reducedMotion: "reduce",
  },
  projects: [
    // Existing storefront flows (shop.spec): desktop + mobile in Chrome.
    {
      name: "desktop",
      testMatch: /shop\.spec/,
      use: { channel: "chrome", viewport: { width: 1440, height: 900 } },
    },
    {
      name: "mobile",
      testMatch: /shop\.spec/,
      use: {
        channel: "chrome",
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
    // Redesign matrix (redesign.spec): 7 viewports set inside the spec, once per engine.
    { name: "chromium", testMatch: /redesign\.spec/, use: { channel: "chrome" } },
    // WebKit does not launch on this Windows machine; run it on macOS/Linux CI with PW_WEBKIT=1.
    ...(process.env.PW_WEBKIT
      ? [{ name: "webkit", testMatch: /redesign\.spec/, use: { ...devices["Desktop Safari"] } }]
      : []),
    { name: "firefox", testMatch: /redesign\.spec/, use: { ...devices["Desktop Firefox"] } },
  ],
});
