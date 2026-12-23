import { useEffect, useRef, useState } from "react";
import { matchLines, placedUnits, sourceLines } from "./noteLines";

interface Mark {
  line: number;
  top: number;
}

const GAP = 10;

export function LineNumbers({ markdown }: { markdown: string }) {
  const gutter = useRef<HTMLDivElement>(null);
  const [marks, setMarks] = useState<{ left: number; items: Mark[] }>({ left: 0, items: [] });

  useEffect(() => {
    const sheet = gutter.current?.parentElement;
    if (!sheet) return;
    let timer = 0;
    const measure = () => {
      const root =
        sheet.querySelector('[contenteditable="true"].markdown-content') ??
        sheet.querySelector(".markdown-content");
      if (!root) return;
      const box = sheet.getBoundingClientRect();
      const units = placedUnits(root);
      const lines = matchLines(sourceLines(markdown), units);
      const items = units.flatMap((unit, index) => {
        const line = lines[index];
        return line === null ? [] : [{ line, top: Math.round(unit.middle - box.top) }];
      });
      const left = Math.round(root.getBoundingClientRect().left - box.left - GAP);
      setMarks((old) => {
        const next = { left, items };
        return JSON.stringify(old) === JSON.stringify(next) ? old : next;
      });
    };
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(measure, 80);
    };
    schedule();
    const resize = new ResizeObserver(schedule);
    resize.observe(sheet);
    const mutations = new MutationObserver((records) => {
      if (records.some((record) => !gutter.current?.contains(record.target))) schedule();
    });
    mutations.observe(sheet, { childList: true, subtree: true });
    return () => {
      window.clearTimeout(timer);
      resize.disconnect();
      mutations.disconnect();
    };
  }, [markdown]);

  return (
    <div
      ref={gutter}
      aria-hidden="true"
      data-testid="line-numbers"
      className="note-lines pointer-events-none absolute top-0 left-0 font-mono text-[0.6875rem] leading-none text-muted-foreground tabular-nums select-none"
    >
      {marks.items.map((mark) => (
        <span
          key={mark.line}
          data-line-number={mark.line}
          className="absolute -translate-x-full -translate-y-1/2"
          style={{ top: mark.top, left: marks.left }}
        >
          {mark.line}
        </span>
      ))}
    </div>
  );
}
