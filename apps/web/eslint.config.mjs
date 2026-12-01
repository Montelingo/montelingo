import js from "@eslint/js";
import nextPlugin from "@next/eslint-plugin-next";
import jsxA11y from "eslint-plugin-jsx-a11y";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

// Conventions enforced here are documented in docs/frontend-architecture.md.
export default tseslint.config(
  {
    ignores: [".next/**", "dist/**", "eslint.config.mjs", "next-env.d.ts"],
  },
  {
    linterOptions: {
      reportUnusedDisableDirectives: "error",
    },
  },
  js.configs.recommended,
  {
    // The service worker: a classic script, run in the worker's own scope.
    files: ["public/sw.js"],
    languageOptions: {
      sourceType: "script",
      globals: globals.serviceworker,
    },
  },
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      reactHooks.configs.flat.recommended,
      jsxA11y.flatConfigs.recommended,
    ],
  },
  {
    files: ["**/*.{ts,tsx}"],
    plugins: { "@next/next": nextPlugin },
    rules: {
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs["core-web-vitals"].rules,
    },
  },
  {
    files: ["**/*.{ts,tsx}"],
    extends: [...tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: {
        project: "./tsconfig.json",
        tsconfigRootDir: import.meta.dirname,
      },
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    rules: {
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-non-null-assertion": "error",
      "@typescript-eslint/ban-ts-comment": [
        "error",
        {
          "ts-expect-error": "allow-with-description",
          "ts-ignore": true,
          "ts-nocheck": true,
          "ts-check": false,
          minimumDescriptionLength: 10,
        },
      ],
      "@typescript-eslint/consistent-type-assertions": [
        "error",
        { assertionStyle: "as", objectLiteralTypeAssertions: "never" },
      ],
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "inline-type-imports" },
      ],
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@/features/*/**",
                "!@/features/*/server",
                "!@/features/*/edge",
              ],
              message:
                "Import another feature through its public API (@/features/<name>, @/features/<name>/server for server-only code, or @/features/<name>/edge for pure functions and constants), not its internals.",
            },
          ],
        },
      ],
    },
  },
  {
    // The auth barrel also exports the sign-in forms and the browser API
    // client, so a feature module that reaches the browser would pull them in
    // with it. The typescript-eslint version of the rule, so a type-only
    // import, which the build erases, stays allowed.
    files: ["src/features/**/*.{ts,tsx}"],
    ignores: ["src/features/auth/**"],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@/features/auth",
              allowTypeImports: true,
              message:
                "Other features import auth from @/features/auth/edge (pure functions and constants, safe in the browser) or @/features/auth/server (server-only code), never the barrel, which also exports the forms and the browser API client.",
            },
          ],
        },
      ],
    },
  },
  {
    files: [
      "src/components/**/*.{ts,tsx}",
      "src/hooks/**/*.{ts,tsx}",
      "src/lib/**/*.{ts,tsx}",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/features", "@/features/**", "@/app", "@/app/**"],
              message:
                "Shared folders must stay domain-free and cannot import from features or routes.",
            },
          ],
        },
      ],
    },
  },
);
