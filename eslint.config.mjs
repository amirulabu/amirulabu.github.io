import js from "@eslint/js";
import astro from "eslint-plugin-astro";

export default [
  js.configs.recommended,
  ...astro.configs.recommended,
  {
    // Service worker: runs in the worker scope, not the window.
    files: ["public/**/*.js"],
    languageOptions: {
      globals: {
        caches: "readonly",
        fetch: "readonly",
        Response: "readonly",
        self: "readonly",
        URL: "readonly",
      },
    },
  },
  {
    ignores: ["dist/**", "docs/**", ".astro/**", "node_modules/**"],
  },
];
