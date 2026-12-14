import next from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const STYLE = "JSXAttribute[name.name='style']";

/** A static style object could have been a class: use the theme utilities or a rule in globals.css. */
const STATIC_STYLE = {
  // `:has()` must use descendant selectors: esquery does not support a leading child combinator inside `:has(> ...)`.
  selector:
    `${STYLE} > JSXExpressionContainer > ObjectExpression` +
    ":has(Property)" +
    ":not(:has(SpreadElement))" +
    ":not(:has(Property > *.value:not(Literal)))",
  message: "Avoid style={{}} for static values: use the theme utilities or globals.css. Inline style is only for runtime values.",
};

/** Inline style sets custom properties only (`"--x": value`); CSS decides what they do. */
const CUSTOM_PROPERTIES_ONLY = {
  selector: `${STYLE} ObjectExpression > Property:not([key.value=/^--/])`,
  message:
    "Inline style may set only CSS custom properties (\"--x\": value) computed from data; put the property itself in globals.css.",
};

/** Colours are tokens: an era's or a theme's colour is keyed in CSS on a data-* attribute, never written inline. */
const NO_PALETTE_INLINE = {
  selector: `${STYLE} :matches(MemberExpression[object.name=/^(ERAS|BASE|FIGURE_COLOURS|themes)$/], CallExpression[callee.name='corridorGradient'])`,
  message:
    "Palette colours are not inline: key them in globals.css on a data-* attribute (data-era, data-swatch, data-ramp-era) and test the CSS against src/theme/eras.ts.",
};

const STYLE_RULES = [STATIC_STYLE, CUSTOM_PROPERTIES_ONLY, NO_PALETTE_INLINE];

const config = [
  { ignores: [".next/**", "out/**", "node_modules/**", "next-env.d.ts", "**/.omc/**"] },

  ...next,
  ...nextTs,

  {
    files: ["**/*.ts", "**/*.tsx"],
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
    },
  },

  // Styling is utilities, then CSS in src/app/styles/, keyed on data-* attributes (AGENTS.md "Styling: utilities
  // first, then CSS"). Inline style only carries values computed from data at render (a position, an index, a share).
  {
    files: ["**/*.tsx", "**/*.jsx"],
    rules: { "no-restricted-syntax": ["error", ...STYLE_RULES] },
  },

  // Satori (next/og) has no stylesheet: it styles through its own Tailwind engine on `tw`, and keeps in `style` only
  // what that engine drops (arbitrary tracking, a font family that depends on a fetch). Everything else still applies.
  {
    files: ["src/app/og/**/*.tsx", "src/app/apple-icon.tsx", "src/app/icon.tsx"],
    rules: { "no-restricted-syntax": ["error", ...STYLE_RULES.filter((r) => r !== CUSTOM_PROPERTIES_ONLY)] },
  },
];

export default config;
