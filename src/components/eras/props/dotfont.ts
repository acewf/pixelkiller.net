/**
 * Mobbit's board font (spec #28, 4.9): 5 x 7 dots, a uniform table the era's shader reads and the css tier's plate
 * draws. Just the glyphs the board shows: the ticket, the desk arrow, and "NOW SERVING".
 */

/** The 5 x 7 dot font: these glyphs, seven rows each, a row's five dots in base 32 (the leftmost the highest bit). */
export const GLYPHS = "A0123456789>NOWSERVIG ";
const FONT = "ehhvhhhehjlphe4c4444eeh1248vv2421he26aiv22vgu11he68guhhev124888ehhehheehhf12c8421248hpljhhhehhhhhehhhlllafgge11uvgguggvuhhukihhhhhha4e44444eehgnhhf0000000";

/** A glyph's seven rows (0..31); a character with no glyph is blank. */
export function glyph(ch: string): number[] {
  const i = GLYPHS.indexOf(ch);
  return [...FONT.slice((i < 0 ? GLYPHS.length - 1 : i) * 7, (i < 0 ? GLYPHS.length : i + 1) * 7)].map((c) => parseInt(c, 32));
}

