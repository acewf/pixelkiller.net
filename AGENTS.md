<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Styling: utilities first, then CSS (mandatory)

Styling is Tailwind utilities on the element first (`bg-ground`, `text-muted`, `border-hairline`…), and CSS in
`src/app/styles/<area>.css` (imported in order by `src/app/globals.css`) for what a utility cannot say exactly:
descendant and child selectors, `::before`/`::after`, values driven by runtime custom properties, page-state scoping
(`html[data-tier]`, `[data-era]` ancestors), keyframes and scroll timelines, and token blocks. Never inline `style`.
The site's breakpoints are variants: `tab:` 720px, `wide:` 900px, `desk:` 1040px, and `max-tab:` / `max-wide:` /
`max-desk:` below them; not `md:`/`lg:`. Remember that utilities sit in `@layer utilities` and lose to any unlayered
rule in the area files that sets the same property on the same element. ESLint enforces it at error (`eslint.config.mjs`, `STYLE_RULES`), and the git hooks in `.githooks/` run ESLint on
every commit and push (README, "Git hooks"); before reaching for a disable comment, assume the rule is right.

- **Inline `style` sets custom properties only**, and only values computed from data at render: a position, an index, a
  share, a progress (`style={{ "--y": y(year) } as CSSProperties}`). The CSS decides what the property does. A plain
  property (`background`, `width`, `color`) is a utility class or a rule in `src/app/styles/`.
- **Colours are tokens, never inline.** An era's or a theme's colour is keyed in CSS on a `data-*` attribute:
  `data-era="<id>"` (the era's own tokens), `data-swatch="<id>"` (its `--dot` and `--tint`, for marks outside its
  section), `data-ramp` + `data-ramp-era` (its dawn and dusk gradients). `src/theme/eras.ts` stays the source, and
  `src/theme/eras.test.ts` fails when a CSS block drifts from it. A new colour pair gets the same treatment: a CSS block
  and a test, as `FIGURE_COLOURS` in `craft/Figures.tsx` has.
- **State is a `data-*` attribute**, styled with attribute selectors (or `data-[x=y]:` variants), not a class string
  built at render.
- **Satori (`src/app/og/`, `src/app/apple-icon.tsx`) is a difference in spelling, not an exemption.** It has no
  stylesheet and ignores `className`: style with `tw`, interpolating theme colours as arbitrary values
  (`` tw={`bg-[${swatch.ground}]`} ``). Its engine drops `gap-*` (use margins) and arbitrary `tracking-[…]`; only what it
  drops stays in `style`, bound to a named constant. Check a change by rendering `/og` before and after.
- **A CSS refactor proves itself with `scripts/style-diff.mjs`**: build the change and its base, serve both, and diff
  every element's computed style across viewports, tiers, reduced motion, print and forced hover/focus
  (`node scripts/style-diff.mjs --base URL --head URL`, `--quick` while iterating). A move that should render the same
  must print `no differences`.
