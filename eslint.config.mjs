import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat({ baseDirectory: import.meta.dirname });

const eslintConfig = [
  // jsx-a11y is installed by eslint-config-next; its recommended rules report
  // missing labels, wrong roles and unnamed controls in new code (#899).
  ...compat.extends("next/core-web-vitals", "next/typescript", "plugin:jsx-a11y/recommended"),
  {
    rules: {
      // Scrollable tables, JSON viewers and long lists are wrapped in a named
      // role="region" with tabIndex={0} so keyboard users can scroll them
      // (WCAG 2.1.1; axe "scrollable-region-focusable"). Allow that pattern;
      // tabIndex on any other non-interactive element is still an error.
      "jsx-a11y/no-noninteractive-tabindex": ["error", { tags: [], roles: ["tabpanel", "region"], allowExpressionValues: true }],
      // Tailwind's reset removes list styling, and Safari's VoiceOver then stops
      // announcing <ul>/<ol> as lists. An explicit role="list" restores that, so
      // it is allowed on lists only; other redundant roles are still errors.
      "jsx-a11y/no-redundant-roles": ["error", { ul: ["list"], ol: ["list"] }],
    },
  },
  { ignores: [".next/**", "node_modules/**", "next-env.d.ts"] },
];

export default eslintConfig;
