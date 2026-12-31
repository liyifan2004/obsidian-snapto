import { defineConfig, globalIgnores } from "eslint/config";
import obsidianmd from "eslint-plugin-obsidianmd";

export default defineConfig([
  // Build output and Node build scripts are not plugin code.
  globalIgnores([
    "node_modules",
    ".workbuddy",
    "main.js",
    "scripts",
    "esbuild.config.mjs",
    "vitest.config.mts",
    "test/mocks",
  ]),
  ...obsidianmd.configs.recommended,
  // The plugin is not published yet, so its id can still be corrected.
  {
    files: ["manifest.json"],
    rules: {
      "obsidianmd/validate-manifest": ["warn", { checkId: true }],
    },
  },
  {
    languageOptions: {
      parserOptions: {
        projectService: {
          allowDefaultProject: ["eslint.config.*"],
        },
      },
    },
  },
]);
