import { nextChrome, SHOWN_CHROME } from "@web/notes/chromeVisibility";
import { getDifficulty } from "@web/notes/difficulty";
import type { NoteItem, Rating } from "@web/notes/new-note-form/types";
import { RATING_OPTIONS } from "@web/notes/rating";
import { reviewStatusOf, type ReviewStatus } from "@web/notes/reviewStatus";
import { format } from "date-fns";
import { Stack, useFocusEffect, useRouter } from "expo-router";
import { useNavigation, usePreventRemove } from "expo-router/react-navigation";
import { useCallback, useRef, useState } from "react";
import { type ReactNode } from "react";
import {
  Keyboard,
  Alert,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  Share,
  TextInput,
  View,
} from "react-native";
import {
  KeyboardAwareScrollView,
  type KeyboardAwareScrollViewRef,
} from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  fetchNoteMarkdown,
  isDue,
  pendingReminder,
  useDeleteNote,
  useDuplicateNote,
  useNote,
  useNoteIntervals,
  useReschedule,
  useSetDifficulty,
  useSetNoteTags,
  useSetReviewStatus,
  useSetPinned,
  useSetProject,
} from "@/api/notes";
import { useBacklinks } from "@/api/links";
import { noteLinkMarkdown } from "@web/links/uri";
import { takePendingLink } from "@/links/pending";
import { attachmentMarkdown, pickFile, pickPhoto, uploadPicked } from "@/attachments/native";
import { ActionMenu } from "@/components/action-menu";
import { AppText } from "@/components/app-text";
import { Badge } from "@/components/badge";
import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { DifficultyPicker } from "@/components/difficulty-picker";
import { HeaderButton } from "@/components/header-button";
import { HeaderTextButton } from "@/components/header-text-button";
import { Icon } from "@/components/icon";
import { NextReviewPicker } from "@/components/next-review-picker";
import { NoteBody, openLink } from "@/components/note-body";
import {
  type RichEditorController,
  RichEditorBody,
  RichEditorToolbar,
  TOOLBAR_HEIGHT,
  useRichEditor,
} from "@/components/rich-editor";
import { NoteMeta } from "@/components/note-meta";
import { ProjectPicker } from "@/components/project-picker";
import { RatingBar } from "@/components/rating-bar";
import { ReviewStatusPicker } from "@/components/review-status-picker";
import { TagPicker } from "@/components/tag-picker";
import { ErrorState, InlineError, LoadingState } from "@/components/screen-state";
import { Divider, SettingRow } from "@/components/setting-row";
import { UndoBar } from "@/components/undo-bar";
import { type SaveStatus, useNoteAutosave } from "@/hooks/use-note-autosave";
import { useReviewActions } from "@/hooks/use-review-actions";
import { useReadingFont } from "@/hooks/use-reading-font";
import { useTheme } from "@/hooks/use-theme";
import { ratingTint, space } from "@/theme";
import { dueLabel, noteTitle } from "@/utils/note-format";
import { NoteTitle } from "@/components/note-title";
import { useNoteReading } from "@/hooks/use-note-reading";

const STATUS_HINTS: Record<ReviewStatus, string> = {
  active: "Comes up for review on its schedule.",
  paused: "Kept out of review for now. Switch back to pick up its schedule.",
  "note-only": "A plain note with no reviews or due dates.",
};

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong";

function Backlinks({ noteId }: { noteId: number }) {
  const router = useRouter();
  const { colors } = useTheme();
  const { data } = useBacklinks(noteId);
  if (!data?.length) return null;
  return (
    <View style={{ gap: 8 }}>
      <AppText variant="label" tone="muted">
        Linked from {data.length} {data.length === 1 ? "note" : "notes"}
      </AppText>
      {data.map((link) => (
        <Pressable
          key={link.id}
          accessibilityRole="link"
          onPress={() => router.push({ pathname: "/note/[id]", params: { id: link.id } })}
          style={({ pressed }) => ({
            minHeight: 44,
            paddingVertical: 8,
            borderBottomWidth: 1,
            borderBottomColor: colors.hairline,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <AppText numberOfLines={1}>
            <NoteTitle title={link.title} />
          </AppText>
          <AppText variant="caption" tone="muted" numberOfLines={1}>
            {link.snippet}
          </AppText>
        </Pressable>
      ))}
    </View>
  );
}

function ReviewHistory({ note }: { note: NoteItem }) {
  const { scheme } = useTheme();
  const reviews = note.reminders
    .filter((reminder) => reminder.reviewed_at !== null)
    .sort((a, b) => (b.reviewed_at?.getTime() ?? 0) - (a.reviewed_at?.getTime() ?? 0))
    .slice(0, 5);
  if (reviews.length === 0) return null;

  return (
    <Card>
      <AppText variant="heading">Recent reviews</AppText>
      {reviews.map((reminder) => {
        const rating = RATING_OPTIONS.find((option) => option.value === reminder.rating);
        return (
          <View key={reminder.id} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <AppText tone="muted" style={{ flex: 1 }}>
              {reminder.reviewed_at ? format(reminder.reviewed_at, "MMM d, yyyy") : ""}
            </AppText>
            {rating ? <Badge label={rating.label} tint={ratingTint(rating.value, scheme)} /> : null}
          </View>
        );
      })}
    </Card>
  );
}

function NoteSettings({
  note,
  beforeDelete,
}: {
  note: NoteItem;
  beforeDelete?: () => Promise<void>;
}) {
  const { colors } = useTheme();
  const router = useRouter();
  const setDifficulty = useSetDifficulty(note.id);
  const setProject = useSetProject(note.id);
  const setReviewStatus = useSetReviewStatus(note.id);
  const setTags = useSetNoteTags(note.id);
  const reschedule = useReschedule(note.id);
  const status = reviewStatusOf(note);
  const pending = pendingReminder(note);
  const tagIds = note.tags.filter((tag) => !tag.is_difficulty).map((tag) => tag.id);
  const deleteNote = useDeleteNote(note.id);
  const [error, setError] = useState<string | null>(null);

  const save = async (task: () => Promise<unknown>) => {
    setError(null);
    try {
      await task();
    } catch (failure) {
      setError(errorText(failure));
    }
  };

  const confirmDelete = () =>
    Alert.alert("Move to trash?", "You can restore it from Trash in Settings.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Move to trash",
        style: "destructive",
        onPress: () =>
          void save(async () => {
            await beforeDelete?.();
            await deleteNote.mutateAsync();
            router.back();
          }),
      },
    ]);

  return (
    <Card>
      <AppText variant="heading">Details</AppText>
      <View style={{ gap: 8 }}>
        <AppText variant="label" tone="muted">
          Difficulty
        </AppText>
        <DifficultyPicker
          value={getDifficulty(note.tags)}
          onChange={(difficulty) => void save(() => setDifficulty.mutateAsync(difficulty))}
          disabled={setDifficulty.isPending}
        />
      </View>
      <Divider color={colors.border} />
      <View style={{ gap: 8 }}>
        <AppText variant="label" tone="muted">
          Tags
        </AppText>
        <TagPicker
          value={tagIds}
          onChange={(next) =>
            void save(() =>
              setTags.mutateAsync({
                add: next.filter((id) => !tagIds.includes(id)),
                remove: tagIds.filter((id) => !next.includes(id)),
              }),
            )
          }
        />
      </View>
      <Divider color={colors.border} />
      <SettingRow label="Project">
        <ProjectPicker
          value={note.project?.id ?? null}
          onChange={(projectId) => void save(() => setProject.mutateAsync(projectId))}
          disabled={setProject.isPending}
        />
      </SettingRow>
      <Divider color={colors.border} />
      <View style={{ gap: 8 }}>
        <AppText variant="label" tone="muted">
          Review
        </AppText>
        <ReviewStatusPicker
          value={status}
          onChange={(next) => void save(() => setReviewStatus.mutateAsync(next))}
          disabled={setReviewStatus.isPending}
        />
        <AppText variant="caption" tone="muted">
          {STATUS_HINTS[status]}
        </AppText>
      </View>
      {status === "active" && pending ? (
        <>
          <Divider color={colors.border} />
          <SettingRow label="Next review">
            <NextReviewPicker
              value={pending.remind_at}
              disabled={reschedule.isPending}
              onChange={(date) => void save(() => reschedule.mutateAsync(date))}
            />
          </SettingRow>
        </>
      ) : null}
      {error ? <InlineError message={error} /> : null}
      <Button variant="destructive" onPress={confirmDelete} loading={deleteNote.isPending}>
        Move to trash
      </Button>
    </Card>
  );
}

function SaveIndicator({ status, onRetry }: { status: SaveStatus; onRetry: () => void }) {
  if (status === "error") return <HeaderTextButton label="Retry save" onPress={onRetry} />;
  const text =
    status === "saving" || status === "pending" ? "Saving…" : status === "saved" ? "Saved" : "";
  if (!text) return null;
  return (
    <AppText
      variant="caption"
      tone="muted"
      accessibilityLiveRegion="polite"
      style={{ paddingHorizontal: 8 }}
    >
      {text}
    </AppText>
  );
}

function NoteHeading({ note, children }: { note: NoteItem; children: ReactNode }) {
  const pending = pendingReminder(note);
  const label = dueLabel(note);
  return (
    <View style={{ gap: 10 }}>
      {children}
      <NoteMeta note={note} />
      <AppText variant="caption" tone={label.due ? "primary" : "muted"}>
        {label.text}
        {pending && !label.due && note.in_review && !note.paused_at
          ? ` · ${format(pending.remind_at, "EEE, MMM d")}`
          : ""}
      </AppText>
    </View>
  );
}

async function shareNote(note: NoteItem, beforeShare: () => Promise<void>) {
  try {
    await beforeShare();
    const markdown = await fetchNoteMarkdown(note.id);
    await Share.share({ message: markdown, title: noteTitle(note) });
  } catch (failure) {
    Alert.alert("Couldn’t share this note", errorText(failure));
  }
}

function EditableNote({
  note,
  editor,
  showDetails,
  onDetailsLayout,
  renderReading,
}: {
  note: NoteItem;
  editor: RichEditorController;
  showDetails: () => void;
  onDetailsLayout: (top: number) => void;
  renderReading: (markdown: string) => ReactNode;
}) {
  const { colors } = useTheme();
  const { family } = useReadingFont();
  const autosave = useNoteAutosave(note);
  const navigation = useNavigation();
  const router = useRouter();
  const [sharing, setSharing] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [editorKey, setEditorKey] = useState(0);
  const [reading, setReading] = useNoteReading();
  const [editingTitle, setEditingTitle] = useState(false);
  const contentRef = useRef(note.content);
  const [editorMarkdown, setEditorMarkdown] = useState(note.content);
  const appendMarkdown = useCallback(
    async (markdown: string) => {
      const next = `${contentRef.current.trimEnd()}\n\n${markdown}\n`;
      contentRef.current = next;
      autosave.setContent(next);
      await autosave.flush();
      setEditorMarkdown(next);
      setEditorKey((value) => value + 1);
    },
    [autosave],
  );
  useFocusEffect(
    useCallback(() => {
      const link = takePendingLink();
      if (link) void appendMarkdown(noteLinkMarkdown(link.title, link.uid)).catch(() => undefined);
    }, [appendMarkdown]),
  );
  const attach = async (kind: string) => {
    if (attaching) return;
    setAttaching(true);
    try {
      const picked = await (kind === "photo" ? pickPhoto() : pickFile());
      if (!picked) return;
      await autosave.flush();
      const info = await uploadPicked(note.id, picked);
      await appendMarkdown(attachmentMarkdown(info));
    } catch (error) {
      Alert.alert(
        "Couldn’t attach the file",
        error instanceof Error ? error.message : "Try again.",
      );
    } finally {
      setAttaching(false);
    }
  };
  usePreventRemove(
    autosave.status === "pending" || autosave.status === "saving" || autosave.status === "error",
    ({ data }) => {
      void autosave.flush().then(
        () => navigation.dispatch(data.action),
        () =>
          Alert.alert(
            "Couldn’t save your changes",
            "Keep editing and retry, or leave without saving your last changes.",
            [
              { text: "Keep editing", style: "cancel" },
              {
                text: "Leave without saving",
                style: "destructive",
                onPress: () => navigation.dispatch(data.action),
              },
            ],
          ),
      );
    },
  );
  const setPinned = useSetPinned(note.id);
  const duplicate = useDuplicateNote();
  const pinned = note.pinned_at !== null;
  const share = async () => {
    if (sharing) return;
    setSharing(true);
    try {
      await shareNote({ ...note, name: autosave.name.trim() || note.name }, autosave.flush);
    } finally {
      setSharing(false);
    }
  };
  const open = (pathname: "/discuss/[id]" | "/link-note/[id]" | "/history/[id]") =>
    void autosave.flush().then(
      () => router.push({ pathname, params: { id: note.id } }),
      () => Alert.alert("Couldn’t save this note", "Save your changes successfully first."),
    );
  const toggleReading = () => {
    if (!reading) {
      Keyboard.dismiss();
      void editor.onFocusChange(false);
      setEditingTitle(false);
      setEditorMarkdown(contentRef.current);
      void autosave.flush().catch(() => undefined);
    }
    setReading(!reading);
  };
  const runAction = (id: string) => {
    if (id === "rename") {
      setReading(false);
      setEditingTitle(true);
    } else if (id === "details") showDetails();
    else if (id === "discuss") open("/discuss/[id]");
    else if (id === "link") open("/link-note/[id]");
    else if (id === "history") open("/history/[id]");
    else if (id === "pin") {
      setPinned.mutate(!pinned, {
        onError: (error) => Alert.alert("Couldn’t change the pin", error.message),
      });
    } else if (id === "duplicate" || id === "template") {
      void autosave
        .flush()
        .then(() =>
          duplicate.mutateAsync({ noteId: note.id, mode: id === "template" ? "template" : "copy" }),
        )
        .then((copy) => {
          if (id === "template")
            Alert.alert("Saved as a template", "It’s in the Templates project.");
          else router.push(`/note/${copy.id}`);
        })
        .catch((error: unknown) =>
          Alert.alert(
            "Couldn’t copy this note",
            error instanceof Error ? error.message : "Something went wrong",
          ),
        );
    } else void attach(id);
  };
  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              {autosave.status === "idle" ? null : (
                <SaveIndicator status={autosave.status} onRetry={autosave.retry} />
              )}
              <HeaderButton
                ios={reading ? "square.and.pencil" : "book"}
                android={reading ? "edit" : "menu_book"}
                label={reading ? "Edit note" : "Read note"}
                onPress={toggleReading}
              />
              <HeaderButton
                ios="square.and.arrow.up"
                android="share"
                label="Share as Markdown"
                onPress={() => void share()}
                disabled={sharing}
              />
              <ActionMenu
                items={[
                  { id: "rename", title: "Edit title" },
                  { id: "details", title: "Details and review" },
                  { id: "pin", title: pinned ? "Unpin note" : "Pin note" },
                  { id: "duplicate", title: "Duplicate" },
                  { id: "template", title: "Save as template" },
                  { id: "discuss", title: "Ask AI", image: "sparkles" },
                  { id: "link", title: "Link a note" },
                  { id: "history", title: "History" },
                  { id: "photo", title: "Attach from photo library" },
                  { id: "file", title: "Attach a PDF or image" },
                ]}
                onSelect={runAction}
              >
                <View
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel="Note actions"
                  style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}
                >
                  <Icon ios="ellipsis" android="more_vert" color={colors.primary} />
                </View>
              </ActionMenu>
            </View>
          ),
        }}
      />
      <NoteHeading note={note}>
        {!reading && (editingTitle || !autosave.name.trim()) ? (
          <TextInput
            value={autosave.name}
            onChangeText={autosave.setName}
            placeholder="Untitled"
            placeholderTextColor={colors.mutedForeground}
            selectionColor={colors.primary}
            cursorColor={colors.primary}
            multiline
            autoFocus={editingTitle}
            onFocus={() => setEditingTitle(true)}
            onBlur={() => setEditingTitle(false)}
            submitBehavior="blurAndSubmit"
            returnKeyType="done"
            accessibilityLabel="Title"
            testID="note-title"
            style={{
              color: colors.foreground,
              fontFamily: family.semibold,
              fontSize: 22,
              lineHeight: 29,
              padding: 0,
            }}
          />
        ) : (
          <Pressable accessible={false} disabled={reading} onPress={() => setEditingTitle(true)}>
            <AppText variant="title" reading selectable={reading} testID="note-title-text">
              <NoteTitle title={autosave.name} onOpenLink={openLink} />
            </AppText>
          </Pressable>
        )}
      </NoteHeading>
      {autosave.status === "error" ? (
        <InlineError message="Couldn’t save your last changes. They’re still here; tap Retry save." />
      ) : null}
      {reading ? (
        renderReading(editorMarkdown)
      ) : (
        <RichEditorBody
          key={editorKey}
          controller={editor}
          markdown={editorMarkdown}
          placeholder="Tap to start writing"
          minHeight={120}
          onChange={(value) => {
            contentRef.current = value;
            autosave.setContent(value);
          }}
        />
      )}
      {attaching ? (
        <AppText variant="caption" tone="muted" accessibilityLiveRegion="polite">
          Attaching…
        </AppText>
      ) : null}
      <View onLayout={(event) => onDetailsLayout(event.nativeEvent.layout.y)}>
        <NoteSettings note={note} beforeDelete={autosave.flush} />
      </View>
    </>
  );
}

function NoteView({ note, live }: { note: NoteItem; live: boolean }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const actions = useReviewActions();
  const editor = useRichEditor();
  const { attachScroll, onScroll } = editor.bridge;
  const due = isDue(note);
  const intervals = useNoteIntervals(note, due);
  const showPanel =
    !editor.toolbarVisible && (due || actions.last !== null || actions.error !== null);

  const rate = (rating: Rating) => void actions.rate(note, rating);

  const scroller = useRef<KeyboardAwareScrollViewRef | null>(null);
  const attachScroller = useCallback(
    (node: KeyboardAwareScrollViewRef | null) => {
      scroller.current = node;
      attachScroll(node);
    },
    [attachScroll],
  );
  const bodyTop = useRef(0);
  const chrome = useRef(SHOWN_CHROME);
  const userScrolling = useRef(false);
  const [chromeHidden, setChromeHidden] = useState(false);
  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    onScroll(event);
    if (!userScrolling.current) return;
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    chrome.current = nextChrome(
      chrome.current,
      contentOffset.y,
      contentSize.height - layoutMeasurement.height,
    );
    setChromeHidden(chrome.current.hidden);
  };
  const detailsTop = useRef(0);
  const showDetails = () =>
    scroller.current?.scrollTo({ y: Math.max(0, detailsTop.current - 96), animated: true });

  const renderReading = (markdown: string) => (
    <View
      onLayout={(event) => {
        bodyTop.current = event.nativeEvent.layout.y;
      }}
    >
      <NoteBody
        markdown={markdown}
        onJump={(offset) =>
          scroller.current?.scrollTo({
            y: Math.max(0, bodyTop.current + offset - 16),
            animated: true,
          })
        }
      />
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ headerShown: !chromeHidden }} />
      <KeyboardAwareScrollView
        ref={attachScroller}
        style={{ flex: 1 }}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        onScroll={handleScroll}
        onScrollBeginDrag={() => {
          userScrolling.current = true;
        }}
        onMomentumScrollBegin={() => {
          userScrolling.current = true;
        }}
        onMomentumScrollEnd={() => {
          userScrolling.current = false;
        }}
        scrollEventThrottle={16}
        bottomOffset={TOOLBAR_HEIGHT + 16}
        extraKeyboardSpace={TOOLBAR_HEIGHT}
        contentContainerStyle={{ padding: space.gutter, gap: 16, paddingBottom: 32 }}
      >
        {live ? (
          <EditableNote
            note={note}
            editor={editor}
            showDetails={showDetails}
            onDetailsLayout={(top) => {
              detailsTop.current = top;
            }}
            renderReading={renderReading}
          />
        ) : (
          <>
            <NoteHeading note={note}>
              <AppText variant="title" reading selectable>
                <NoteTitle title={note.name} onOpenLink={openLink} />
              </AppText>
            </NoteHeading>
            {renderReading(note.content)}
          </>
        )}
        {!live ? <NoteSettings note={note} /> : null}
        <Backlinks noteId={note.id} />
        <ReviewHistory note={note} />
      </KeyboardAwareScrollView>
      {chromeHidden ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: insets.top,
            backgroundColor: colors.background,
          }}
        />
      ) : null}
      {showPanel ? (
        <View
          style={{
            gap: 10,
            paddingHorizontal: space.gutter,
            paddingTop: 12,
            paddingBottom: Math.max(insets.bottom, 12),
            backgroundColor: colors.shelf,
            borderTopWidth: 1,
            borderTopColor: colors.border,
          }}
        >
          {actions.last ? (
            <UndoBar
              message={actions.last.message}
              onUndo={() => void actions.undo()}
              onTimeout={actions.dismiss}
              disabled={actions.pending}
            />
          ) : null}
          {actions.error ? <InlineError message={actions.error} /> : null}
          {due ? (
            <>
              <AppText variant="caption" tone="muted" style={{ textAlign: "center" }}>
                Due for review. How well did you remember it?
              </AppText>
              <RatingBar onRate={rate} disabled={actions.pending} intervals={intervals.data} />
            </>
          ) : null}
        </View>
      ) : null}
      <RichEditorToolbar controller={editor} />
    </View>
  );
}

export function NoteDetailScreen({ id }: { id: number }) {
  const query = useNote(id);

  if (query.data) return <NoteView key={id} note={query.data} live={!query.isPlaceholderData} />;
  if (query.error) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  return <LoadingState />;
}
