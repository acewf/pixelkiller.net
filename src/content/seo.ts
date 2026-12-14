import type { Metadata } from "next";
import { site } from "./site";

/**
 * Open Graph fields every page shares. A page's `openGraph` replaces the
 * layout's entirely, so pages spread this and add their own `url`.
 */
export const baseOpenGraph = {
  type: "website",
  locale: "en_GB",
  siteName: site.name,
  title: site.title,
  description: site.description,
  // /og lives outside [tier]: a metadata file under it would emit /hic/opengraph-image.
  images: [{ url: "/og", width: 1200, height: 630, alt: site.title }],
} satisfies NonNullable<Metadata["openGraph"]>;

/**
 * Person and WebSite structured data for the home page, from facts the page already shows: the name, the role,
 * the public profiles and the contact address. Nothing else (no phone, address or home town).
 */
export const homeJsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${site.url}/#website`,
      url: site.url,
      name: site.name,
      description: site.description,
      inLanguage: "en-GB",
    },
    {
      "@type": "Person",
      "@id": `${site.url}/#person`,
      name: site.person.name,
      url: site.url,
      jobTitle: site.person.jobTitle,
      email: site.email,
      sameAs: site.contact.links.map((link) => link.href),
    },
  ],
};
