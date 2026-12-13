/**
 * Smooth scrolling starts only after the page has landed. A link with a hash (`/#project-<slug>`,
 * `/#era-<id>`) must jump to its target on load, not glide there from the top: the browser's own
 * fragment scroll follows `scroll-behavior`, so globals.css asks for `smooth` only once <html> carries
 * `data-landed`, which this inline script sets a frame after the load event.
 */
export const SCROLL_BOOT = `addEventListener("load",function(){requestAnimationFrame(function(){document.documentElement.setAttribute("data-landed","")})})`;
