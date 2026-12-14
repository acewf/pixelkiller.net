import { site } from "@/content/site";
import { Receipt } from "@/components/tier/Receipt";

/** `top` is false where the page has nothing to scroll back from (the 404). */
export function Footer({ top = true }: { top?: boolean }) {
  return (
    <footer className="border-t border-hairline">
      <div className="shell label-mono flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-[22px] text-muted">
        <span className="text-balance">{site.footer.line}</span>
        {top && (
          <a href="#top" className="pk-link inline-flex min-h-11 items-center text-ink">
            {site.footer.backToTop}
          </a>
        )}
        <Receipt />
      </div>
    </footer>
  );
}
