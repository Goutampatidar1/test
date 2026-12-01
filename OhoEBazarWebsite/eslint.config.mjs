// Oxlint owns the application rules. ESLint checks the new development tooling.
export default [
  {
    files: [
      "scripts/qa/*.mjs",
      "tests/browser/*.mjs",
      "*.config.mjs",
      "lighthouserc.cjs",
    ],
    rules: {
      "no-dupe-keys": "error",
      "no-unreachable": "error",
      "no-unsafe-finally": "error",
      "valid-typeof": "error",
    },
  },
];
