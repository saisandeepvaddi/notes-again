// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { bestImageUrl, parseSrcset } from "../lib/capture/media";

const cdn = (width: number) =>
  `https://substackcdn.com/image/fetch/$s_!a!,w_${width},c_limit,f_auto,fl_progressive:steep/https%3A%2F%2Fexample.com%2Fa.png`;

describe("srcset addresses that contain commas", () => {
  it("keeps each address whole and picks the widest", () => {
    document.body.innerHTML = `<img srcset="${cdn(424)} 424w, ${cdn(1456)} 1456w" src="${cdn(848)}">`;
    expect(bestImageUrl(document.querySelector("img")!, "https://example.com/p/post")).toBe(
      cdn(1456),
    );
  });

  it("separates candidates that have no width", () => {
    expect(parseSrcset("a.png, b.png 2x,c.png 3x").map((c) => [c.url, c.weight])).toEqual([
      ["a.png", 1],
      ["b.png", 2],
      ["c.png", 3],
    ]);
  });
});
