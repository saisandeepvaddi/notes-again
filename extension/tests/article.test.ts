// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { extractArticle } from "../lib/capture/article";

const prose =
  "A readable article needs substantial prose, with useful ideas and details. This paragraph describes how a personal knowledge system can preserve writing for later use, while keeping capture simple and understandable. ".repeat(
    4,
  );
const page = (body: string) =>
  new DOMParser().parseFromString(
    `<html><head><title>Useful article</title><meta name="author" content="Jane Writer"><meta property="article:published_time" content="2026-10-01T09:00:00Z"><meta property="og:site_name" content="Example Journal"></head><body><nav>Navigation menu</nav><article><h1>Useful article</h1><p>${prose}</p>${body}</article><footer>Footer links</footer></body></html>`,
    "text/html",
  );

function markdown(doc: Document): string {
  const result = extractArticle(doc, "https://example.com/posts/article");
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(result.reason);
  return result.article.markdown;
}

describe("readable article extraction", () => {
  it("preserves prose, headings, lists, emphasis, quotes and absolute links without changing the live page", () => {
    const doc = page(
      '<h2>Details</h2><p><strong>Important</strong> and <em>useful</em> <a href="../next?q=1">next steps</a>.</p><ul><li>First point</li><li>Second point</li></ul><blockquote>A memorable quotation</blockquote>',
    );
    const before = doc.documentElement.outerHTML;
    const result = markdown(doc);
    expect(result).toContain("## Details");
    expect(result).toContain("**Important**");
    expect(result).toContain("[next steps](https://example.com/next?q=1)");
    expect(result).toMatch(/-\s+First point/);
    expect(result).toContain("> A memorable quotation");
    expect(result).not.toContain("Navigation menu");
    expect(result).not.toContain("Footer links");
    expect(doc.documentElement.outerHTML).toBe(before);
  });

  it("preserves code whitespace and uses a fence longer than embedded backticks", () => {
    const result = markdown(
      page(
        '<pre><code class="language-js">function example() {\n  return `text with ``` fences`;\n}\n</code></pre>',
      ),
    );
    expect(result).toContain(
      "````js\nfunction example() {\n  return `text with ``` fences`;\n}\n````",
    );
  });

  it("preserves preformatted code without a code element", () => {
    expect(
      markdown(page('<pre class="language-python">def example():\n    return True</pre>')),
    ).toContain("```python\ndef example():\n    return True\n```");
  });

  it("converts tables with or without headers to Markdown and escapes cell pipes", () => {
    const result = markdown(
      page(
        "<table><tr><th>Name</th><th>Value</th></tr><tr><td>A | B</td><td><strong>Two</strong></td></tr></table><table><tr><td>First</td><td>Second</td></tr></table>",
      ),
    );
    expect(result).toContain("| Name | Value |\n| --- | --- |");
    expect(result).toContain("A \\| B");
    expect(result).toContain("**Two**");
    expect(result).toContain("| First | Second |");
    expect(result).not.toContain("<table");
  });

  it("strips active content, unsafe URLs and tracking images", () => {
    const doc = page(
      '<script>evil()</script><form>Secret form data</form><p hidden>Hidden secret</p><p><a href="javascript:alert(1)">Bad link</a><a href="data:text/html,evil">Data link</a><a href="file:///etc/passwd">File link</a><a href="/safe" onclick="evil()">Safe</a><img src="https://tracker.test/pixel" width="1" height="1" onerror="evil()" alt="An illustration"></p>',
    );
    const result = markdown(doc);
    for (const forbidden of [
      "evil()",
      "javascript:",
      "data:",
      "file:",
      "tracker.test",
      "Secret form data",
      "Hidden secret",
      "<script",
      "onclick",
    ]) {
      expect(result).not.toContain(forbidden);
    }
    expect(result).not.toContain("An illustration");
    expect(result).toContain("[Safe](https://example.com/safe)");
  });

  it("keeps images as attachment links with their sources, resolving lazy and responsive images", () => {
    const doc = page(
      '<p><img src="/a.png" alt="Plain"></p><p><img data-src="lazy.jpg" alt="Lazy"></p><p><img srcset="small.png 480w, big.png 1200w" alt="Responsive"></p><p><img src="/dot.png" width="1" height="1" alt="Pixel"></p>',
    );
    const result = extractArticle(doc, "https://example.com/posts/article");
    if (!result.ok) throw new Error(result.reason);
    const { media, markdown: text } = result.article;
    expect(media.map((item) => [item.alt, item.src])).toEqual([
      ["Plain", "https://example.com/a.png"],
      ["Lazy", "https://example.com/posts/lazy.jpg"],
      ["Responsive", "https://example.com/posts/big.png"],
    ]);
    for (const item of media) expect(text).toContain(`![${item.alt}](attachment:${item.uid})`);
    expect(text).not.toContain("Pixel");
    expect(media.every((item) => /^[a-f0-9]{32}$/.test(item.uid))).toBe(true);
  });

  it("turns rasterized diagrams into images and embeds into links", () => {
    const doc = page(
      '<p><svg aria-label="Flow chart" width="300" height="200"><rect width="10" height="10"/></svg></p><p><svg width="16" height="16"><path d="M0 0"/></svg></p><iframe src="https://www.youtube.com/embed/abc"></iframe><video src="/clip.mp4"></video>',
    );
    const png = "data:image/png;base64,iVBORw0KGgo=";
    const result = extractArticle(doc, "https://example.com/posts/article", new Map([[0, png]]));
    if (!result.ok) throw new Error(result.reason);
    const { media, markdown: text } = result.article;
    expect(media).toHaveLength(1);
    expect(media[0]).toMatchObject({ alt: "Flow chart", src: png });
    expect(text).toContain("[Embedded content: www.youtube.com/embed/abc](https://www.youtube.com/embed/abc)");
    expect(text).toContain("[Video: example.com/clip.mp4](https://example.com/clip.mp4)");
  });

  it("collects author, publication time and site name", () => {
    const result = extractArticle(page(""), "https://example.com/posts/article");
    expect(result).toMatchObject({
      ok: true,
      article: {
        author: "Jane Writer",
        publishedAt: "2026-10-01T09:00:00.000Z",
        siteName: "Example Journal",
      },
    });
  });

  it("escapes encoded HTML prose instead of recreating active Markdown HTML", () => {
    const result = markdown(page("<p>&lt;img src=x onerror=alert(1)&gt;</p>"));
    expect(result).not.toContain("<img");
    expect(result).toContain("&lt;img");
  });

  it("explains fallback on empty, restricted, oversized and failed pages", () => {
    const doc = new DOMParser().parseFromString("<p>Sign in to read</p>", "text/html");
    expect(extractArticle(doc, "https://example.com")).toMatchObject({ ok: false });
    expect(extractArticle(doc, "chrome://extensions")).toMatchObject({
      ok: false,
      reason: expect.stringContaining("web pages"),
    });
    doc.body.textContent = "x".repeat(2_000_001);
    expect(extractArticle(doc, "https://example.com")).toMatchObject({
      ok: false,
      reason: expect.stringContaining("too large"),
    });
    expect(extractArticle(doc, "not a URL")).toMatchObject({ ok: false });
  });

  it("drops the link around a linked image instead of leaving stray brackets", () => {
    const result = markdown(
      page(
        '<p>Before</p><a class="image-link" href="https://cdn.example.com/full.png"><div><picture><img alt="A diagram" src="https://cdn.example.com/small.png" width="800" height="400"></picture></div></a><p>After</p>',
      ),
    );
    expect(result).toMatch(/!\[A diagram\]\(attachment:[a-f0-9]{32}\)/);
    expect(result).not.toMatch(/^\[$/m);
    expect(result).not.toContain("](https://cdn.example.com/full.png)");
  });

  it("turns Substack-style footnotes into Markdown footnotes", () => {
    const result = markdown(
      page(
        '<p>Claim<span class="footnote-hovercard-target"><a class="footnote-anchor" href="#footnote-1">1</a></span> stands.</p><div class="footnote"><a class="footnote-number" href="#footnote-anchor-1">1</a><div class="footnote-content"><p>The <em>evidence</em> is substantial and has been checked repeatedly by several independent teams over the years.</p></div></div>',
      ),
    );
    expect(result).toContain("Claim[^1] stands.");
    expect(result).toMatch(/^\[\^1\]: The _evidence_ is substantial/m);
  });

  it("keeps a table of contents working: in-page links point at the clipped headings", () => {
    const doc = page(
      '<div class="toc"><ul><li><a href="#s1">The Setup: One Bastion</a></li><li><a href="https://example.com/posts/article#s2">Talking to the&nbsp;Master</a></li><li><a href="#missing">Gone</a></li><li><a href="/posts/other#s1">Other page</a></li></ul></div><h2 id="s1">The Setup: One Bastion</h2><p>Text.</p><h3 id="s2">Talking to the&nbsp;Master</h3><p>More text.</p>',
    );
    const result = markdown(doc);
    expect(result).toContain("[The Setup: One Bastion](#the-setup-one-bastion)");
    expect(result).toContain("(#talking-to-the-master)");
    expect(result).toContain("(https://example.com/posts/article#missing)");
    expect(result).toContain("(https://example.com/posts/other#s1)");
  });

  it("numbers repeated headings the way the app does when linking to them", () => {
    const doc = page(
      '<p><a href="#a">First</a> <a href="#b">Second</a></p><h2 id="a">Notes</h2><p>One.</p><h2 id="b">Notes</h2><p>Two.</p>',
    );
    const result = markdown(doc);
    expect(result).toContain("[First](#notes)");
    expect(result).toContain("[Second](#notes-1)");
  });
});
