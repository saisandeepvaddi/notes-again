import { createRootEditorSubscription$, insertMarkdown$, realmPlugin } from "@mdxeditor/editor";
import { $getSelection, $isRangeSelection, $isTextNode } from "lexical";

export interface WikilinkTrigger {
  insert: (markdown: string) => void;
  focus: () => void;
}

export const wikilinkPlugin = realmPlugin<{ onTrigger: (trigger: WikilinkTrigger) => void }>({
  init(realm, params) {
    realm.pub(createRootEditorSubscription$, (editor) =>
      editor.registerUpdateListener(({ editorState }) => {
        let hit: { key: string; offset: number } | null = null;
        editorState.read(() => {
          const selection = $getSelection();
          if (!$isRangeSelection(selection) || !selection.isCollapsed()) return;
          const node = selection.anchor.getNode();
          if (!$isTextNode(node)) return;
          const offset = selection.anchor.offset;
          if (node.getTextContent().slice(offset - 2, offset) === "[[") {
            hit = { key: node.getKey(), offset };
          }
        });
        if (!hit) return;
        const { key, offset } = hit as { key: string; offset: number };
        editor.update(() => {
          const node = editor.getEditorState()._nodeMap.get(key);
          if (node && $isTextNode(node)) node.spliceText(offset - 2, 2, "", true);
        });
        params?.onTrigger({
          insert: (markdown) => realm.pub(insertMarkdown$, markdown),
          focus: () => editor.focus(),
        });
      }),
    );
  },
});
