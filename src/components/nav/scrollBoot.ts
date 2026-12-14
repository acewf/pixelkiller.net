/**
 * Smooth scrolling starts only after the page has landed. A link with a hash (`/#project-<slug>`,
 * `/#era-<id>`) must jump to its target on load, not glide there from the top: the browser's own
 * fragment scroll follows `scroll-behavior`, so globals.css asks for `smooth` only once <html> carries
 * `data-landed`, which this inline script sets a frame after the load event and the web fonts.
 *
 * Firefox fires `load` before the web fonts arrive and makes its fragment scroll on the fallback font's
 * layout; the swap then grows Work by thousands of pixels and its scroll anchoring does not follow, so the
 * target ends up far below the header. Once the fonts are in, the target is put back under the header:
 * on a fresh navigation only (a reload or Back restores the visitor's own position), and unless the
 * visitor has already scrolled by hand.
 */
export const SCROLL_BOOT = `(function(){var d=document,moved=false,mark=function(){moved=true};["wheel","touchstart","keydown","pointerdown"].forEach(function(t){addEventListener(t,mark,{once:true,passive:true})});addEventListener("load",function(){(d.fonts?d.fonts.ready:Promise.resolve()).then(function(){var id=location.hash.slice(1),el=null,nav=performance.getEntriesByType&&performance.getEntriesByType("navigation")[0];try{el=id&&d.getElementById(decodeURIComponent(id))}catch(e){}if(el&&!moved&&(!nav||nav.type==="navigate"))el.scrollIntoView();requestAnimationFrame(function(){d.documentElement.setAttribute("data-landed","")})})})})()`;
