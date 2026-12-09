// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { dragsWindow } from "../src/lib/windowDrag";

function pick(html: string, id: string) {
  document.body.innerHTML = html;
  return document.getElementById(id)!;
}

describe("dragging the window from the app's top row", () => {
  it("drags from empty chrome", () => {
    expect(dragsWindow(pick('<div data-window-drag><span id="a">x</span></div>', "a"))).toBe(true);
    expect(dragsWindow(pick('<main data-window-drag-self id="a"></main>', "a"))).toBe(true);
  });

  it("leaves controls, tabs and content alone", () => {
    const button = '<div data-window-drag><button><span id="a">x</span></button></div>';
    expect(dragsWindow(pick(button, "a"))).toBe(false);
    const tab = '<div data-window-drag><div draggable="true" id="a">tab</div></div>';
    expect(dragsWindow(pick(tab, "a"))).toBe(false);
    const content = '<main data-window-drag-self><p id="a">text</p></main>';
    expect(dragsWindow(pick(content, "a"))).toBe(false);
  });
});
