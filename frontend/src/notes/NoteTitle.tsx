import { ArrowUpRightIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { titleParts, type TitlePart } from "./titleMarkdown";

export { noteTitleText } from "./titleMarkdown";

const EXTERNAL_HREF = /^[a-z][a-z\d+.-]*:/i;

function TitleLink({ href, children }: { href: string; children: ReactNode }) {
  const external = EXTERNAL_HREF.test(href);
  return (
    <a
      href={href}
      target={external ? "_blank" : undefined}
      rel={external ? "noopener noreferrer" : undefined}
      className="relative z-10 text-primary underline decoration-primary/40 underline-offset-[0.2em] transition-colors hover:decoration-primary focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {children}
      {external && (
        <ArrowUpRightIcon
          aria-hidden="true"
          className="ml-px inline-block size-[0.8em] -translate-y-[0.05em] align-baseline"
        />
      )}
    </a>
  );
}

function build(parts: TitlePart[]): ReactNode[] {
  return parts.map((part, key) => {
    switch (part.type) {
      case "link":
        return (
          <TitleLink key={key} href={part.href}>
            {build(part.parts)}
          </TitleLink>
        );
      case "strong":
        return (
          <strong key={key} className="font-bold">
            {build(part.parts)}
          </strong>
        );
      case "em":
        return <em key={key}>{build(part.parts)}</em>;
      case "s":
        return (
          <s key={key} className="decoration-muted-foreground">
            {build(part.parts)}
          </s>
        );
      case "code":
        return (
          <code
            key={key}
            className="rounded-sm bg-muted px-1 py-px font-mono text-[0.85em] font-normal"
          >
            {part.text}
          </code>
        );
      default:
        return part.text;
    }
  });
}

interface NoteTitleProps {
  title: string;
  className?: string;
}

export function NoteTitle({ title, className }: NoteTitleProps) {
  return <span className={className}>{build(titleParts(title))}</span>;
}
