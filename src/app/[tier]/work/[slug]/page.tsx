import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Footer } from "@/components/Footer";
import { ArrowRight } from "@/components/icons";
import { Nav } from "@/components/Nav";
import { TransitionLink } from "@/components/nav/TransitionLink";
import { ProjectFacts, projectMeta } from "@/components/sections/ProjectFacts";
import { baseOpenGraph } from "@/content/seo";
import { site } from "@/content/site";
import { TIERS } from "@/lib/tier";

type Params = { tier: string; slug: string };

// One static page per tier and project. A slug that is not a project is a 404 at build time.
export const generateStaticParams = (): Params[] =>
  TIERS.flatMap((tier) => site.career.projects.map((p) => ({ tier, slug: p.slug })));
export const dynamicParams = false;

const find = (slug: string) => site.career.projects.find((p) => p.slug === slug);

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const project = find((await params).slug);
  if (!project) return {};
  const title = `${project.title} · ${site.name}`;
  const url = `/work/${project.slug}`;
  return {
    title,
    description: project.what,
    alternates: { canonical: url },
    openGraph: { ...baseOpenGraph, title, description: project.what, url },
  };
}

/** The project panel: the whole project, on its own page. The cube's cells, the plan view and the Work rows lead here. */
export default async function ProjectPanel({ params }: { params: Promise<Params> }) {
  const project = find((await params).slug);
  if (!project) notFound();
  const { work } = site;
  return (
    <>
      <Nav />
      <main id="main">
        <section aria-labelledby="panel-title" className="shell pt-[168px] pb-[clamp(72px,9vw,128px)]">
          <TransitionLink
            href="/"
            back
            className="pk-link label-mono mb-10 inline-flex min-h-11 items-center gap-2.5 text-muted"
          >
            <ArrowRight className="pk-arrow size-3.5 -scale-x-100" />
            {work.panel.back}
          </TransitionLink>
          <p className="label-mono mb-3.5 text-muted">{projectMeta(project)}</p>
          <h1
            id="panel-title"
            data-panel-heading
            className="max-w-[18ch] font-display text-statement font-[780] text-balance [font-stretch:118%]"
          >
            {project.title}
          </h1>
          <ProjectFacts project={project} />
        </section>
      </main>
      <Footer />
    </>
  );
}
