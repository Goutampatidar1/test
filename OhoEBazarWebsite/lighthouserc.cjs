module.exports = {
  ci: {
    collect: {
      startServerCommand: "node scripts/qa/serve.mjs",
      startServerReadyPattern: "127.0.0.1:5197",
      url: ["http://127.0.0.1:5197/", "http://127.0.0.1:5197/shop?product=qa-headphones"],
      numberOfRuns: 1,
      settings: {
        blockedUrlPatterns: [
          "*://fonts.googleapis.com/*",
          "*://fonts.gstatic.com/*",
        ],
      },
    },
    upload: { target: "filesystem", outputDir: ".qa/lighthouse" },
  },
};
