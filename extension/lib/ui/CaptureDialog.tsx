import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { CaptureError } from "../api/types";
import { buildDraft, type SourceDetails } from "../capture/draft";
import { usedMedia, withoutMedia } from "../capture/media";
import type { CaptureContext, CaptureMode } from "../capture/types";
import { callBackground, type LookupsResult, type SaveResult } from "../messaging";
import { Combobox } from "./Combobox";

export interface CaptureDialogProps {
  ctx: CaptureContext;
  variant: "overlay" | "window";
  onClose: () => void;
}

type LookupState =
  | { state: "loading" }
  | { state: "ready"; projects: string[]; tags: string[] }
  | { state: "error"; error: CaptureError };

type SaveState =
  | { state: "idle" }
  | { state: "saving" }
  | { state: "saved"; saved: SaveResult }
  | { state: "error"; message: string };

const asCaptureError = (err: unknown) =>
  err instanceof CaptureError
    ? err
    : new CaptureError("http", err instanceof Error ? err.message : String(err));

export function CaptureDialog({ ctx, variant, onClose }: CaptureDialogProps) {
  const [initial, setInitial] = useState(() => buildDraft(ctx));
  const detailsRef = useRef<SourceDetails | undefined>(undefined);
  const editedRef = useRef(false);
  const [name, setName] = useState(initial.name);
  const [content, setContent] = useState(initial.content);
  const [mode, setMode] = useState<CaptureMode>(ctx.mode === "selection" ? "selection" : "link");
  const modeRef = useRef(mode);
  const drafts = useRef<Partial<Record<CaptureMode, string>>>({});
  const [previous, setPrevious] = useState<string | null>(null);
  const [historyUnavailable, setHistoryUnavailable] = useState(false);
  const [project, setProject] = useState<string[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [noteOnly, setNoteOnly] = useState(false);
  const [saveImages, setSaveImages] = useState(true);
  const [lookups, setLookups] = useState<LookupState>({ state: "loading" });
  const [save, setSave] = useState<SaveState>({ state: "idle" });
  const [linksOnly, setLinksOnly] = useState(false);
  const [imagesBlocked, setImagesBlocked] = useState(false);
  const savePending = useRef(false);
  const projectTouched = useRef(false);
  const noteOnlyTouched = useRef(false);
  const nameRef = useRef<HTMLInputElement>(null);

  const articleMedia = ctx.article?.ok ? ctx.article.article.media : [];
  const mediaCount = mode === "article" ? usedMedia(content, articleMedia).length : 0;

  const dirty =
    name !== initial.name || content !== initial.content || project.length > 0 || tags.length > 0;

  const loadLookups = useCallback(async () => {
    setLookups({ state: "loading" });
    try {
      const result = await callBackground<LookupsResult>({ type: "lookups" });
      setLookups({ state: "ready", projects: result.projects, tags: result.tags });
      setImagesBlocked(result.imageAccess === false);
      setLinksOnly(result.imageMode === "links");
      if (!projectTouched.current && result.lastProject) {
        setProject([result.lastProject]);
      }
      setSaveImages(result.capture.saveImages);
      detailsRef.current = result.capture;
      if (!editedRef.current) {
        const target =
          result.capture.mode === "article" &&
          ctx.mode === "page" &&
          ctx.article?.ok &&
          modeRef.current === "link"
            ? "article"
            : modeRef.current;
        const draft = buildDraft(ctx, target, result.capture);
        setInitial(draft);
        setName(draft.name);
        setContent(draft.content);
        modeRef.current = target;
        setMode(target);
      }
      if (!noteOnlyTouched.current) {
        setNoteOnly(modeRef.current === "article" || result.lastNoteOnly);
      }
    } catch (err) {
      setLookups({ state: "error", error: asCaptureError(err) });
    }
  }, [ctx]);

  useEffect(() => {
    void loadLookups();
    nameRef.current?.focus();
    nameRef.current?.select();
  }, [loadLookups]);

  useEffect(() => {
    let active = true;
    void callBackground<string | null>({ type: "previous-capture", sourceUrl: ctx.url }).then(
      (date) => {
        if (active) setPrevious(date);
      },
      () => {
        if (active) setHistoryUnavailable(true);
      },
    );
    return () => {
      active = false;
    };
  }, [ctx.url]);

  const changeMode = (next: CaptureMode) => {
    drafts.current[mode] = content;
    editedRef.current = true;
    const draft = buildDraft(ctx, next, detailsRef.current);
    setContent(drafts.current[next] ?? draft.content);
    if (name === buildDraft(ctx, mode, detailsRef.current).name) setName(draft.name);
    modeRef.current = next;
    setMode(next);
    if (next === "article" && !noteOnlyTouched.current) setNoteOnly(true);
  };

  const submit = async () => {
    if (savePending.current || save.state === "saving" || save.state === "saved") {
      return;
    }
    if (!name.trim()) {
      setSave({ state: "error", message: "Give the note a name." });
      return;
    }
    setSave({ state: "saving" });
    savePending.current = true;
    try {
      const keepMedia = mode === "article" && saveImages;
      const saved = await callBackground<SaveResult>({
        type: "save",
        draft: {
          name: name.trim(),
          content: keepMedia ? content : withoutMedia(content, articleMedia, new Set()),
          media: keepMedia ? articleMedia : undefined,
          project: project[0] ?? null,
          tags,
          noteOnly,
          sourceUrl: ctx.url,
        },
      });
      setSave({ state: "saved", saved });
    } catch (err) {
      setSave({ state: "error", message: asCaptureError(err).message });
    } finally {
      savePending.current = false;
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submit();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape" && save.state !== "saving") {
      onClose();
    } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      void submit();
    }
  };

  const options = lookups.state === "ready" ? lookups : { projects: [], tags: [] };
  const saving = save.state === "saving";
  const rootClass = variant === "overlay" ? "nl-root nl-backdrop" : "nl-root nl-window";

  return (
    <div
      className={rootClass}
      onKeyDown={onKeyDown}
      onMouseDown={(e) => {
        if (
          variant === "overlay" &&
          e.target === e.currentTarget &&
          !dirty &&
          save.state !== "saving"
        ) {
          onClose();
        }
      }}
    >
      <div className="nl-card" role="dialog" aria-modal="true" aria-label="Save to Notes Again">
        <header className="nl-header">
          <div>
            <h2 className="nl-title">
              {ctx.mode === "selection" ? "Save selection" : "Save page"}
            </h2>
            <p className="nl-sub" title={ctx.url}>
              {ctx.url || "No URL available for this page"}
            </p>
          </div>
          <button
            type="button"
            className="nl-icon-button"
            aria-label="Close"
            onClick={onClose}
            disabled={saving}
          >
            ×
          </button>
        </header>

        {save.state === "saved" ? (
          <div className="nl-saved">
            <p className="nl-saved-title">Saved “{save.saved.name}”</p>
            {save.saved.mediaSaved > 0 && (
              <p className="nl-mode-hint">
                {save.saved.mediaSaved} image{save.saved.mediaSaved === 1 ? "" : "s"} saved with the
                note.
              </p>
            )}
            {save.saved.mediaFailed > 0 && (
              <p className="nl-mode-hint" role="status">
                {save.saved.mediaFailed} image{save.saved.mediaFailed === 1 ? "" : "s"} couldn’t be
                downloaded or attached; they stay as links or text. Allow image downloads in the
                extension options if the site blocks them.
              </p>
            )}
            <div className="nl-actions">
              <a
                className="nl-button nl-primary"
                href={save.saved.openUrl}
                target={save.saved.openUrl.startsWith("notesagain:") ? undefined : "_blank"}
                rel="noopener noreferrer"
              >
                Open in Notes Again
              </a>
              <button type="button" className="nl-button" onClick={onClose} autoFocus>
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={onSubmit}>
            <div className="nl-field">
              <label className="nl-label" htmlFor="nl-mode">
                Capture
              </label>
              <select
                id="nl-mode"
                className="nl-input"
                value={mode}
                onChange={(e) => changeMode(e.target.value as CaptureMode)}
                disabled={saving}
                aria-describedby="nl-mode-hint"
              >
                <option value="link">Link only</option>
                <option value="article" disabled={!ctx.article?.ok}>
                  Readable article
                </option>
                <option value="selection" disabled={!ctx.selection}>
                  Selection
                </option>
              </select>
              <p id="nl-mode-hint" className="nl-mode-hint">
                {mode === "article"
                  ? "Review the editable Markdown below. Images and diagrams can be saved with the note; video and other embeds become links."
                  : ctx.article?.ok
                    ? "Keep just the link, or choose Readable article to save the page text."
                    : (ctx.article?.reason ??
                      "Article extraction is unavailable here. You can still save the link.")}
              </p>
            </div>
            {previous && (
              <div className="nl-notice" role="status">
                <p>
                  This URL was saved from this browser before. Saving again creates a separate note;
                  nothing is overwritten.
                </p>
                <p className="nl-mode-hint">
                  Checks the last 500 captures for this server and token, not your whole library.
                </p>
              </div>
            )}
            {historyUnavailable && (
              <p className="nl-mode-hint" role="status">
                Recent-capture check unavailable. Saving will still create a new note.
              </p>
            )}
            {lookups.state === "error" && (
              <div className="nl-banner" role="alert">
                <p>{lookups.error.message}</p>
                <div className="nl-actions">
                  {lookups.error.kind !== "http" && (
                    <button
                      type="button"
                      className="nl-button"
                      onClick={() => void callBackground({ type: "open-options" })}
                    >
                      Open settings
                    </button>
                  )}
                  <button type="button" className="nl-button" onClick={() => void loadLookups()}>
                    Retry
                  </button>
                </div>
              </div>
            )}

            <div className="nl-field">
              <label className="nl-label" htmlFor="nl-name">
                Name
              </label>
              <input
                id="nl-name"
                ref={nameRef}
                className="nl-input"
                value={name}
                onChange={(e) => {
                  editedRef.current = true;
                  setName(e.target.value);
                }}
                disabled={saving}
              />
            </div>

            {mode === "article" && mediaCount > 0 && linksOnly && (
              <p className="nl-mode-hint">
                Notes Again is set to keep images as links to the original site.
              </p>
            )}

            {mode === "article" && !linksOnly && articleMedia.length > 0 && (
              <label className="nl-check">
                <input
                  type="checkbox"
                  checked={saveImages}
                  onChange={(e) => setSaveImages(e.target.checked)}
                  disabled={saving}
                />
                <span>
                  Save {mediaCount} image{mediaCount === 1 ? "" : "s"} and diagram
                  {mediaCount === 1 ? "" : "s"} with the note (shown as attachment links below)
                </span>
              </label>
            )}

            {mode === "article" && !linksOnly && saveImages && mediaCount > 0 && imagesBlocked && (
              <p className="nl-mode-hint" role="status">
                Image downloads aren’t allowed yet, so most sites’ images will stay as links.{" "}
                <button
                  type="button"
                  className="nl-link"
                  onClick={() => void callBackground({ type: "open-options" })}
                >
                  Allow them in settings
                </button>
                , then save.
              </p>
            )}

            <div className="nl-field">
              <label className="nl-label" htmlFor="nl-content">
                Markdown preview · editable
              </label>
              <textarea
                id="nl-content"
                className="nl-input nl-textarea"
                rows={mode === "link" ? 6 : 12}
                value={content}
                onChange={(e) => {
                  editedRef.current = true;
                  setContent(e.target.value);
                }}
                disabled={saving}
              />
            </div>

            <Combobox
              label="Project"
              options={options.projects}
              value={project}
              onChange={(next) => {
                projectTouched.current = true;
                setProject(next);
              }}
              placeholder="Choose or create a project"
            />
            <Combobox
              label="Tags"
              options={options.tags}
              value={tags}
              onChange={setTags}
              multiple
              placeholder="Add tags"
            />

            <label className="nl-check">
              <input
                type="checkbox"
                checked={noteOnly}
                onChange={(e) => {
                  noteOnlyTouched.current = true;
                  setNoteOnly(e.target.checked);
                }}
                disabled={saving}
              />
              <span>
                <span className="nl-check-title">Note only</span>
                <span className="nl-check-hint">
                  Save it as a plain note, without adding it to review.
                </span>
              </span>
            </label>

            {save.state === "error" && (
              <p className="nl-error" role="alert">
                {save.message}
              </p>
            )}

            <div className="nl-actions nl-footer">
              <span className="nl-hint">
                {navigator.platform.includes("Mac") ? "⌘" : "Ctrl"}+Enter to save
              </span>
              <button type="button" className="nl-button" onClick={onClose} disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="nl-button nl-primary" disabled={saving}>
                {saving ? "Saving…" : "Save note"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
