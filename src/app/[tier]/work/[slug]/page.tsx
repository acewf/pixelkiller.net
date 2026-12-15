import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Footer } from "@/components/Footer";
import { projectChapter, nextProject } from "@/components/eras/chapters";
import { EraDock } from "@/components/eras/EraDock";
import { EraTitle } from "@/components/eras/EraHeader";
import { GroundWatch } from "@/components/eras/GroundWatch";
import { NextBand } from "@/components/eras/NextBand";
import { ArrowRight } from "@/components/icons";
import { Nav } from "@/components/Nav";
import { TransitionLink } from "@/components/nav/TransitionLink";
import { pad } from "@/components/SectionLabel";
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
    openGraph: {
      ...baseOpenGraph,
      images: baseOpenGraph.images.map((image) => ({ ...image, alt: `${project.title}, a ${site.name} project` })),
      title, description: project.what, url },
  };
}

/**
 * The project panel: the whole project, on its own page, in its era's world. The cube's cells, the plan view and the
 * Work rows lead here, and the Next band leads on. The page wears the era's tokens (`data-era`), its ground and its title
 * type; its scene is docked at the right (EraDock); its outcome, where it has a figure, is set large; and it ends on the
 * next project, in the next era's ground.
 */
export default async function ProjectPanel({ params }: { params: Promise<Params> }) {
  const project = find((await params).slug);
  if (!project) notFound();
  const { work, career } = site;
  const ch = projectChapter(project);
  const accent = project.title.includes(ch.accent) ? ch.accent : project.title;
  const figure = project.outcome ? work.panel.figures[project.slug] : undefined;
  return (
    <>
      <Nav />
      <main id="main" tabIndex={-1}>
        <section
          aria-labelledby="panel-title"
          data-era={ch.id}
          data-swatch={ch.id}
          data-light={ch.light ? "" : undefined}
          className="pk-era pk-project relative pt-[136px] text-ink max-tab:pt-[100px]"
        >
          <div className="shell pk-project__grid grid gap-9 wide:grid-cols-[minmax(0,1fr)_45%] wide:grid-rows-[auto_1fr] wide:gap-x-[clamp(32px,4vw,72px)] wide:gap-y-3">
            <div className="pk-project__head @container min-w-0">
              <TransitionLink
                href="/"
                back
                className="pk-link label-mono mb-10 max-tab:mb-6 inline-flex min-h-11 items-center gap-2.5 text-muted"
              >
                <ArrowRight className="pk-arrow block motion-safe:transition-[translate] motion-safe:duration-(--pk-dur-3) motion-safe:ease-(--pk-ease-snap) size-3.5 -scale-x-100" />
                {work.panel.back}
              </TransitionLink>
              <p className="pk-era__meta label-mono flex flex-wrap items-center gap-x-[0.9em] gap-y-0 text-muted">
                <span>
                  {work.eras.meta} <b>{pad(ch.n)}</b> / {pad(career.chapters.length)}
                </span>
                <span>{projectMeta(project)}</span>
              </p>
              <EraTitle as="h1" panel era={ch.id} text={project.title} accent={accent} id="panel-title" className="pk-project__title" />
              {figure && (
                <p className="mt-7 grid gap-2">
                  <span className="label-mono text-muted">{work.labels.outcome}</span>
                  <span className="pk-figure__value font-mono text-[clamp(44px,7vw,112px)] leading-none font-medium tracking-[-0.05em] tabular-nums">{figure}</span>
                </p>
              )}
            </div>
            <div className="pk-project__dock">
              <EraDock project={project} />
            </div>
            <div className="pk-project__body">
              <ProjectFacts project={project} />
            </div>
          </div>
        </section>
        <NextBand from={project} to={nextProject(project)} />
      </main>
      <Footer />
      <GroundWatch />
    </>
  );
}
