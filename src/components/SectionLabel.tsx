import type { SectionMeta } from "@/content/site";
import { DrawIn } from "./motion/DrawIn";

/** The separator that opens every section: a hairline that draws in, then "02 / Work ··· Selected, newest first". */
export function SectionLabel({
  meta,
  className = "mb-[clamp(40px,5vw,64px)]",
}: {
  meta: SectionMeta;
  className?: string;
}) {
  return (
    <DrawIn className={`pk-sep label-mono flex flex-wrap justify-between gap-x-6 gap-y-2 text-muted ${className}`}>
      <i aria-hidden="true" className="pk-sep__sq" />
      <span>
        <span className="text-accent">{meta.index}</span> / {meta.label}
      </span>
      <span>{meta.aside}</span>
    </DrawIn>
  );
}

export const pad = (n: number) => String(n).padStart(2, "0");
