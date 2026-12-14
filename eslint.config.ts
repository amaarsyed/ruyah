import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/build/**",
      "**/coverage/**",
      "**/node_modules/**",
      "**/.vite/**",
      "assets/**",
      "apps/web/public/audio/**",
      "apps/web/public/ort/**",
      "apps/web/public/fonts/**",
      ".harness/reports/**",
      ".harness/checkpoints/**",
      ".harness/evaluations/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: {
        ...globals.browser,
        ...globals.node,
        ...globals.serviceworker,
      },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports" },
      ],
    },
  },
  // Architectural boundary: core domain, protocol, audio, recognition, quran, and runtime
  // MUST remain completely independent of React, Three.js, and WebXR presentation layers.
  {
    files: [
      "packages/protocol/src/**/*.ts",
      "packages/quran/src/**/*.ts",
      "packages/audio/src/**/*.ts",
      "packages/recognition/src/**/*.ts",
      "packages/runtime/src/**/*.ts",
      "packages/telemetry/src/**/*.ts",
      "packages/evaluation/src/**/*.ts",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["react", "react-dom", "three", "@react-three/*"],
              message:
                "Core domain/inference packages must remain independent of rendering and XR libraries.",
            },
          ],
        },
      ],
    },
  },
);
