import { cn } from "@/lib/utils";
import { useLayoutEffect, useRef } from "react";

interface SourceEditorProps {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  lineNumbers?: boolean;
}

const TEXT = "font-mono text-sm leading-relaxed whitespace-pre-wrap wrap-break-word";

export function SourceEditor({ value, onChange, className, lineNumbers }: SourceEditorProps) {
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const element = field.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight}px`;
  }, [value, lineNumbers]);
  return (
    <div className={cn("relative", lineNumbers && "pl-12")}>
      {lineNumbers && (
        <div
          aria-hidden="true"
          data-testid="source-line-numbers"
          className="absolute inset-x-0 top-0"
        >
          {value.split("\n").map((line, index) => (
            <div key={index} className={cn("relative pl-12", TEXT)}>
              <span className="absolute left-0 w-9 text-right text-muted-foreground tabular-nums select-none">
                {index + 1}
              </span>
              <span className="invisible">{line || " "}</span>
            </div>
          ))}
        </div>
      )}
      <textarea
        ref={field}
        aria-label="Note source"
        spellCheck={false}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={cn(
          "relative block min-h-64 w-full resize-none overflow-hidden bg-transparent p-0 outline-none",
          TEXT,
          className,
        )}
      />
    </div>
  );
}
