import { site } from "@/content/site";
import { ArrowUpRight } from "../icons";
import { FinaleCube } from "../scene/FinaleCube";
import { SectionLabel } from "../SectionLabel";
import { FinaleNote } from "./FinaleNote";
import { CopyEmail } from "./CopyEmail";
import { MoveHeadline } from "./MoveHeadline";

export function Contact() {
  const { contact } = site;
  return (
    <section id={contact.id} aria-labelledby="contact-title">
      <div className="shell pt-[clamp(88px,10vw,152px)] pb-[clamp(80px,9vw,128px)] min-[900px]:pt-[clamp(72px,6vw,88px)] min-[900px]:pb-[clamp(64px,5vw,72px)]">
        <SectionLabel meta={contact} />
        <p className="mb-[18px] text-[clamp(20px,2vw,28px)] leading-[1.3] text-ink-quiet [font-stretch:104%]">
          {contact.prompt}
        </p>
        <MoveHeadline
          id="contact-title"
          title={contact.title}
          className="font-display text-closing font-extrabold text-balance [font-stretch:120%]"
        />
        {/* The close and the visit's scoreboard: the cube returns at the right, coloured by era, its killed cells hollow. */}
        <div className="flex flex-wrap items-start justify-between gap-x-12 gap-y-14">
          <div className="min-w-0 max-w-full">
            <p className="mt-6 text-[clamp(17px,1.35vw,19px)] leading-[1.55] text-ink-quiet">{contact.line}</p>
            <CopyEmail
              email={contact.email}
              copied={contact.copied}
              notice={site.chrome.readout.copied}
              className="link-underline relative mt-[clamp(28px,3vw,44px)] inline-block after:absolute after:inset-x-0 after:-inset-y-3 after:content-[''] font-display text-email font-semibold wrap-anywhere text-ink [font-stretch:106%]"
            />
            <ul
              aria-label={contact.linksLabel}
              className="mt-[clamp(32px,4vw,48px)] flex flex-wrap gap-x-8 gap-y-1 font-mono text-[13px] tracking-[0.08em] uppercase"
            >
              {contact.links.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    data-event={link.event}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="pk-link inline-flex min-h-11 items-center gap-2 text-ink"
                  >
                    {link.label}
                    <span className="sr-only"> {site.newTab}</span>
                    <ArrowUpRight className="pk-arrow pk-arrow--ne block size-3.5 motion-safe:transition-[translate] motion-safe:duration-(--pk-dur-3) motion-safe:ease-(--pk-ease-snap)" />
                  </a>
                </li>
              ))}
            </ul>
          </div>
          <div className="pk-finale-wrap mx-auto grid flex-none justify-items-center gap-[14px] wide:mx-0 wide:justify-items-start">
            <FinaleCube />
            <FinaleNote />
          </div>
        </div>
      </div>
    </section>
  );
}
