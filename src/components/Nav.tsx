import { site } from "@/content/site";
import { Plus, VoxelMark } from "./icons";
import { NavDisclosure } from "./NavDisclosure";
import { NavEffects } from "./NavEffects";

const LINK = "pk-link inline-flex min-h-11 items-center text-ink";

/** Skip link plus the site header. Rendered by every page, so links point at "/#section". */
export function Nav() {
  const { nav } = site;
  return (
    <>
      <a
        href="#main"
        className="sr-only rounded-[2px] bg-accent font-semibold text-on-accent focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-20 focus:px-4 focus:py-3"
      >
        {site.skipLink}
      </a>
      {/* Below 900px it is 88px tall: the 80px MENU / nav row, then 8px more so the sound chip's band under it is 24px (chrome/Chrome.tsx). Gains a veil once the page has scrolled 40px (data-scrolled); its ground and ink follow ground.ts (.pk-header, data-chrome-ink).
          Below 720px the veil is opaque (a translucent one ghosts high-contrast titles under it) and unblurred: a blur smudges the light eras and costs the GPU a pass. */}
      <header data-chrome-ink className="pk-header fixed inset-x-0 top-0 z-10 text-ink transition-[background-color] duration-(--pk-dur-3) ease-(--pk-ease-out) data-scrolled:bg-[color-mix(in_srgb,var(--pk-ground)_92%,transparent)] data-scrolled:backdrop-blur-[10px] max-tab:data-scrolled:bg-(--pk-ground) max-tab:data-scrolled:backdrop-blur-none">
        <div className="shell flex items-center justify-between gap-x-6 py-[18px] max-wide:pb-[26px]">
          <a href={nav.homeHref} aria-label={nav.homeLabel} className="inline-flex min-h-11 items-center gap-3 text-ink">
            <VoxelMark className="block h-[30px] w-[26px] flex-none" />
            <span className="text-[15px] font-extrabold tracking-[0.06em] uppercase [font-stretch:125%]">{site.name}</span>
          </a>
          <nav aria-label={nav.label} className="min-[720px]:relative">
            <ul className="label-mono flex flex-wrap items-center gap-x-[26px] max-[720px]:hidden">
              {nav.links.map((link) => (
                <li key={link.href}>
                  <a href={link.href} className={LINK}>
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
            {/* Narrow screens: every link stays reachable behind a disclosure. */}
            <NavDisclosure className="group min-[720px]:hidden">
              <summary aria-label={nav.menuLabel} className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                {/* Older WebKit ignores display:flex on <summary>, so the row lives on a span. */}
                <span className={`${LINK} label-mono gap-2.5`}>
                  {nav.menu}
                  <Plus className="block size-3.5 motion-safe:transition-transform motion-safe:duration-(--pk-dur-2) motion-safe:ease-(--pk-ease-out) group-open:rotate-45" />
                </span>
              </summary>
              <ul className="label-mono shell absolute inset-x-0 top-full flex flex-col border-y border-hairline bg-ground py-2">
                {nav.links.map((link) => (
                  <li key={link.href} className="border-b border-hairline last:border-b-0">
                    <a href={link.href} className={`${LINK} w-full`}>
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </NavDisclosure>
            <NavEffects />
          </nav>
        </div>
      </header>
    </>
  );
}
