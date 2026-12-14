import { ImageResponse } from "next/og";
import { voxelMarkSvg } from "@/components/icons";
import { site } from "@/content/site";
import { defaultTheme, themes } from "@/theme/themes";

const size = { width: 1200, height: 630 };

/**
 * Satori styles through its own Tailwind engine on the `tw` prop (className is ignored). It never reads globals.css, so
 * colours are interpolated from the theme as arbitrary values. `gap-*` is ignored (a margin spaces the wordmark instead);
 * arbitrary `tracking-[…]` parses and is then dropped, and
 * the font family depends on whether Archivo loaded: those two stay in `style` (eslint.config.mjs allows it here).
 */
const TRACKING = { wordmark: 3, title: -3 } as const;

// Prerendered at build, like every page. Outside [tier] so the URL is /og, which
// proxy.ts's matcher skips.
export const dynamic = "force-static";

/** Per request: a slow font server must not stall the build. */
const FONT_TIMEOUT_MS = 4000;

/**
 * Archivo 800 at 125% width as TTF (Satori cannot read woff2), subset to `text`.
 * Null when Google Fonts is unreachable or slow: the card then falls back to
 * next/og's bundled font rather than failing the build.
 */
async function loadArchivo(text: string): Promise<ArrayBuffer | null> {
  try {
    const query = `family=Archivo:wdth,wght@125,800&text=${encodeURIComponent(text)}`;
    const cssResponse = await fetch(`https://fonts.googleapis.com/css2?${query}`, {
      signal: AbortSignal.timeout(FONT_TIMEOUT_MS),
    });
    const css = await cssResponse.text();
    const src = /src:\s*url\(([^)]+)\)\s*format\('(?:truetype|opentype)'\)/.exec(css)?.[1];
    if (!src) return null;
    const font = await fetch(src, { signal: AbortSignal.timeout(FONT_TIMEOUT_MS) });
    return font.ok ? await font.arrayBuffer() : null;
  } catch {
    return null;
  }
}

export async function GET() {
  const swatch = themes[defaultTheme].swatch;
  const [first, second, third] = site.hero.titleLines;
  const wordmark = site.name.toUpperCase();
  const host = new URL(site.url).host;
  const font = await loadArchivo(`${wordmark}${first}${second}${third}${site.name}${site.hero.byline}${host}`);
  const mark = `data:image/svg+xml;base64,${Buffer.from(voxelMarkSvg(swatch)).toString("base64")}`;

  return new ImageResponse(
    (
      <div
        tw={`flex h-full w-full flex-col justify-between px-20 py-16 bg-[${swatch.ground}] text-[${swatch.ink}]`}
        style={{ fontFamily: font ? "Archivo" : undefined }}
      >
        <div tw="flex items-center">
          {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse (Satori) needs <img> */}
          <img src={mark} width={52} height={60} alt="" />
          <div tw="ml-5 text-[26px] font-extrabold" style={{ letterSpacing: TRACKING.wordmark }}>
            {wordmark}
          </div>
        </div>
        <div tw="flex flex-col text-[100px] font-extrabold leading-[0.96]" style={{ letterSpacing: TRACKING.title }}>
          <div>{first}</div>
          <div>{second}</div>
          <div>{third}</div>
        </div>
        <div tw={`flex justify-between text-[26px] text-[${swatch.muted}]`}>
          <div>{site.hero.byline}</div>
          <div tw={`text-[${swatch.accent}]`}>{host}</div>
        </div>
      </div>
    ),
    { ...size, fonts: font ? [{ name: "Archivo", data: font, weight: 800, style: "normal" }] : undefined },
  );
}
