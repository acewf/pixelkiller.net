import type { Link } from "./site";

export type Month = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;
/** A month is optional: some earlier roles are only known by year. A missing month sorts as January. */
export interface When {
  year: number;
  month?: Month;
}

export type Axis = 0 | 1 | 2;
/** [x, y, z] in the 3×3×3 cube. y is the era layer (0 = bottom). z = 2 faces the default camera. */
export type Cell = readonly [x: Axis, y: Axis, z: Axis];

export type EraId = "flash" | "screens" | "product";
/** A project belongs to the latest era whose fromYear ≤ its start year. */
export interface Era {
  id: EraId;
  layer: Axis;
  fromYear: number;
  range: string;
  label: string;
}

export type RoleId =
  | "pixelkiller"
  | "ledger"
  | "square-enix"
  | "gamesys"
  | "euro-m"
  | "the-hotel"
  | "mobbit"
  | "freelance"
  | "leo-burnett"
  | "havas"
  | "pkage"
  | "novabase";

/** A job: who, what title, when, and one line of remit. It holds no project detail. Roles may overlap in time. */
export interface Role {
  id: RoleId;
  org: string;
  title: string;
  kind: "employed" | "freelance" | "founder";
  start: When;
  end: When | null; // null = current
  place?: string; // omitted when unknown
  remit: string; // one line, ≤ 120 chars
}

/** A thing that was built. Every project belongs to exactly one role. */
export interface Project {
  slug: string; // kebab-case; future /work/[slug]
  role: RoleId;
  title: string;
  start: When;
  end: When | null;
  what: string; // one line
  why: string; // 1–2 sentences
  how: string[]; // 1–8 bullets: what was built and how
  stack: string[];
  outcome?: string; // verifiable fact only; leave it out rather than invent one
  link?: Link;
  cell: Cell;
}

/**
 * The nine scroll eras of Work. Called chapters in code, because `Era` is already the cube's three layers;
 * "era" is the word in copy, in CSS (`data-era`) and in the anchors (`#era-<id>`).
 */
export type ChapterId =
  | "undrd"
  | "ledger"
  | "square-enix"
  | "gamesys"
  | "nutri-ventures"
  | "mobbit"
  | "leo-burnett"
  | "pkage"
  | "novabase";

export interface Chapter {
  id: ChapterId;
  /** 1..9, newest first. */
  n: number;
  /** The era's short name: the era list, the rail, the readout, the Roles links. */
  name: string;
  /** The employer or product, shown as the era's title. */
  title: string;
  /** The part of the title drawn in the era's accent (a word of it, or all of it). */
  accent: string;
  /** The era's roles, main role first. Its projects belong to the main role. */
  roles: RoleId[];
  /** Short roles folded into this era: "Also in these years". */
  also: RoleId[];
  /** A light-ground era (reached by a dawn and left by a dusk). */
  light: boolean;
}

export interface Career {
  eras: Era[]; // layer 0..2
  roles: Role[]; // newest start first
  projects: Project[]; // newest start first; the Work list order
  chapters: Chapter[]; // newest first
}

/** The centre cell is not visible from outside, so it never holds a project. */
export const CENTRE: Cell = [1, 1, 1];
/** The cube has 3 x 3 x 3 cells. */
export const CELL_COUNT = 27;

/** Every cell with no project is hollow. Derived, never stored, so adding a project fills a hole. */
export function hollowCells(career: Career): Cell[] {
  const taken = new Set(career.projects.map((p) => p.cell.join(",")));
  const axes: Axis[] = [0, 1, 2];
  const hollow: Cell[] = [];
  for (const x of axes) for (const y of axes) for (const z of axes) if (!taken.has(`${x},${y},${z}`)) hollow.push([x, y, z]);
  return hollow;
}

export const career: Career = {
  eras: [
    { id: "product", layer: 2, fromYear: 2018, range: "2018 – now", label: "Launch sites, wallets, own products" },
    { id: "screens", layer: 1, fromYear: 2013, range: "2013 – 2018", label: "Kiosks, apps and games" },
    { id: "flash", layer: 0, fromYear: 2004, range: "2004 – 2012", label: "Flash and agencies" },
  ],
  roles: [
    {
      id: "pixelkiller",
      org: "Pixelkiller Ltd",
      title: "Founder",
      kind: "founder",
      start: { year: 2026, month: 5 },
      end: null,
      place: "Remote",
      remit: "My company. I build my own products under it: Undrd Control first, and this site.",
    },
    {
      id: "ledger",
      org: "Ledger",
      title: "Senior Software Engineer",
      kind: "employed",
      start: { year: 2025, month: 7 },
      end: { year: 2026, month: 5 },
      place: "Remote",
      remit: "Integrated blockchains and tokens into Ledger Wallet, on desktop and mobile.",
    },
    {
      id: "square-enix",
      org: "Square Enix",
      title: "Senior Web Developer",
      kind: "employed",
      start: { year: 2018, month: 2 },
      end: { year: 2025, month: 1 },
      place: "London / remote",
      remit: "Websites, component libraries and tools for AAA game titles. Mentored junior developers and led two apprentices.",
    },
    {
      id: "gamesys",
      org: "Gamesys",
      title: "Game Developer",
      kind: "employed",
      start: { year: 2015, month: 7 },
      end: { year: 2018, month: 2 },
      place: "London",
      remit: "Casino-style games for the browser.",
    },
    {
      id: "euro-m",
      org: "Euro M’",
      title: "Senior Developer",
      kind: "employed",
      start: { year: 2015, month: 3 },
      end: { year: 2015, month: 6 },
      place: "Lisbon",
      remit: "Marketing campaigns and websites, on the web and on iOS.",
    },
    {
      id: "the-hotel",
      org: "The Hotel",
      title: "Senior Developer",
      kind: "employed",
      start: { year: 2014, month: 7 },
      end: { year: 2015, month: 6 },
      place: "Lisbon",
      remit: "The game for the Nutri-Ventures TV series.",
    },
    {
      id: "mobbit",
      org: "Mobbit Systems",
      title: "Front-end Developer",
      kind: "employed",
      start: { year: 2013, month: 3 },
      end: { year: 2014, month: 6 },
      remit: "Apps for displays, phones and ticket dispensers.",
    },
    {
      id: "freelance",
      org: "Freelance",
      title: "Front-end Developer",
      kind: "freelance",
      start: { year: 2012, month: 6 },
      end: { year: 2013, month: 3 },
      remit: "Websites and digital marketing for small clients.",
    },
    {
      id: "leo-burnett",
      org: "Leo Burnett",
      title: "Front-end Developer, then Digital Production Coordinator",
      kind: "employed",
      start: { year: 2010, month: 12 },
      end: { year: 2012, month: 6 },
      remit: "Digital campaigns, then coordinating their production.",
    },
    {
      id: "havas",
      org: "Havas Worldwide (Euro RSCG)",
      title: "Front-end and Flash Developer",
      kind: "employed",
      start: { year: 2010, month: 1 },
      end: { year: 2010, month: 12 },
      remit: "Digital marketing campaigns for brands.",
    },
    {
      id: "pkage",
      org: "Pkage Design",
      title: "Front-end and Flash Developer",
      kind: "employed",
      start: { year: 2007, month: 3 },
      end: { year: 2009, month: 11 },
      remit: "Dynamic Flash websites.",
    },
    {
      id: "novabase",
      org: "Novabase",
      title: "Flash Developer",
      kind: "employed",
      start: { year: 2004, month: 11 },
      end: { year: 2006, month: 11 },
      remit: "Flash content for an e-learning platform.",
    },
  ],
  projects: [
    {
      slug: "undrd-control",
      role: "pixelkiller",
      title: "Undrd Control",
      start: { year: 2026, month: 5 },
      end: null,
      what: "A quality-control platform for CNC machining, built end to end.",
      why: "Plants often find out a tool has worn when the parts come out wrong. Undrd reads part measurements during machining, corrects tool wear on the machine, and shows quality, tool life and OEE live. It is here for its range: one person, from model to device to dashboard.",
      how: [
        "Web dashboard in Next.js, React, TypeScript and Tailwind, on FastAPI, Python and PostgreSQL.",
        "Edge agent on a Raspberry Pi that talks to the CNC controller.",
        "Statistical tool-wear forecasting, OEE and downtime analytics.",
        "Defect detection with computer vision in PyTorch.",
        "3D CAM viewer for STEP models and G-code toolpaths, in SvelteKit and Three.js.",
        "MCP server so AI agents can diagnose the fleet.",
        "Passkeys (WebAuthn), MFA, role-based access and audit logs.",
        "Built with AI coding agents behind gates: lint, types, the full test suite before every push, shared contract fixtures that hold the TypeScript and Python ports to identical results, and a reviewer agent that checks each change against its spec.",
      ],
      stack: [
        "Next.js",
        "React",
        "TypeScript",
        "Tailwind",
        "FastAPI",
        "Python",
        "PostgreSQL",
        "PyTorch",
        "SvelteKit",
        "Three.js",
        "Raspberry Pi",
        "Docker",
        "GitHub Actions",
      ],
      outcome: "Runs on a real CNC machine at a pilot plant.",
      link: { label: "undrd.app", href: "https://undrd.app", event: "outbound-undrd" },
      cell: [0, 2, 2],
    },
    {
      slug: "pixelkiller-net",
      role: "pixelkiller",
      title: "pixelkiller.net",
      start: { year: 2026 },
      end: null,
      what: "My portfolio as a 3×3×3 cube you can take apart, in hand-written WebGL2.",
      why: "A developer’s portfolio is its own first case study.",
      how: [
        "The cube and the voxel page transitions are raw WebGL2 and GLSL, with no 3D library.",
        "Real HTML underneath, with keyboard, screen-reader and reduced-motion support.",
        "The server picks a version per request, and each version ships only its own code.",
        "html-in-canvas where the browser supports it, and a WebGL overlay or CSS elsewhere.",
      ],
      stack: ["Next.js", "TypeScript", "WebGL2", "GLSL", "Tailwind"],
      link: { label: "Source on GitHub", href: "https://github.com/acewf/pixelkiller.net", event: "outbound-github" },
      cell: [0, 2, 1],
    },
    {
      slug: "ledger-wallet",
      role: "ledger",
      title: "Ledger Wallet",
      start: { year: 2025, month: 7 },
      end: { year: 2026, month: 5 },
      what: "New blockchains and tokens in Ledger Wallet, on desktop and mobile, with the flows to send, swap and stake them.",
      why: "A wallet has to get every network right: its coin, its token standards, its balances. A wrong number or a confusing step costs the user money.",
      how: [
        "Coin and token modules for listing and managing assets per account.",
        "Send and receive flows for native coins and for each network’s token standards.",
        "Multi-asset swap flows and staking flows for Ledger Wallet’s DeFi products.",
        "Services that read from indexers and RPC nodes, for accurate balances and transactions.",
        "WalletConnect, so users can connect to third-party dApps.",
        "Jest unit and integration tests on each feature.",
      ],
      stack: ["TypeScript", "React", "React Native", "Electron", "GraphQL", "WalletConnect", "Jest"],
      outcome: "NEAR account sync (balances and transactions) cut from about 20 s to about 2 s.",
      cell: [1, 2, 2],
    },
    {
      slug: "square-enix-game-sites",
      role: "square-enix",
      title: "Square Enix game sites",
      start: { year: 2018, month: 2 },
      end: { year: 2025, month: 1 },
      what: "Websites for AAA game titles, including Final Fantasy (Final Fantasy VII among them), Tomb Raider, Life is Strange, Forspoken and Outriders.",
      why: "A launch sends its traffic to one page on one day. The site has to be fast, on brand, and still standing.",
      how: [
        "Front ends in React, Next.js and SvelteKit, on Node.js and GraphQL.",
        "Rendering chosen per page with Next.js data fetching (see Practices).",
        "Core Web Vitals work across the sites.",
        "SEO, and telemetry with Rollbar, Prometheus and Grafana.",
        "Unit and E2E tests with React Testing Library and Cypress, GitLab CI/CD, and Docker, Nginx and Node.js servers.",
      ],
      stack: ["React", "Next.js", "SvelteKit", "TypeScript", "Node.js", "GraphQL", "Cypress", "Docker"],
      outcome: "Consistently high-90s Lighthouse scores across Square Enix sites.",
      cell: [2, 2, 2],
    },
    {
      slug: "square-enix-design-system",
      role: "square-enix",
      title: "Square Enix design system",
      start: { year: 2018, month: 2 },
      end: { year: 2025, month: 1 },
      what: "UI component libraries shared across game-title sites, each with its own branding.",
      why: "Every game has its own look, and every site needs the same menus, dialogs and forms. Build them once, accessibly, and each new site starts from working parts.",
      how: [
        "Design-system components with Storybook, Material UI, Radix and custom components.",
        "Themed per game brand.",
        "Built to WCAG 2.1 AA.",
      ],
      stack: ["React", "TypeScript", "Storybook", "Material UI", "Radix"],
      outcome: "Shared across several game-title sites, meeting WCAG 2.1 AA.",
      cell: [1, 2, 1],
    },
    {
      slug: "square-enix-cms-tools",
      role: "square-enix",
      title: "Square Enix CMS and tools",
      start: { year: 2018, month: 2 },
      end: { year: 2025, month: 1 },
      what: "An internal Next.js and MongoDB CMS, the APIs around it, and CLI tools that start new projects.",
      why: "Many sites, one team. The content tools and the project setup had to be shared, not rebuilt for every title.",
      how: [
        "Internal CMS on Next.js and MongoDB.",
        "APIs and type-safe helper libraries.",
        "CLI tools that bootstrap projects with consistent data structures and the team’s deployment practices.",
      ],
      stack: ["Next.js", "MongoDB", "Node.js", "GraphQL", "TypeScript"],
      cell: [2, 2, 1],
    },
    {
      slug: "gamesys-casino-games",
      role: "gamesys",
      title: "Gamesys casino games",
      start: { year: 2015, month: 7 },
      end: { year: 2018, month: 2 },
      what: "Casino-style games for the browser in WebGL, PixiJS and Canvas, and the older titles behind them.",
      why: "A game runs in a render loop with a fixed frame budget, on whatever device the player has. It is where I learned to measure before guessing.",
      how: [
        "New casino-style games in WebGL, PixiJS and Canvas.",
        "Maintained legacy titles in Lua and ActionScript.",
        "Project pipelines with Webpack and Maven.",
        "Git, Jest and TDD, and code review in an Agile/Scrum team.",
      ],
      stack: ["JavaScript", "React", "WebGL", "PixiJS", "Canvas", "Lua", "ActionScript", "Webpack", "Jest"],
      cell: [0, 1, 2],
    },
    {
      slug: "nutri-ventures",
      role: "the-hotel",
      title: "Nutri-Ventures",
      start: { year: 2014, month: 7 },
      end: { year: 2015, month: 6 },
      what: "The iPad game for the Nutri-Ventures TV series.",
      why: "It took a children’s TV series onto the iPad as something to play.",
      how: ["A game for iPad, built in Flash and ActionScript."],
      stack: ["Flash", "ActionScript"],
      cell: [1, 1, 2],
    },
    {
      slug: "mobbit-queue-screens",
      role: "mobbit",
      title: "Mobbit queue screens",
      start: { year: 2013, month: 3 },
      end: { year: 2014, month: 6 },
      what: "Interactive apps for public displays, phones and the ticket dispensers that run a service queue.",
      why: "Screens away from the desk. A queue works only if the dispenser, the display and the phone agree on whose turn it is.",
      how: ["Display apps.", "Mobile apps.", "Ticket-dispenser apps for service management.", "Kept in step over WebSockets."],
      stack: ["JavaScript", "HTML", "ActionScript", "WebSockets"],
      cell: [2, 1, 2],
    },
    {
      slug: "digital-campaigns",
      role: "leo-burnett",
      title: "Digital campaigns",
      start: { year: 2010, month: 12 },
      end: { year: 2012, month: 6 },
      what: "Digital marketing campaigns, then coordinating their production.",
      why: "Campaigns ship on the client’s date, not the developer’s.",
      how: [
        "Campaign sites and pieces in HTML, JavaScript and ActionScript.",
        "PHP, MySQL and Umbraco back ends.",
        "Moved on to coordinating digital production.",
      ],
      stack: ["ActionScript", "JavaScript", "PHP", "MySQL", "Umbraco"],
      cell: [0, 0, 2],
    },
    {
      slug: "pkage-flash-sites",
      role: "pkage",
      title: "Pkage Flash sites",
      start: { year: 2007, month: 3 },
      end: { year: 2009, month: 11 },
      what: "Flash websites driven by content from .NET web services, PHP and XML.",
      why: "Back then a site was a stage, and the preloader, the intro and the transition were the craft. The cube’s transitions come from here.",
      how: [
        "Flash front ends in ActionScript.",
        "The one I’m proudest of, for Musicbox Lisboa, a night club: a 3D pyramid of cubes, one cube per artist, each turning to show that artist’s images on its back, with a music player built in.",
        "Content from .NET web services, PHP and MySQL, and XML.",
      ],
      stack: ["Flash", "ActionScript", "PHP", "MySQL", "XML", ".NET"],
      cell: [1, 0, 2],
    },
    {
      slug: "novabase-elearning",
      role: "novabase",
      title: "Novabase e-learning",
      start: { year: 2004, month: 11 },
      end: { year: 2006, month: 11 },
      what: "Interactive content for an e-learning platform, in Flash.",
      why: "Where it started: making a screen answer the person using it.",
      how: ["Lessons built in Flash, in ActionScript 2, and 3 toward the end."],
      stack: ["Flash", "ActionScript 2", "ActionScript 3"],
      cell: [2, 0, 2],
    },
  ],
  chapters: [
    { id: "undrd", n: 1, name: "Undrd", title: "Undrd Control", accent: "Control", roles: ["pixelkiller"], also: [], light: false },
    { id: "ledger", n: 2, name: "Ledger", title: "Ledger", accent: "Ledger", roles: ["ledger"], also: [], light: false },
    { id: "square-enix", n: 3, name: "Square Enix", title: "Square Enix", accent: "Enix", roles: ["square-enix"], also: [], light: false },
    { id: "gamesys", n: 4, name: "Gamesys", title: "Gamesys", accent: "Gamesys", roles: ["gamesys"], also: [], light: false },
    { id: "nutri-ventures", n: 5, name: "Nutri-Ventures", title: "Nutri-Ventures", accent: "Nutri-Ventures", roles: ["the-hotel"], also: ["euro-m"], light: true },
    { id: "mobbit", n: 6, name: "Mobbit", title: "Mobbit", accent: "Mobbit", roles: ["mobbit"], also: ["freelance"], light: false },
    { id: "leo-burnett", n: 7, name: "Leo Burnett", title: "Leo Burnett", accent: "Burnett", roles: ["leo-burnett"], also: ["havas"], light: false },
    { id: "pkage", n: 8, name: "Pkage", title: "Pkage", accent: "Pkage", roles: ["pkage"], also: [], light: false },
    { id: "novabase", n: 9, name: "Novabase", title: "Novabase", accent: "Novabase", roles: ["novabase"], also: [], light: true },
  ],
};
