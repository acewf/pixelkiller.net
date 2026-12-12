import { formatRange } from "@/content/format";
import { site } from "@/content/site";
import { SectionLabel } from "../SectionLabel";

export function Roles() {
  const { roles, career, months } = site;
  return (
    <section id={roles.id} aria-labelledby="roles-title" className="border-t border-hairline">
      <div className="shell section-y">
        <SectionLabel meta={roles} />
        <h2
          id="roles-title"
          className="mb-6 max-w-[16ch] font-display text-section font-[740] text-balance [font-stretch:114%]"
        >
          {roles.title}
        </h2>
        <p className="mb-[clamp(48px,6vw,88px)] max-w-[60ch] text-[19px] leading-[1.5] text-pretty text-ink-soft">
          {roles.intro}
        </p>
        <ol className="grid">
          {career.roles.map((role) => {
            const projects = career.projects.filter((p) => p.role === role.id);
            const current = role.end === null;
            return (
              <li
                key={role.id}
                className={`reveal grid gap-x-10 gap-y-2 border-t py-6 min-[900px]:grid-cols-[240px_1fr] ${current ? "border-accent" : "border-line/16"}`}
              >
                <p className="label-mono text-muted">
                  <span className={current ? "text-accent" : ""}>
                    {formatRange(role.start, role.end, months, roles.present)}
                  </span>
                  {role.place && <span className="block">{role.place}</span>}
                </p>
                <div>
                  <h3 className="font-display text-[22px] leading-[1.15] font-bold [font-stretch:110%]">
                    {role.org}{" "}
                    <span className="block text-[16px] font-medium text-ink-soft [font-stretch:100%]">{role.title}</span>
                  </h3>
                  <p className="mt-3 max-w-[64ch] text-[16px] leading-[1.55] text-ink-soft">{role.remit}</p>
                  {projects.length > 0 && (
                    <a
                      href={`#project-${projects[0].slug}`}
                      aria-label={`${role.org}: ${(projects.length === 1 ? roles.projectsOne : roles.projectsOther).replace("{n}", String(projects.length)).replace(" ↑", "")}`}
                      className="label-mono mt-3 inline-flex min-h-11 items-center text-ink transition-colors duration-200 hover:text-accent"
                    >
                      {(projects.length === 1 ? roles.projectsOne : roles.projectsOther)
                        .replace("{n}", String(projects.length))
                        .replace(" ↑", "")}
                      <span aria-hidden="true">{" ↑"}</span>
                    </a>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
