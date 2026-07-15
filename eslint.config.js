import js from "@eslint/js";

const nodeGlobals = {
  process: "readonly",
  Buffer: "readonly",
  console: "readonly",
  fetch: "readonly",
  WebSocket: "readonly",
  setTimeout: "readonly",
  clearTimeout: "readonly",
  URL: "readonly",
  structuredClone: "readonly",
};

export default [
  js.configs.recommended,
  {
    files: ["**/*.js"],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: "module",
      globals: {
        ...nodeGlobals,
        // browserExport() in lib/cdp.js is serialized into the renderer.
        indexedDB: "readonly",
        location: "readonly",
        navigator: "readonly",
      },
    },
    rules: {
      "no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
    },
  },
  {
    files: ["**/*.cjs"],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: "commonjs",
      globals: { ...nodeGlobals, require: "readonly", module: "readonly", __dirname: "readonly" },
    },
  },
];
