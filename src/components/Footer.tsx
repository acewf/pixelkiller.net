import { site } from "@/content/site";
import { Receipt } from "@/components/tier/Receipt";

export function Footer() {
  return (
    <footer className="border-t border-hairline">
      <div className="shell label-mono flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-[22px] text-muted">
        <span>{site.footer.line}</span>
        <a href="#top" className="pk-link inline-flex min-h-11 items-center text-ink">
          {site.footer.backToTop}
        </a>
        <Receipt />
      </div>
    </footer>
  );
}
