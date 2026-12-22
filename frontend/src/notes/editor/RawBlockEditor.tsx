import { useCodeBlockEditorContext, type CodeBlockEditorDescriptor } from "@mdxeditor/editor";
import { useRef } from "react";
import { NoteContent } from "../NoteContent";
import { RAW_FENCE_LANGUAGE } from "./protect";

function RawBlockEditor({ code }: { code: string; language: string; meta: string }) {
  const { setCode } = useCodeBlockEditorContext();
  const source = useRef<HTMLTextAreaElement>(null);
  const showPreview = /\S/.test(code) && !/^\s*\[[^\]]+\]:/m.test(code.split("\n")[0] ?? "");
  return (
    <div className="raw-block-editor" onKeyDown={(event) => event.stopPropagation()}>
      {showPreview ? (
        <>
          <NoteContent markdown={code} className="markdown-paper" />
          <button
            type="button"
            tabIndex={-1}
            className="raw-block-edit"
            onClick={() => source.current?.focus()}
          >
            Edit
          </button>
        </>
      ) : null}
      <textarea
        ref={source}
        className="raw-block-source"
        aria-label="Edit source"
        spellCheck={false}
        value={code}
        rows={Math.min(14, Math.max(2, code.split("\n").length))}
        onChange={(event) => setCode(event.target.value)}
      />
    </div>
  );
}

export const rawBlockDescriptor: CodeBlockEditorDescriptor = {
  priority: 1000,
  match: (language) => language === RAW_FENCE_LANGUAGE,
  Editor: RawBlockEditor,
};
