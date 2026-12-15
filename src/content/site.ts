import { career, type Career, type ChapterId } from "./career";
import type { BudgetId } from "./budgets";
import type { CraftFactKey } from "./facts";
import { assertContent } from "./validate";

/**
 * All copy for the site, in one typed object. A translated site (e.g. /pt)
 * provides another `SiteContent`; components never hold copy of their own.
 */

export interface Link {
  label: string;
  href: string;
  /** Umami event recorded when the link is clicked (see components/Analytics.tsx). */
  event?: string;
}

export interface SectionMeta {
  id: string;
  index: string;
  label: string;
  aside: string;
}

export interface CraftItem {
  id: "cube" | "intro" | "kill" | "real-pixels" | "gates";
  title: string;
  /** Short and shown large. May hold {tokens}. */
  figure: string;
  /** May hold {tokens}. */
  body: string;
  /** The row's live figure: its button and the status line under it. Every string may hold {tokens}. */
  demo: CraftDemo;
  link?: Link;
}

/** A Craft figure's copy. The figure works the same in every tier; without motion it shows its end state. */
export interface CraftDemo {
  /** The button, prefixed by `craft.tryLabel`: what a press does. */
  label: string;
  /** The button once pressed, for a figure that toggles back. */
  alt?: string;
  /** The status line before the figure has run. */
  idle: string;
  /** The status line once it has run (and the still under reduced motion). */
  done: string;
  /** Words drawn inside the figure, by the name the figure looks them up with. */
  marks?: Record<string, string>;
}

export type { CraftFactKey };

/** Each era's toy: a button label (and its other label, where it toggles) and the lines its status shows. */
export interface ToyCopy {
  undrd: { label: string; alt: string; idle: string; held: string };
  ledger: { label: string; busy: string; idle: string; confirming: string; confirmed: string; chip: string };
  "square-enix": { label: string; alt: string; idle: string; raised: string; reset: string };
  gamesys: { label: string; idle: string; spinning: string; won: string };
  "nutri-ventures": { label: string; idle: string; jumped: string };
  mobbit: { label: string; idle: string; taken: string; ticket: string };
  "leo-burnett": { label: string; idle: string; car: string; trainer: string };
  pkage: { label: string; alt: string; idle: string; playing: string; paused: string; track: string };
  novabase: { label: string; alt: string; progress: string; complete: string; restarted: string; certificate: string };
}

export type { ChapterId };

export interface SiteContent {
  url: string;
  name: string;
  title: string;
  /** The meta description: 155 characters or fewer. */
  description: string;
  email: string;
  /** Who the site is about, for the page's structured data. */
  person: { name: string; jobTitle: string };
  /** Company line used where the footer's © is out of place (e.g. the social card). */
  legal: string;
  skipLink: string;
  /** Appended, visually hidden, to links that open a new tab. */
  newTab: string;
  /** Section links use "/#id" so they work from any route, the 404 page included. */
  nav: {
    label: string;
    homeLabel: string;
    homeHref: string;
    /** Narrow screens fold the links into a disclosure with this label. */
    menu: string;
    menuLabel: string;
    links: Link[];
  };
  hero: {
    eyebrow: string;
    /** One line under the headline on the social card: who and what. */
    byline: string;
    titleLines: string[];
    lead: string;
    primary: Link;
    secondary: Link;
    /** The DOM plan view under the cube: keyboard and screen-reader navigation to each cell. */
    plan: { label: string; /** A filled square's link name; {title}, {year} and {label} (the era-scoped number, 06.1). */ cellLabel: string };
  };
  career: Career;
  work: SectionMeta & {
    title: string;
    /** "{n}" is replaced by the number of projects. */
    intro: string;
    labels: { why: string; how: string; stack: string; outcome: string };
    /**
     * The project panel at /work/<slug>: the Back link, the band that leads to the next project, the label over its
     * plan cell, and the headline figure of a project whose outcome has one (its digits are the outcome's own:
     * panel.test.ts checks).
     */
    panel: { back: string; next: string; /** The band's label on the last project, which leads back to the first. */ start: string; cell: string; /** Before the era layer's years, under the cell label. */ layer: string; figures: Partial<Record<string, string>> };
    /** The nine eras that Work is told in. */
    eras: {
      /** The era list under the Work heading (a nav). */
      listLabel: string;
      /** The 3×3 rail fixed at the right edge (a second nav). */
      railLabel: string;
      /** `Era 04 / 09` on each era's meta line. */
      meta: string;
      /** The line that names the short roles folded into an era. */
      also: string;
      toys: ToyCopy;
      /** Decorative text (aria-hidden): Leo Burnett's ad-speak strip, and a tag on each row where an era has one. */
      decor: { adSpeak: string; rowTag: Partial<Record<ChapterId, string>> };
      /**
       * Decorative tags the era stage stands on the floor (aria-hidden): Undrd's live G-code beside the spindle, the
       * Ledger device's chain, the Gamesys pay line, the Nutri-Ventures plot, the Mobbit desk, the Leo Burnett table and
       * its stickers, and Square Enix's level in the header. `<b>` marks the bright part.
       */
      stage: {
        gcode: { run: string; hold: string; pass: string };
        ledger: { chain: string; hold: string; confirmed: string };
        gamesys: { reels: string; spinning: string; paid: string };
        nutri: { plot: string };
        /** Square Enix's experience bar in the header: the flash as a row enters and the level goes up. */
        quest: { up: string };
        mobbit: { board: string };
        leo: { table: string; stickers: [string, string] };
        pkage: { deck: string; playing: string };
        novabase: { course: string };
      };
    };
  };
  roles: SectionMeta & {
    title: string;
    intro: string;
    /** The intro on paper, where the eras it points to are not printed. */
    introPrint: string;
    /** Label for a role with `end: null`. */
    present: string;
    /** Link from a role to its era; "{n}" is the era's number. */
    eraLink: string;
    /** The same for a short role folded into an era. */
    foldedLink: string;
    /** Each row link's accessible name ("{org}", "{title}", "{range}", "{n}"); the visible label sits inside it. */
    linkName: string;
    foldedLinkName: string;
    /** The vertical timeline beside the list (a nav of links to the eras). */
    timelineLabel: string;
    /** The timeline's duration units, short: "7 y 2 m". */
    yearUnit: string;
    monthUnit: string;
  };
  practices: SectionMeta & {
    title: string;
    intro: string;
    notWhenLabel: string;
    /** `glyph`: the lit cells (0..8, row by row) of the card's 3 x 3 mark. Decorative. */
    items: { id: string; title: string; body: string; notWhen: string; glyph: number[] }[];
    /**
     * The last card's table of this site's real budgets. The figures come from src/content/budgets.ts; a row's label
     * may quote `{director}` and `{tris}`.
     */
    budgets: {
      label: string;
      sourceLabel: string;
      /** Beside the bar of a budget whose measured figure is recorded (src/content/budgets.ts `actual`). */
      actualLabel: string;
      rows: { id: BudgetId; label: string }[];
    };
  };
  craft: SectionMeta & { title: string; intro: string; tryLabel: string; items: CraftItem[] };
  /** The 12 short month names used to format dates such as "Jul 2025 – May 2026". */
  months: string[];
  contact: SectionMeta & {
    prompt: string;
    title: string;
    line: string;
    email: Link;
    /** Announced (and shown in the readout as `chrome.readout.copied`) when a click copies the address. */
    copied: string;
    /** Under the finale cube: what cracked cells and wireframes are (static, true before any kill). */
    scoreNote: string;
    /** The live line above it: `02 killed this visit.` (count, then this), or `scoreNone` at zero. Filled on the client. */
    scoreKilled: string;
    scoreNone: string;
    linksLabel: string;
    links: Link[];
  };
  footer: { line: string; backToTop: string };
  /** The chrome layer: the fixed bottom-right readout and the custom cursor's labels. Shown uppercase. */
  chrome: {
    readout: {
      /** Pointer axes: `X 0412 Y 0233`. */
      x: string;
      y: string;
      /** `27 CELLS`. */
      cells: string;
      /** `03 KILLED`. */
      killed: string;
      /** `CELL 05 LEDGER WALLET`. */
      cell: string;
      /** `LOAD 12 / 27`, while the intro fills the plan. */
      loading: string;
      /** `ERA 04 / 09 · GAMESYS`, while Work is under the viewport's centre. */
      era: string;
      /** The era's name on the bare floor, before the first era. */
      datum: string;
      /** `BUILD 072`: how far the era under the centre is built, in Work. */
      build: string;
      /** `COPIED`, when a click on the email copies the address. */
      copied: string;
    };
    cursor: { kill: string; open: string; drag: string };
    /** The sound toggle beside the readout: `SOUND OFF` / `SOUND ON`. */
    sound: { label: string; on: string; off: string; /** The button's accessible name; its state is aria-pressed. */ name: string };
  };
  notFound: { title: string; code: string; label: string; heading: string; body: string; cta: Link };
}

const email = "contact@pixelkiller.net";

export const site: SiteContent = {
  url: "https://pixelkiller.net",
  name: "Pixelkiller",
  title: "Pedro Sousa Martins · Developer and founder · Pixelkiller",
  description:
    "Pedro Sousa Martins, developer since 2004: Flash, AAA game sites at Square Enix, Ledger. Now founder of Pixelkiller Ltd. Twelve projects, one cube.",
  email,
  person: { name: "Pedro Sousa Martins", jobTitle: "Developer and founder" },
  legal: "Pixelkiller Ltd · United Kingdom",
  skipLink: "Skip to content",
  newTab: "(opens in a new tab)",
  nav: {
    label: "Primary",
    homeLabel: "Pixelkiller, home",
    homeHref: "/#top",
    menu: "Menu",
    menuLabel: "Site menu",
    links: [
      { label: "Work", href: "/#work" },
      { label: "Roles", href: "/#roles" },
      { label: "Craft", href: "/#craft" },
      { label: "Practices", href: "/#practices" },
      { label: "Contact", href: "/#contact" },
    ],
  },
  hero: {
    eyebrow: "Founder · developer for over 20 years",
    byline: "Pedro Sousa Martins · Developer and founder",
    titleLines: ["I’ve been", "killing pixels", "since 2004."],
    lead: "Pedro Sousa Martins, founder of Pixelkiller Ltd. Before that: Ledger, AAA game sites at Square Enix, casino games at Gamesys, and Flash sites and e‑learning back to 2004. Each cell of the cube is one project.",
    primary: { label: "See the work", href: "/#work", event: "cta-see-work" },
    secondary: { label: "Get in touch", href: `mailto:${email}`, event: "cta-get-in-touch" },
    plan: {
      label: "The cube as three floor plans, one per layer: each filled square is a project",
      cellLabel: "{title}, {year}, project {label}",
    },
  },
  career,
  work: {
    id: "work",
    index: "02",
    label: "Work",
    aside: "Nine eras, newest first",
    title: "Things I’ve built.",
    intro:
      "{n} projects from 2004 to now, one cell of the cube each, told in nine eras. Each era has its own colours and one thing to press. Jump to any of them from the plan below.",
    labels: { why: "Why", how: "How", stack: "Stack", outcome: "Outcome" },
    panel: {
      back: "All work",
      next: "Next",
      start: "Back to the start",
      cell: "Cell {n} / {total}",
      layer: "Layer",
      figures: {
        "ledger-wallet": "20 s → 2 s",
        "square-enix-game-sites": "High 90s",
        "square-enix-design-system": "WCAG 2.1 AA",
      },
    },
    eras: {
      listLabel: "Eras",
      railLabel: "Eras, as a plan",
      meta: "Era",
      also: "Also in these years",
      decor: { adSpeak: "New. Now. Faster. Only today.", rowTag: { "square-enix": "Quest {n} / {total}" } },
      stage: {
        gcode: { run: "G01", hold: "Feed hold", pass: "Pass {n} / {total}" },
        ledger: { chain: "0x3f…a91c · <b>{n} blocks</b>", hold: "<b>Hold</b> · {p}%", confirmed: "<b>Confirmed</b> · block {block}" },
        gamesys: { reels: "Line 1 · <b>Reels {p}%</b>", spinning: "Line 1 · <b>Spinning</b>", paid: "<b>3 × pixel</b> · credits {credits}" },
        nutri: { plot: "Plot 3 × 3 · <b>{n} awake</b>" },
        quest: { up: "Level up" },
        mobbit: { board: "Desk 3 · <b>Now serving A {n}</b>" },
        leo: { table: "Take {n} · <b>Table {deg}°</b>", stickers: ["New!", "Now!"] },
        pkage: { deck: "Deck A · <b>124 BPM</b>", playing: "Now playing · <b>Artist {n}</b>" },
        novabase: { course: "Module {n} of {total} · <b>{p}%</b>" },
      },
      toys: {
        undrd: { label: "Feed hold", alt: "Cycle start", idle: "Spindle running", held: "Feed hold: spindle stopped" },
        ledger: {
          label: "Confirm on device",
          busy: "Confirming",
          idle: "Waiting for the device",
          confirming: "Confirming on the device",
          confirmed: "Confirmed. Block {block} linked.",
          chip: "0x3f…a91c · block {block}",
        },
        "square-enix": {
          label: "Raise the relic",
          alt: "Reset the plates",
          idle: "The relic is sealed",
          raised: "Relic raised. +120 XP. Level 7.",
          reset: "Plates reset. Level 6.",
        },
        gamesys: { label: "Spin", idle: "Credits {credits}", spinning: "Spinning", won: "Three pixels on the line. Credits {credits}." },
        "nutri-ventures": { label: "Make them jump", idle: "Five of nine are awake", jumped: "They jumped. Jump {n}." },
        mobbit: { label: "Take a ticket", idle: "Now serving {ticket}", taken: "Your number is {ticket}. {ahead} ahead of you.", ticket: "A {n}" },
        "leo-burnett": { label: "Next product", idle: "Now showing: the trainer.", car: "Now showing: the car.", trainer: "Now showing: the trainer." },
        pkage: {
          label: "Play",
          alt: "Pause",
          idle: "Player stopped. 124 BPM.",
          playing: "Playing at 124 BPM. The artists turn round.",
          paused: "Paused. 124 BPM.",
          track: "Loop 01 · {time} / {total}",
        },
        novabase: {
          label: "Next lesson",
          alt: "Start again",
          progress: "Module {n} of {total} complete",
          complete: "Module {n} of {total} complete. Course complete.",
          restarted: "Course restarted. Module {n} of {total} complete",
          certificate: "Course complete",
        },
      },
    },
  },
  roles: {
    id: "roles",
    index: "03",
    label: "Roles",
    aside: "2004 → now",
    title: "Where I’ve worked.",
    intro:
      "The jobs behind the work, newest first, one line each. Every job’s detail lives in its era above; the short ones are folded into the era they overlap.",
    introPrint: "The jobs behind the work, newest first, one line each. The detail for each job is at pixelkiller.net.",
    present: "Now",
    eraLink: "Era {n}",
    foldedLink: "In era {n}",
    linkName: "{org}, {title}, {range}: go to era {n}",
    foldedLinkName: "{org}, {title}, {range}: folded in era {n}",
    timelineLabel: "Roles on a timeline",
    yearUnit: "y",
    monthUnit: "m",
  },
  practices: {
    id: "practices",
    index: "05",
    label: "Practices",
    aside: "How I build for the web",
    title: "How a page gets to you.",
    intro:
      "Most of a site’s speed is decided before the first byte leaves the server: what is built ahead of time, what waits for a request, and how much code your browser has to run. At Square Enix I kept AAA game sites consistently in the high 90s on Lighthouse, in part by choosing the right Next.js rendering for each page. These are the rules I work by.",
    notWhenLabel: "Not when",
    items: [
      {
        id: "ssg",
        title: "Build it once (SSG).",
        body: "Same for everyone, changed only by a deploy: rendered at build time and served as a file, with nothing worked out while you wait. This site is built once per kind of browser.",
        notWhen:
          "The content changes more often than I deploy, or differs per person. Then a static page is a stale page.",
        glyph: [0, 1, 2, 3, 4, 5, 6, 7, 8],
      },
      {
        id: "isr",
        title: "Refresh in the background (ISR).",
        body: "Same for everyone but changed without a deploy, like a CMS article: the page stays static and rebuilds in the background, on a timer or on change. You get the cached copy; the next visitor gets the new one.",
        notWhen:
          "The data must be right the moment it changes. I would never show a balance or a price from a cache that could be minutes old.",
        glyph: [0, 1, 2, 3, 4, 5, 6, 7],
      },
      {
        id: "ssr",
        title: "Render on request (SSR).",
        body: "Dashboards, search results, anything behind a login: pages that depend on who asks or what just happened render per request, close to the data, and stream, arriving before they are finished.",
        notWhen:
          "The only thing that differs per visitor can be decided earlier, at the edge or in the browser. SSR makes every request pay for work a cache could have done once.",
        glyph: [0, 1, 2, 3],
      },
      {
        id: "server-picks",
        title: "Let the server pick the version.",
        body: "Browsers differ, so the server reads what yours says it is and sends the build made for it, with the same words in each. Recent Chrome gets html-in-canvas, other WebGL browsers an overlay, and the rest (crawlers and data savers) get CSS transitions. A wrong guess is corrected by your browser and remembered.",
        notWhen:
          "The difference is a preference that can change while the page is open, like reduced motion. That stays in the browser.",
        glyph: [1, 4, 7],
      },
      {
        id: "ship-less",
        title: "Ship only your version’s code.",
        body: "Each version carries only its own JavaScript, and the heavy parts load once your browser confirms it can use them. The text ships none, and no version downloads another’s.",
        notWhen:
          "A split costs more round trips than it saves. A few kilobytes that every page needs belong in the main bundle.",
        glyph: [4],
      },
      {
        id: "everyone",
        title: "Everyone gets the page.",
        body: "Real HTML, even while a shader draws it, so screen readers, search, translation, the keyboard and copy and paste all work. Ask for less motion and the intro is skipped, the cube holds still, transitions become a dither or a cut. My Square Enix component libraries met WCAG 2.1 AA; I hold my own work to that bar.",
        notWhen: "There is no “not when” for this one.",
        glyph: [1, 3, 4, 5, 7],
      },
      {
        id: "budgets",
        title: "Budgets, not hopes.",
        body: "I set limits before I build. Here the build fails if a page stops being static, and the end-to-end tests fail on any layout shift when a guess is corrected, or when a transition overruns. The cube draws only while on screen; the transition canvas draws nothing between cuts.",
        notWhen: "Never skip it. But set the numbers from measurements, not from a figure someone liked.",
        glyph: [3, 4, 6, 7, 8],
      },
    ],
    budgets: {
      label: "This site’s budgets",
      sourceLabel: "Held in",
      actualLabel: "Heaviest today",
      rows: [
        { id: "kill-first", label: "The first kill, from click to control back" },
        { id: "kill-later", label: "Every kill after it" },
        { id: "draw", label: "Mean draw cost a frame before a scene drops a quality level" },
        { id: "interval", label: "Mean frame interval before an unsteady scene drops a level" },
        { id: "era-chunk", label: "Each era’s scene code, gzipped; the director {director}" },
        { id: "era-model", label: "Each era’s model, gzipped, at most {tris} triangles" },
        { id: "shift", label: "Layout shift when a wrong guess is corrected" },
        { id: "fallback", label: "Another version’s code in yours" },
      ],
    },
  },
  craft: {
    id: "craft",
    index: "04",
    label: "Craft",
    aside: "How this site is made",
    title: "This page, taken apart.",
    intro:
      "No template and no 3D library: the cube, the transitions and the way the page breaks were written for this site. Here is how each part works, with the numbers, and something to try.",
    tryLabel: "Try",
    items: [
      {
        id: "cube",
        title: "A cube of {cells} cells.",
        figure: "{projects} / {cells}",
        body: "The cube is the index. Each of the {projects} filled cells is a project, layered by period with the newest on top; the other {hollow} are hollow, left for what comes next. It is drawn in WebGL2 written for this site. Where WebGL is missing, the same cube is drawn in CSS and SVG, and every cell is a plain link underneath.",
        demo: {
          label: "Explode the cube",
          alt: "Put it together",
          idle: "Drag across to pull the layers apart.",
          done: "{projects} filled, {hollow} hollow, in three layers.",
          marks: { from: "Together", to: "Apart" },
        },
      },
      {
        id: "intro",
        title: "A loader that counts real work.",
        figure: "{introMin} – {introCap}",
        body: "Early Flash sites made the wait part of the show. This one fills the cube’s cells as real work finishes: the fonts load, the shaders compile where your browser runs them, and the first frame draws. It takes at least {introMin} so you can see it, stops waiting at {introCap}, plays once per visit, and any key or click skips it.",
        demo: {
          label: "Replay the loader",
          idle: "Fonts, shaders, first frame: a cell for each slice of work done.",
          done: "Never under {introMin}, never past {introCap}. Each replay draws new timings.",
          marks: { fonts: "Fonts", compile: "Shaders", frame: "First frame", min: "Min {introMin}", cap: "Cap {introCap}" },
        },
      },
      {
        id: "kill",
        title: "Opening a project kills its cell.",
        figure: "{killFirst} / {killLater}",
        body: "Click a project and its cell dies. With WebGL, the page breaks into voxels from the point you clicked and the project assembles out of them; without it, the page wipes away from the same point. Back plays it in reverse, the cell stays hollow for the rest of your visit, and the corner readout counts your kills. The first kill runs {killFirst} so you see it once; later ones run {killLater}. A timer, not the last frame, gives control back, so a slow device cannot stretch it.",
        demo: {
          label: "Kill the tile",
          alt: "Bring it back",
          idle: "A dummy tile. Kill it from the button, or click where it should break.",
          done: "The first kill runs {killFirst}, later ones {killLater}. Back plays it in reverse.",
          marks: { cell: "Cell 00 · Dummy", title: "A dummy project", meta: "Click to kill", next: "Next kill", kills: "Kills" },
        },
      },
      {
        id: "real-pixels",
        title: "The pieces are the real page.",
        // A literal, not a token: a one-off measurement. Source: the header comment of
        // src/webgl/core/htmlStage.ts (Chrome 158, 1440 x 900, 400 scroll frames). Re-measure or drop
        // the figure if that file is reworked.
        figure: "0.25 ms vs 1.8 ms",
        body: "In Chrome 157 and later, html-in-canvas lets the voxels carry this page’s own pixels instead of a flat colour. The page is never moved into the canvas: for one paint, a hidden copy is drawn into a texture and removed. I measured the alternative, keeping the whole page inside the canvas: scrolling cost 1.8 ms a frame instead of 0.25 ms, about seven times as much (Chrome 158, 1440 × 900, 400 frames). So the canvas holds the page only during the cut, and draws nothing in between.",
        demo: {
          label: "Scroll 400 frames",
          idle: "Drawn to scale: the cut-only canvas against the page kept inside it.",
          done: "1.8 ms against 0.25 ms a frame: about seven times the work.",
          marks: { fast: "Canvas only for the cut", slow: "Page kept in the canvas", frame: "Frame" },
        },
      },
      {
        id: "gates",
        title: "Built in the open, behind gates.",
        figure: "spec → build → review",
        body: "Every part of this site started as a written spec on a public GitHub issue, was built against it, and was checked by a separate review before it counted as done. It was written with AI agents; lint, type checks, unit tests and end-to-end tests in real browsers decide what stays. The specs and the reviews are on the issues.",
        demo: {
          label: "Run the gates",
          idle: "Nothing counts as done until all three cells are lit.",
          done: "Spec written, build checked, review passed: done.",
          marks: { spec: "Spec", build: "Build", review: "Review", lint: "Lint", types: "Types", unit: "Unit", e2e: "E2E", done: "Done" },
        },
        link: {
          label: "Read the issues",
          href: "https://github.com/acewf/pixelkiller.net/issues?q=is%3Aissue",
          event: "outbound-github-issues",
        },
      },
    ],
  },
  months: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  contact: {
    id: "contact",
    index: "06",
    label: "Contact",
    aside: "Pedro Sousa Martins",
    prompt: "Have a screen that needs to do more?",
    title: "Let’s make it move.",
    email: { label: email, href: `mailto:${email}`, event: "contact-email" },
    line: "Email is the quickest way to reach me.",
    copied: "Email address copied.",
    scoreNote: "Cracked cells are the projects you opened; wireframes are still empty.",
    scoreKilled: "killed this visit.",
    scoreNone: "Open a project and its cell cracks here.",
    linksLabel: "Elsewhere",
    links: [
      { label: "LinkedIn", href: "https://www.linkedin.com/in/acewf", event: "outbound-linkedin" },
      { label: "GitHub", href: "https://github.com/acewf", event: "outbound-github" },
    ],
  },
  chrome: {
    readout: { x: "X", y: "Y", cells: "cells", killed: "killed", cell: "Cell", loading: "Load", era: "Era", datum: "Datum", build: "Build", copied: "Copied" },
    cursor: { kill: "Kill", open: "Open", drag: "Drag" },
    sound: { label: "Sound", on: "on", off: "off", name: "Sound" },
  },
  footer: {
    line: "Pixelkiller Ltd · United Kingdom · © 2026",
    backToTop: "Back to top ↑",
  },
  notFound: {
    title: "Page not found · Pixelkiller",
    code: "404",
    label: "Page not found",
    heading: "This cell is empty.",
    body: "The link may be out of date, or the page has moved. Start again from the cube.",
    cta: { label: "Back to the home page", href: "/" },
  },
};

assertContent(site);
