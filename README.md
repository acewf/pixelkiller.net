# pixelkiller.net

Website for Pixelkiller Ltd, the venture studio of Pedro Martins: one page that
tells the story from pixels to production, presents the ventures (Undrd Control
first), and shows the craft through two real-time WebGL2 scenes.

## Stack

- Next.js 16 (App Router, Turbopack), React 19, TypeScript 5
- Tailwind CSS 4, configured in CSS (`src/app/globals.css` and `src/app/styles/`), no `tailwind.config`
- Raw WebGL2: no 3D library; shaders and renderers live in `src/webgl`
- Fonts via `next/font/google`: Archivo (variable, `wdth` axis) and JetBrains Mono
- ESLint 9 flat config (`eslint.config.mjs`) with `eslint-config-next`

Node 26 LTS (Lithium), 26.15.0 or newer within 26.x: `.nvmrc` pins it, and `package.json` `engines` (`^26.15.0`) requires it. The production deploy on Vercel reads `engines` too, which overrides the project's Node setting and keeps builds on the 26.x line until `engines` changes.

## Scripts

```bash
npm install
npm run dev     # dev server on http://localhost:3000
npm run build   # production build; every route is prerendered
npm start       # serve the production build
npm run lint    # eslint .
npm test        # vitest (unit)
npm run e2e     # playwright: builds, serves on :3210, runs e2e/tiers.spec.ts
npx tsc --noEmit
```

`npm run e2e` needs Google Chrome 157 or newer for the html-in-canvas projects
and, once, `npx playwright install firefox webkit` for the other two.

The browser probe asks for WebGL2 with `failIfMajorPerformanceCaveat`, so a
machine with no GPU (software GL: most CI runners, some VMs) is detected as the
`css` tier: the cube scene never mounts there and the css hero shows instead.
Run the e2e on a machine with a GPU; the tier assertions assume real WebGL2.

## Git hooks

Lint is a gate, not a suggestion: the hooks in `.githooks/` (version-controlled) run ESLint, and nothing else
re-checks it.

- **pre-commit** lints the JS and TS files the commit adds or changes (`--cache`, a second or two).
- **pre-push** lints the whole app, uncached, so a change to `eslint.config.mjs` is judged against every file. It
  reads the working tree, so it refuses a push of a commit other than the one checked out, or with uncommitted
  changes to tracked files.

`npm install` arms them (the `prepare` script runs `scripts/install-hooks.sh`, which sets
`core.hooksPath = .githooks`); in a clone that never ran it, run `sh scripts/install-hooks.sh` once. Each worktree
runs its own checkout's copy. `git commit --no-verify` skips them: keep that for a broken hook, not a failing lint.

## Structure

```
src/
  app/
    layout.tsx        fonts, metadata, <html lang="en-GB" data-theme>
    page.tsx          the one page: Nav, sections, Footer
    not-found.tsx     404 page (same Nav and Footer)
    globals.css       imports Tailwind, then styles/ in order
    styles/           one file per area: tokens (themes, motion, breakpoints), base, chrome, scene, eras,
                      sections, era-accents, craft, print
    icon.svg, favicon.ico   favicon (the voxel-cube mark; .ico holds 16/32/48 px)
    apple-icon.tsx, opengraph-image.tsx   raster icon and social card (next/og)
    robots.ts, sitemap.ts
  content/site.ts     all copy, typed as SiteContent
  content/seo.ts      Open Graph fields shared by every page
  theme/themes.ts     theme registry: label + hero renderer per theme
  components/
    Nav.tsx, Footer.tsx, SectionLabel.tsx, icons.tsx
    Analytics.tsx     Umami tracker and data-event click reporting (client)
    sections/         Hero, Thesis, Ventures, Method, Ai, Story, Contact (server components)
    ventures/         FleetBoard, PartsCounter (client: the illustrative counter)
    ai/AgentLog.tsx
    scene/            HeroScene, LatticeFigure (client), mountScene
  webgl/
    core/             stage (one fixed context attribute set, DPR ≤ 1.5 resize, a rAF
                      loop that only runs while visible and animating, context-loss
                      handling, reduced-motion still), non-blocking program link,
                      palette, types
    scene/            pure, seeded shape generators (pixels, voxel cube, shaft, network)
    glsl/             shared GLSL chunks (simplex noise, soft point)
    renderers/        particles (hero), lattice (AI section), registry
```

Only the canvases and the illustrative parts counter are client components;
everything else renders on the server. The scenes start when the browser is
idle after hydration. Each scene reports its state as `data-webgl` on its
container (the hero `<section>`, the AI `<figure>`), not on the canvas:

- `"on"`: drawing.
- `"lost"`: the GPU context dropped. Layout stays as it is (the hero readout is
  hidden, the AI figure keeps its box), and the scene remounts when the context
  is restored.
- `"off"`: no WebGL2, a failed mount, or no restore within `RESTORE_TIMEOUT_MS`
  (src/components/scene/mountScene.ts). The AI figure collapses; the hero keeps
  its layout.

Section links use `/#id`, so the nav works from any route, including the 404
page. `/projects`, the old portfolio route, redirects permanently to `/#story`.

## Theming

Components use token utilities only (`bg-ground`, `text-muted`,
`border-hairline`, `bg-accent`…) and rules in `src/app/styles/`. Inline `style` may set
only custom properties computed from data, and never a palette colour; ESLint
enforces both (see "Styling: utilities first, then CSS" in `AGENTS.md`). Each utility resolves to
a `--pk-*` custom property, so a theme is a block of variables plus a registry
entry.

To add a theme:

1. In `src/app/styles/tokens.css`, add a block that sets every `--pk-*` variable that
   `[data-theme="signal"]` sets:

   ```css
   [data-theme="blueprint"] {
     color-scheme: light;
     --pk-ground: #efeee9;
     --pk-ink: #15171c;
     --pk-accent: #e8590c;
     /* …every other --pk-* token */
   }
   ```

   The WebGL renderers read `--pk-ground`, `--pk-ink`, `--pk-muted` and
   `--pk-accent` at mount; any CSS colour works (a token that fails to parse
   logs a warning and falls back).
2. In `src/theme/themes.ts`, register it with a label, a hero renderer, its
   colour scheme and a `swatch` of those four colours as literals (used where
   CSS cannot reach: theme-color, the social card, the apple icon).
3. Set `data-theme` on `<html>` (the layout uses `defaultTheme`). The scenes
   remount and recolour whenever the attribute changes.

To add a hero renderer (for example a line-art or dither look):

1. Implement `SceneRenderer` from `src/webgl/core/types.ts`: an async
   `mount(canvas, options)` and `dispose()`, plus whichever of `setPointer`,
   `setScroll` and `setSafeZone` it uses. Build it on `createStage(canvas)` (it
   takes no options) so it gets the shared context, resizing, the idle loop,
   the pause on context loss and the reduced-motion still for free; link with
   `linkProgram`; and draw the same scene from `buildMorphScene` /
   `src/webgl/scene/shapes.ts`. `mountScene` owns restore and remounting.
2. Add its id to `HeroRendererId` in `themes.ts`, register its factory in
   `src/webgl/renderers/index.ts`, and point a theme at it.

`dispose()` must free everything it created but must not lose the WebGL
context: React StrictMode mounts, disposes and mounts again on the same canvas.

## Content

Copy lives in `src/content/site.ts` and nowhere else. A translation (for
example `/pt`) is a second object of the same `SiteContent` type. Adding one
means a locale route segment and handing each section the content for that
locale instead of importing `site` directly; the markup stays the same.

## Analytics

Self-hosted Umami at https://umami.undrd.app (website "pixelkiller"), loaded by
`src/components/Analytics.tsx`. It is cookieless, so there is no consent
banner. `data-domains` is the hostname of `site.url`, so only the production
domain is counted: localhost and Vercel preview deployments send nothing.

Page views are automatic. Clicks are tracked per link: give a `Link` in
`src/content/site.ts` an `event` name and the component renders it as
`data-event`, which Analytics reports with `umami.track()`. It deliberately
avoids Umami's `data-umami-event`, which holds same-tab links (in-page jumps,
mailto) until its request finishes. Current events: `cta-see-ventures`,
`cta-get-in-touch`, `cta-pitch-problem`, `contact-email`, `outbound-undrd`,
`outbound-linkedin`, `outbound-github`.

## Deploying

Self-hosted: one `next start` process behind nginx.

```
internet -> nginx (TLS, compression, cache headers) -> next start :3000
```

Every page is prerendered at build time in three tier variants. `src/proxy.ts`
picks the variant on each request (from the `pk-tier` cookie, `Sec-CH-UA`,
`User-Agent` and `Save-Data`) and rewrites to it, so the public URL is the
same for everyone and the HTML must never be cached by that URL.

1. **Build** on the server (Node 26.15.0 or newer, the version in `.nvmrc`), with the git SHA as the
   deployment id so an open page notices a new deploy and reloads instead of
   mixing old and new assets:

   ```bash
   npm ci
   DEPLOYMENT_ID=$(git rev-parse --short HEAD) npm run build
   ```

2. **Run** `next start` on a persistent disk (`.next/` must survive restarts),
   with the same `DEPLOYMENT_ID` in its environment. One instance is enough.

   systemd (`/etc/systemd/system/pixelkiller.service`):

   ```ini
   [Service]
   WorkingDirectory=/srv/pixelkiller.net
   Environment=NODE_ENV=production
   Environment=DEPLOYMENT_ID=<git sha>
   ExecStart=/usr/bin/npm run start -- -p 3000
   Restart=always
   User=pixelkiller
   ```

   or Docker: a `node:26` image (26.15.0 or newer) that copies the repo, runs the build above and
   starts with `npm run start -- -p 3000`, publishing the port to the host's
   `127.0.0.1` only (`-p 127.0.0.1:3000:3000`).

   Do not start Next with `-H 127.0.0.1` (or `::1`). Next normalises a loopback
   IP to `localhost`, so the proxy's rewrite to the tier build looks like another
   origin and fails (and behind nginx's `X-Forwarded-Proto: https` it ends in a
   500). `next start` reads only `-H` for this, not `HOSTNAME`. To keep port 3000
   off the network, pick one:

   - (a) `-H localhost`. Check what it bound with `ss -ltnp | grep 3000` (it may
     be `127.0.0.1` or `[::1]`) and point nginx's `upstream` at that address.
   - (b) Keep the default bind and lock the service down in systemd:
     `IPAddressDeny=any` and `IPAddressAllow=localhost` in its `[Service]`
     section (the firewall works too). In Docker, publish
     `127.0.0.1:3000:3000`.

3. **nginx** (it also does the compression: `next.config.ts` sets `compress: false`): copy `deploy/nginx.conf.example`, fill in the certificate paths,
   and reload. It sets `Cache-Control: private, no-cache` and
   `Vary: Cookie, Sec-CH-UA, User-Agent, Save-Data` on HTML and RSC responses
   (Next marks prerendered pages shared-cacheable and overwrites a `Vary` set
   in the proxy, so nginx owns both). `/_next/static/` is left to Next, which
   already sends `public, max-age=31536000, immutable`. It forwards the tier headers and leaves the `rsc`
   header and the `_rsc` query parameter alone.

Nothing needs purging: HTML is never cached by a shared cache, and the hashed
`/_next/static/` files change name when their content changes. To redeploy,
build, then restart the service.

If a CDN is ever put in front of nginx, it may cache only `/_next/static/*`; it
must bypass HTML and RSC, forward `Cookie`, `Sec-CH-UA`, `User-Agent` and
`Save-Data`, and keep `rsc` and `_rsc`.
