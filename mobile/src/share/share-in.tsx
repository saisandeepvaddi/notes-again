import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useShareIntentContext } from "expo-share-intent";
import { useEffect, useRef } from "react";
import { Alert } from "react-native";
import { api } from "@/api/client";
import { useCreateNote } from "@/api/notes";
import { NoteItemSchema } from "@web/notes/new-note-form/types";
import { attachmentMarkdown, uploadPicked } from "@/attachments/native";
import { sharedNote } from "./share-note";

export function ShareInHandler() {
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();
  const createNote = useCreateNote();
  const router = useRouter();
  const client = useQueryClient();
  const busy = useRef(false);

  useEffect(() => {
    if (!hasShareIntent || busy.current) return;
    const note = sharedNote(shareIntent);
    if (!note) {
      resetShareIntent();
      return;
    }
    busy.current = true;
    void (async () => {
      try {
        const created = await createNote.mutateAsync({
          name: note.name,
          content: note.content,
          difficulty: null,
          projectId: null,
          tagIds: [],
          status: "note-only",
        });
        let content = created.content;
        for (const image of note.images) {
          try {
            const info = await uploadPicked(created.id, {
              uri: image.path,
              name: image.fileName,
              mime: image.mimeType,
              size: image.size ?? 0,
            });
            content = `${content.trimEnd()}\n\n${attachmentMarkdown(info)}\n`;
          } catch {}
        }
        if (content !== created.content) {
          await api(NoteItemSchema, `/notes/${created.id}`, {
            method: "PATCH",
            body: { name: created.name, content },
          });
          void client.invalidateQueries({ queryKey: ["notes"] });
        }
        router.push(`/note/${created.id}`);
      } catch {
        Alert.alert("Could not save", "The shared item was not saved. Open Notes Again and try again.");
      } finally {
        busy.current = false;
        resetShareIntent();
      }
    })();
  }, [hasShareIntent, shareIntent, createNote, resetShareIntent, router, client]);

  return null;
}
