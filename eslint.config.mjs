import js from "@eslint/js";
import astro from "eslint-plugin-astro";

export default [
  js.configs.recommended,
  ...astro.configs.recommended,
  {
    // Service worker: runs in the worker scope, not the window.
    files: ["public/**/*.js", "scripts/scanner-worker.js"],
    languageOptions: {
      globals: {
        caches: "readonly",
        fetch: "readonly",
        Response: "readonly",
        Request: "readonly",
        self: "readonly",
        URL: "readonly",
      },
    },
  },
  {
    // Build scripts run under Node.
    files: ["scripts/**/*.mjs"],
    languageOptions: {
      globals: {
        console: "readonly",
        process: "readonly",
      },
    },
  },
  {
    ignores: [
      "dist/**",
      "docs/**",
      ".astro/**",
      "node_modules/**",
      "public/css/**",
      "public/js/mirul.js",
    ],
  },
];
