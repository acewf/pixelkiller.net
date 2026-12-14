import type { Metadata } from "next";
import { NotFoundView } from "@/components/NotFoundView";
import { site } from "@/content/site";

export const metadata: Metadata = { title: site.notFound.title };

// Same UI as app/global-not-found.tsx, which is what unmatched URLs actually reach.
export default function NotFound() {
  return <NotFoundView />;
}
