import { career, type Career } from "./career";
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

export interface SiteContent {
  url: string;
  name: string;
  title: string;
  email: string;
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
    titleLines: string[];
    lead: string;
    primary: Link;
    secondary: Link;
    /** The DOM plan view under the cube: keyboard and screen-reader navigation to each cell. */
    plan: { label: string };
  };
  career: Career;
  work: SectionMeta & {
    title: string;
    /** "{n}" is replaced by the number of projects. */
    intro: string;
    labels: { why: string; how: string; stack: string; outcome: string };
    /** The project panel at /work/<slug>. */
    panel: { back: string };
  };
  roles: SectionMeta & {
    title: string;
    intro: string;
    /** Label for a role with `end: null`. */
    present: string;
    /** Link to a role's projects; "{n}" is the count. */
    projectsOne: string;
    projectsOther: string;
  };
  practices: SectionMeta & {
    title: string;
    intro: string;
    notWhenLabel: string;
    items: { id: string; title: string; body: string; notWhen: string }[];
  };
  craft: SectionMeta & { title: string; intro: string; items: { title: string; body: string }[] };
  /** The 12 short month names used to format dates such as "Jul 2025 – May 2026". */
  months: string[];
  contact: SectionMeta & { prompt: string; title: string; line: string; email: Link; linksLabel: string; links: Link[] };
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
    };
    cursor: { kill: string; open: string; drag: string };
  };
  notFound: { title: string; code: string; label: string; heading: string; body: string; cta: Link };
}

const email = "contact@pixelkiller.net";

export const site: SiteContent = {
  url: "https://pixelkiller.net",
  name: "Pixelkiller",
  title: "Pixelkiller · Pedro Sousa Martins, developer since 2004",
  email,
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
      { label: "Practices", href: "/#practices" },
      { label: "Craft", href: "/#craft" },
      { label: "Contact", href: "/#contact" },
    ],
  },
  hero: {
    eyebrow: "Developer and founder · since 2004",
    titleLines: ["I’ve been", "killing pixels", "since 2004."],
    lead: "Pedro Sousa Martins. Flash sites and e-learning, campaigns, kiosks, casino games, AAA game sites at Square Enix, Ledger Wallet, and now products of my own. Each cell of the cube is one of them.",
    primary: { label: "See the work", href: "/#work", event: "cta-see-work" },
    secondary: { label: "Get in touch", href: `mailto:${email}`, event: "cta-get-in-touch" },
    plan: { label: "The cube, one plan per era: each filled square is a project" },
  },
  career,
  work: {
    id: "work",
    index: "02",
    label: "Work",
    aside: "Selected, newest first",
    title: "Things I’ve built.",
    intro:
      "{n} projects from 2004 to now, one cell of the cube each. Each says what it was, why it mattered, how it was built and with what.",
    labels: { why: "Why", how: "How", stack: "Stack", outcome: "Outcome" },
    panel: { back: "All work" },
  },
  roles: {
    id: "roles",
    index: "03",
    label: "Roles",
    aside: "2004 → now",
    title: "Where I’ve worked.",
    intro: "The jobs behind the work, newest first. One line each. The projects above say what came out of them.",
    present: "Now",
    projectsOne: "{n} project ↑",
    projectsOther: "{n} projects ↑",
  },
  practices: {
    id: "practices",
    index: "04",
    label: "Practices",
    aside: "How I deliver",
    title: "How a page gets to you.",
    intro:
      "Most of a site’s speed is decided before the first byte leaves the server: what is built ahead of time, what waits for a request, and how much code your browser has to run. At Square Enix I kept AAA game sites consistently in the high 90s on Lighthouse, in part by choosing the right Next.js rendering for each page. These are the rules I work by.",
    notWhenLabel: "Not when",
    items: [
      {
        id: "ssg",
        title: "Build it once (SSG).",
        body: "If a page is the same for everyone and changes only when I deploy, I render it at build time and serve the file. Nothing is worked out while you wait. This site is built that way.",
        notWhen:
          "The content changes more often than I deploy, or differs per person. Then a static page is a stale page.",
      },
      {
        id: "isr",
        title: "Refresh in the background (ISR).",
        body: "When content is the same for everyone but changes without a deploy, such as an article published from a CMS, I keep the page static and let it rebuild itself in the background, on a timer or when the content changes. You get the cached page; the next visitor gets the new one.",
        notWhen:
          "The data must be right the moment it changes. I would never show a balance or a price from a cache that could be minutes old.",
      },
      {
        id: "ssr",
        title: "Render on request (SSR).",
        body: "Some pages depend on who is asking or on what just happened: a signed-in dashboard, search results, anything behind a login. Those render per request, close to the data, and stream so the page starts arriving before it is finished.",
        notWhen:
          "The only thing that differs per visitor can be decided earlier, at the edge or in the browser. SSR makes every request pay for work a cache could have done once.",
      },
      {
        id: "server-picks",
        title: "Let the server pick the version.",
        body: "Not every browser can do the same things. Instead of sending everything and letting the browser sort it out, the server reads what your browser says it is and sends the build made for it. The words are the same in every version.",
        notWhen:
          "The difference is a preference that can change while the page is open, like reduced motion. That stays in the browser.",
      },
      {
        id: "ship-less",
        title: "Ship only your version’s code.",
        body: "Each version carries only its own JavaScript, and the heavy parts load once the browser confirms it can use them. The text itself ships no JavaScript.",
        notWhen:
          "A split costs more round trips than it saves. A few kilobytes that every page needs belong in the main bundle.",
      },
      {
        id: "everyone",
        title: "Everyone gets the page.",
        body: "The words are real HTML, even while a shader is drawing them, so screen readers, search, translation, the keyboard, and copy and paste all work. If your system asks for less motion, transitions become a quiet fade and the cube holds still. At Square Enix the component libraries I built for game sites met WCAG 2.1 AA, and I hold my own work to the same bar.",
        notWhen: "There is no “not when” for this one.",
      },
      {
        id: "budgets",
        title: "Budgets, not hopes.",
        body: "I set limits before I build: how much JavaScript each version may ship, how soon the main content must appear, and no layout shift.",
        notWhen: "Never skip it. But set the numbers from measurements, not from a figure someone liked.",
      },
    ],
  },
  craft: {
    id: "craft",
    index: "05",
    label: "Craft",
    aside: "Habits that survived every platform",
    title: "Same hands, different screens.",
    intro:
      "I’ve changed tools many times: ActionScript, JavaScript, WebGL, React, and now AI agents. These habits came with me each time.",
    items: [
      {
        title: "Show it moving.",
        body: "A working thing beats a description of one. I build the rough version first, then we talk about it.",
      },
      {
        title: "Meet the platform where it is.",
        body: "A Flash player, a ticket dispenser, an iPad, a browser on launch day, a wallet app on desktop and phone, a Raspberry Pi next to a machine. Each has its limits. I work inside them.",
      },
      {
        title: "Own the whole thing.",
        body: "Design to deploy, and the server it runs on. Fewer hand-offs, fewer things lost between them.",
      },
      {
        title: "Mind the frame.",
        body: "Games taught me that sixty frames a second is a budget. I measure before I guess.",
      },
      {
        title: "Agents, behind gates.",
        body: "AI agents research, write, test and review alongside me. Nothing they write is trusted until it passes lint, types, the full test suite and a separate review against its spec.",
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
    linksLabel: "Elsewhere",
    links: [
      { label: "LinkedIn", href: "https://www.linkedin.com/in/acewf", event: "outbound-linkedin" },
      { label: "GitHub", href: "https://github.com/acewf", event: "outbound-github" },
    ],
  },
  chrome: {
    readout: { x: "X", y: "Y", cells: "cells", killed: "killed", cell: "Cell", loading: "Load" },
    cursor: { kill: "Kill", open: "Open", drag: "Drag" },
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
