import { Footer } from "@/components/Footer";
import { Nav } from "@/components/Nav";
import { Contact } from "@/components/sections/Contact";
import { Craft } from "@/components/sections/Craft";
import { Hero } from "@/components/sections/Hero";
import { Practices } from "@/components/sections/Practices";
import { Roles } from "@/components/sections/Roles";
import { Work } from "@/components/sections/Work";
import { baseOpenGraph, homeJsonLd } from "@/content/seo";
import type { Metadata } from "next";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
  openGraph: { ...baseOpenGraph, url: "/" },
};

export default function Home() {
  return (
    <>
      <script
        type="application/ld+json"
        // "<" is escaped so no string in the data can close the script element.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(homeJsonLd).replace(/</g, "\\u003c") }}
      />
      <Nav />
      <main id="main" tabIndex={-1}>
        <Hero />
        <Work />
        <Roles />
        <Craft />
        <Practices />
        <Contact />
      </main>
      <Footer />
    </>
  );
}
