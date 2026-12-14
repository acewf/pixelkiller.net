import { describe, expect, it } from "vitest";
import { shouldRemember } from "./remember";

const base = { served: "overlay", detected: "hic", why: "unknown", search: "", cookie: "" } as const;

describe("shouldRemember", () => {
  it("remembers an upward finding on an unpinned page", () => {
    expect(shouldRemember({ ...base, why: "client-hints" })).toBe(true);
    expect(shouldRemember(base)).toBe(true);
  });
  it("always remembers a downward finding", () => {
    expect(shouldRemember({ ...base, served: "hic", detected: "css", why: "cookie" })).toBe(true);
    expect(shouldRemember({ ...base, served: "hic", detected: "overlay", why: "client-hints" })).toBe(true);
  });
  it("does nothing when the probe agrees", () => {
    expect(shouldRemember({ ...base, detected: "overlay" })).toBe(false);
  });
  it("without Server-Timing, a ?tier= in the URL is a query", () => {
    expect(shouldRemember({ ...base, served: "css", detected: "hic", search: "?tier=css" })).toBe(false);
    expect(shouldRemember({ ...base, served: "css", detected: "hic", search: "?tier=css&remember" })).toBe(false); // pinned: no upward write
    expect(shouldRemember({ ...base, served: "hic", detected: "css", search: "?tier=hic" })).toBe(false); // one-off
    expect(shouldRemember({ ...base, served: "hic", detected: "css", search: "?tier=hic&remember" })).toBe(true);
  });
  it("without Server-Timing, a cookie equal to the served tier pins it", () => {
    const cookie = "a=1; pk-tier=css.v1.c158";
    expect(shouldRemember({ ...base, served: "css", detected: "hic", cookie })).toBe(false);
    expect(shouldRemember({ ...base, served: "css", detected: "hic", cookie: "pk-tier=overlay.v1.c158" })).toBe(true);
  });
  it("never writes an upward finding when the server says the tier was pinned, even with an empty URL and cookie", () => {
    expect(shouldRemember({ ...base, why: "cookie", search: "", cookie: "" })).toBe(false);
    expect(shouldRemember({ ...base, why: "query", search: "", cookie: "" })).toBe(false);
  });
  it("never writes an upward finding under Save-Data: the server serves css whatever the cookie says", () => {
    // Remembering hic would announce a tier switch the next request never makes, so every link would reload the page.
    expect(shouldRemember({ ...base, served: "css", detected: "hic", why: "save-data" })).toBe(false);
    expect(shouldRemember({ ...base, served: "css", detected: "overlay", why: "save-data", cookie: "pk-tier=hic.v1.c158" })).toBe(false);
  });
  it("ignores an unknown ?tier=", () => {
    expect(shouldRemember({ ...base, search: "?tier=bogus" })).toBe(true);
  });
});
