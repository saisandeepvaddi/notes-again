import { describe, expect, it } from "vitest";
import { externalUrl } from "../src/lib/externalLinks";

describe("externalUrl", () => {
  it("accepts web and mail addresses", () => {
    expect(externalUrl("https://example.com/a?b=1")).toBe("https://example.com/a?b=1");
    expect(externalUrl("http://example.com")).toBe("http://example.com/");
    expect(externalUrl("mailto:me@example.com")).toBe("mailto:me@example.com");
  });

  it("refuses anything that is not one of those", () => {
    expect(externalUrl("javascript:alert(1)")).toBeNull();
    expect(externalUrl("file:///etc/passwd")).toBeNull();
    expect(externalUrl("/notes/3")).toBeNull();
    expect(externalUrl("about:blank")).toBeNull();
    expect(externalUrl(null)).toBeNull();
  });
});
