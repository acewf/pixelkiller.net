import { Footer } from "@/components/Footer";
import { Nav } from "@/components/Nav";
import { Contact } from "@/components/sections/Contact";
import { Craft } from "@/components/sections/Craft";
import { Hero } from "@/components/sections/Hero";
import { Practices } from "@/components/sections/Practices";
import { Roles } from "@/components/sections/Roles";
import { Work } from "@/components/sections/Work";
import { baseOpenGraph } from "@/content/seo";
import type { Metadata } from "next";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
  openGraph: { ...baseOpenGraph, url: "/" },
};

export default function Home() {
  return (
    <>
      <Nav />
      <main id="main">
        <Hero />
        <Work />
        <Roles />
        <Practices />
        <Craft />
        <Contact />
      </main>
      <Footer />
    </>
  );
}
