// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { dragsWindow } from "../src/lib/windowDrag";

function pick(html: string, id: string) {
  document.body.innerHTML = html;
  return document.getElementById(id)!;
}

describe("dragging the window from the app's top row", () => {
  it("drags from empty chrome", () => {
    expect(dragsWindow(pick('<div data-window-drag><span id="a">x</span></div>', "a"), 30)).toBe(
      true,
    );
    expect(dragsWindow(pick('<main data-window-drag-self id="a"></main>', "a"), 30)).toBe(true);
  });

  it("leaves controls, tabs and content alone", () => {
    const button = '<div data-window-drag><button><span id="a">x</span></button></div>';
    expect(dragsWindow(pick(button, "a"), 30)).toBe(false);
    const tab = '<div data-window-drag><div draggable="true" id="a">tab</div></div>';
    expect(dragsWindow(pick(tab, "a"), 30)).toBe(false);
    const content = '<main data-window-drag-self><p id="a">text</p></main>';
    expect(dragsWindow(pick(content, "a"), 30)).toBe(false);
  });

  it("keeps a grab strip at the very top of screens that have no toolbar", () => {
    const content = '<div><p id="a">Opening</p><button id="b">Retry</button></div>';
    expect(dragsWindow(pick(content, "a"), 8)).toBe(true);
    expect(dragsWindow(pick(content, "b"), 8)).toBe(false);
  });
});
