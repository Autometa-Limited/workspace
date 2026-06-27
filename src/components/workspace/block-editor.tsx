"use client";

import { useCallback, useMemo, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { resolvePageId, workspacePageHref } from "@/lib/utils/page-slug";
import { resolveMdHrefToPage } from "@/lib/utils/md-link-resolver";
import { looksLikeMarkdown } from "@/lib/utils/markdown-detect";
import { collectFigureItems } from "@/lib/utils/workspace-figures";
import type { MarkdownLinkCandidate } from "@/lib/utils/md-link-resolver";
import {
  useCreateBlockNote,
  BlockNoteViewEditor,
  FloatingComposerController,
  Thread,
  useThreads,
  SuggestionMenuController,
  FormattingToolbarController,
  FormattingToolbar,
  useBlockNoteEditor,
  useComponentsContext,
  getFormattingToolbarItems,
} from "@blocknote/react";
import type { ThreadData } from "@blocknote/core/comments";
import {
  useRoom,
  useStatus,
  useLostConnectionListener,
} from "@liveblocks/react";
import { getYjsProviderForRoom } from "@liveblocks/yjs";
import { BlockNoteView } from "@blocknote/shadcn";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useGlobalLoading } from "@/components/ui/global-loading-bar";
import type { Block, PartialBlock } from "@blocknote/core";
import {
  getDefaultSlashMenuItems,
  filterSuggestionItems,
} from "@blocknote/core/extensions";
import {
  CommentsExtension,
  YjsThreadStore,
  DefaultThreadStoreAuth,
} from "@blocknote/core/comments";
import * as Y from "yjs";
import "@blocknote/core/fonts/inter.css";
import "@blocknote/shadcn/style.css";
import "@/app/blocknote-notion.css";
import {
  updatePageContent,
  saveThreadsState,
  createPage,
  createDatabase,
  uploadWorkspaceFile,
} from "@/lib/actions/workspace";
import { registerPendingPageCreate } from "@/lib/workspace/pending-page-creates";
import {
  syncBlockThreadsForPage,
  type ThreadSnapshot,
} from "@/lib/actions/block-threads";
import { useTheme } from "next-themes";
import { mentionSchema, getMentionItems, getPageMentionItems } from "./mention";
import { multiColumnDropCursor } from "@blocknote/xl-multi-column";
import { computeAnchorFromSelection } from "@/lib/utils/comment-anchor";
import { debounce } from "@/lib/debounce";
import { DatabaseEmbedContext } from "./database-embed-block";
import {
  connectionBannerState,
  type RoomStatus,
} from "./connection-banner-state";
import { PageLinkContext } from "./page-link-block";
import { SyncedBlockContext } from "./synced-block";
import { FileText } from "@phosphor-icons/react/dist/csr/FileText";
import { Database } from "@phosphor-icons/react/dist/csr/Database";
import { Table } from "@phosphor-icons/react/dist/csr/Table";
import { Hash } from "@phosphor-icons/react/dist/csr/Hash";
import { TreeStructure } from "@phosphor-icons/react/dist/csr/TreeStructure";
import { ClipboardText } from "@phosphor-icons/react/dist/csr/ClipboardText";
import { ChartBar } from "@phosphor-icons/react/dist/csr/ChartBar";
import { Image as ImageIcon } from "@phosphor-icons/react/dist/csr/Image";
import { ChartLine } from "@phosphor-icons/react/dist/csr/ChartLine";
import { ChartPie } from "@phosphor-icons/react/dist/csr/ChartPie";
import { LinkSimple } from "@phosphor-icons/react/dist/csr/LinkSimple";
import { Link as LinkIcon } from "@phosphor-icons/react/dist/csr/Link";
import { Info } from "@phosphor-icons/react/dist/csr/Info";
import { Bookmark } from "@phosphor-icons/react/dist/csr/Bookmark";
import { VideoCamera } from "@phosphor-icons/react/dist/csr/VideoCamera";
import { CaretRight as CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import { CursorClick } from "@phosphor-icons/react/dist/csr/CursorClick";
import { MathOperations } from "@phosphor-icons/react/dist/csr/MathOperations";
import { SyncedBlockPickerDialog } from "./synced-block-picker-dialog";
import { ImagePickerDialog } from "./image-picker-dialog";
import { SyncedStatusDialog } from "./synced-status-dialog";
import { createSyncedBlockReference } from "@/lib/actions/synced-blocks";
import { BusyPill } from "@/components/ui/spinner";
import {
  createNotification,
  sendWorkspaceAlert,
} from "@/lib/workspace/notify";

// Default extra properties for a fresh database (the title property is added by
// createDatabase itself). Module-level so it's a stable reference and never
// re-allocates across renders. Used by both the inline and full-page /database
// slash commands.
const DB_DEFAULT_PROPERTIES = [
  {
    name: "Status",
    type: "status",
    options: {
      options: [
        { label: "Not started", color: "gray" },
        { label: "In Progress", color: "blue" },
        { label: "Done", color: "green" },
      ],
    },
  },
];

interface BlockEditorProps {
  pageId: string;
  initialContent?: unknown[];
  // Monotonic stamp from page.content_external_rev — bumped only by external
  // (MCP) content writes. When it exceeds the rev this Yjs room was last seeded
  // from, the editor force-reseeds from initialContent so an MCP edit wins over
  // a stale/cached room. Defaults to 0 (no external write → never reseeds).
  contentExternalRev?: number;
  initialThreadsState?: string | null;
  editable?: boolean;
  currentUserId?: string;
  currentUserName?: string;
  people?: { id: string; name: string }[];
  workspacePages?: { id: string; title: string; icon: string | null }[];
  showComments?: boolean;
  orgId?: string;
  orgSlug?: string;
  pageTitle?: string;
  onCommentRequest?: (
    selectedText: string,
    anchor?: import("@/lib/utils/comment-anchor").CommentAnchor,
  ) => void;
  // Override the default save target. Defaults to updatePageContent
  // (writes workspace_pages.content). Set to updatePageContentAfter on
  // a trailing editor so the two editors on a database-wrapper page
  // don't overwrite each other.
  onSave?: (
    pageId: string,
    content: unknown[],
  ) => Promise<boolean | "stale">;
  // Called whenever the set of pageMention pageIds in this editor changes.
  // Used by the parent to keep the sub-pages grid filter in sync with live
  // Liveblocks content before autosave reaches the DB.
  onMentionedPageIds?: (ids: Set<string>) => void;
  // Fired once after the editor finishes its first mount. The parent
  // hides the SSR StaticBlocksPreview on this signal so the editor's
  // own paragraphs take over without layout shift.
  onReady?: () => void;
  // Server-prefetched data for every databaseEmbed block in this editor's
  // content. Plumbed through DatabaseEmbedContext so DatabaseEmbedRenderer
  // can render the kanban / table immediately on first mount instead of
  // sitting behind a "Loading database..." spinner while it issues four
  // server-action round-trips. Keyed by databaseId.
  prefetchedEmbeds?: ReadonlyMap<
    string,
    {
      page: { id: string; title: string; icon: string | null };
      properties: unknown[];
      rows: unknown[];
      values: Record<string, Record<string, unknown>>;
      views: unknown[];
      templates?: unknown[];
    }
  >;
}

// Stable cursor / collaboration colour per user — derived from a string
// (user id, name, or fallback "anon") so the same person always gets the
// same colour in everyone else's view, but two distinct users almost
// always get distinct colours. 12 evenly-distributed hues; collisions are
// fine.
const COLLAB_COLORS = [
  "#E57373",
  "#F06292",
  "#BA68C8",
  "#9575CD",
  "#7986CB",
  "#64B5F6",
  "#4FC3F7",
  "#4DD0E1",
  "#4DB6AC",
  "#81C784",
  "#AED581",
  "#FFD54F",
];
function getCollaborationColor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return COLLAB_COLORS[Math.abs(h) % COLLAB_COLORS.length];
}

function toBlockNoteBlocks(content: unknown[]): PartialBlock[] {
  if (!content || content.length === 0) {
    return [{ type: "paragraph" }];
  }

  return content.map((block) => {
    const b = block as { type: string; text?: string };
    const text = b.text || "";

    switch (b.type) {
      case "heading_1":
        return {
          type: "heading" as const,
          props: { level: 1 as const },
          content: text,
        };
      case "heading_2":
        return {
          type: "heading" as const,
          props: { level: 2 as const },
          content: text,
        };
      case "heading_3":
        return {
          type: "heading" as const,
          props: { level: 3 as const },
          content: text,
        };
      case "paragraph":
        return { type: "paragraph" as const, content: text };
      case "bulleted_list_item":
        return { type: "bulletListItem" as const, content: text };
      case "numbered_list_item":
        return { type: "numberedListItem" as const, content: text };
      case "quote":
        return {
          type: "paragraph" as const,
          props: { backgroundColor: "gray" as const },
          content: text,
        };
      case "divider":
        return { type: "paragraph" as const, content: "---" };
      case "database_embed": {
        return {
          type: "databaseEmbed",
          props: { databaseId: text },
        } as any;
      }
      default:
        return { type: "paragraph" as const, content: text };
    }
  });
}

function fromBlockNoteBlocks(
  blocks: Block[],
): { type: string; text?: string }[] {
  const result: { type: string; text?: string }[] = [];
  for (const block of blocks) {
    // Handle custom blocks before switch
    if ((block.type as string) === "databaseEmbed") {
      const dbId = (block.props as { databaseId?: string })?.databaseId || "";
      result.push({ type: "database_embed", text: dbId });
      if (block.children?.length) {
        result.push(...fromBlockNoteBlocks(block.children));
      }
      continue;
    }
    const text = extractText(block);
    switch (block.type) {
      case "heading": {
        const level = (block.props as { level?: number })?.level || 1;
        result.push({ type: `heading_${level}`, text });
        break;
      }
      case "paragraph":
        if (text) result.push({ type: "paragraph", text });
        break;
      case "bulletListItem":
        result.push({ type: "bulleted_list_item", text });
        break;
      case "numberedListItem":
        result.push({ type: "numbered_list_item", text });
        break;
      case "checkListItem":
        result.push({ type: "bulleted_list_item", text });
        break;
      default:
        if (text) result.push({ type: "paragraph", text });
        break;
    }
    if (block.children && block.children.length > 0) {
      result.push(...fromBlockNoteBlocks(block.children));
    }
  }
  return result;
}

function extractText(block: Block): string {
  if (!block.content || !Array.isArray(block.content)) return "";
  return block.content
    .map((inline: any) => {
      if (typeof inline === "string") return inline;
      if (inline.type === "mention") return `@${inline.props?.userName || ""}`;
      if ("text" in inline) return inline.text;
      return "";
    })
    .join("");
}

/** Phase 3 dual-write helper: normalize a Date | string | number to ISO. */
function toIso(v: Date | string | number | null | undefined): string {
  if (!v) return new Date().toISOString();
  if (v instanceof Date) return v.toISOString();
  return new Date(v).toISOString();
}

interface ThreadAnchor {
  blockId: string;
  /** Character offset of the first marked character within the block's plain text. */
  startOffset: number;
  /** Exclusive end offset (i.e. start + length). */
  endOffset: number;
}

/**
 * Phase 3 dual-write helper: walk a BlockNote document JSON and return a
 * map of threadId → ThreadAnchor (block id + character offsets within that
 * block). BlockNote stores comment anchors as either inline-content nodes
 * typed `comment` (newer schema) or as styles on inline text (older
 * schema). The walker tries both shapes so the mirror works across
 * BlockNote versions without coupling to internal APIs.
 *
 * Offsets are character indices into the block's concatenated plain text.
 * They mirror Notion's `{block_id, start_offset, end_offset}` anchor
 * model so highlights remain meaningful at the database level even when
 * BlockNote isn't loaded (external readers, server-side renders, etc.).
 *
 * If the same thread is anchored in multiple inlines (rare — BlockNote
 * usually uses one contiguous mark) the recorded range covers the first
 * occurrence only; subsequent fragments are ignored.
 */
function collectThreadAnchors(
  blocks: unknown[],
  acc: Map<string, ThreadAnchor> = new Map(),
): Map<string, ThreadAnchor> {
  for (const raw of blocks) {
    const block = raw as {
      id?: string;
      content?: unknown;
      children?: unknown[];
    };
    if (!block || typeof block !== "object") continue;
    if (block.id && Array.isArray(block.content)) {
      let cursor = 0; // running character offset inside this block
      for (const inline of block.content) {
        const node = inline as {
          type?: string;
          text?: unknown;
          props?: { threadId?: string };
          styles?: { comment?: { threadId?: string } };
        };
        const tid =
          node?.props?.threadId ?? node?.styles?.comment?.threadId ?? null;
        const text = typeof node?.text === "string" ? node.text : "";
        const len = text.length;
        if (tid && !acc.has(tid)) {
          acc.set(tid, {
            blockId: block.id,
            startOffset: cursor,
            endOffset: cursor + len,
          });
        }
        cursor += len;
      }
    }
    if (Array.isArray(block.children)) {
      collectThreadAnchors(block.children, acc);
    }
  }
  return acc;
}

/** Comment button for the formatting toolbar */
function CommentToolbarButton({
  onCommentRequest,
}: {
  onCommentRequest: (
    text: string,
    anchor?: import("@/lib/utils/comment-anchor").CommentAnchor,
  ) => void;
}) {
  const editor = useBlockNoteEditor();
  const components = useComponentsContext();
  const Button = components?.FormattingToolbar.Button;
  const isMac =
    typeof navigator !== "undefined" &&
    /Mac|iPhone|iPad|iPod/.test(navigator.platform);
  const shortcut = isMac ? "⌘+J" : "Ctrl+J";

  const icon = (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  );

  const handleClick = () => {
    // Prefer the live DOM selection so we can capture a Notion-parity
    // {blockId, startOffset, endOffset} anchor alongside the text. Falls
    // back to BlockNote's getSelectedText when the selection can't be
    // resolved to a single block — the comment still gets created with
    // quoted_text only and uses substring matching.
    // Cap quoted_text generously rather than tightly: a single block can
    // hold ~10k words, and a user may select a large span of it. 200k chars
    // (~30k words) keeps us well inside Postgres text limits while no longer
    // truncating realistic large-block selections (the old 20k cap could
    // clip a long quote and break re-location).
    const QUOTE_CAP = 200_000;
    const captured = computeAnchorFromSelection();
    if (captured) {
      onCommentRequest(captured.text.slice(0, QUOTE_CAP), captured.anchor);
      return;
    }
    const sel = editor.getSelectedText();
    if (sel && sel.trim().length > 0) {
      onCommentRequest(sel.trim().slice(0, QUOTE_CAP));
    }
  };

  if (Button) {
    return (
      <Button
        label="Comment"
        mainTooltip="Comment"
        secondaryTooltip={shortcut}
        icon={icon}
        onClick={handleClick}
      />
    );
  }

  return (
    <button
      className="bn-button"
      title="Comment on selection (⌘J)"
      onClick={handleClick}
      style={{
        display: "flex",
        alignItems: "center",
        gap: "4px",
        padding: "2px 6px",
        fontSize: "13px",
        cursor: "pointer",
      }}
    >
      {icon}
    </button>
  );
}

/**
 * Custom threads sidebar that hides orphaned threads (the ones whose anchor
 * text was deleted from the document). The previous implementation watched
 * BlockNote's built-in <ThreadsSidebar> via MutationObserver and matched the
 * English string "Original content deleted" — brittle to i18n and to any
 * BlockNote upgrade that tweaks the wording.
 *
 * Data-driven approach: BlockNote's comment mark sets `data-orphan="true"`
 * on the inline `.bn-thread-mark` span when the underlying anchor is gone.
 * We treat any thread that has at least one non-orphan mark in the editor
 * DOM as "live", and skip the rest. Order matches first appearance in the
 * document (the same ordering BlockNote's `sort="position"` produced).
 */
function OrphanFilteredThreadsSidebar() {
  const editor = useBlockNoteEditor();
  const threads = useThreads();
  const [docVersion, setDocVersion] = useState(0);

  // Recompute the live-thread set whenever the document changes. We can't
  // memoise on `editor.document` directly because it's recomputed each call;
  // bumping a counter on every onChange is the cheapest stable trigger.
  //
  // Debounced: the bump drives a useMemo that does a full DOM scan
  // (querySelectorAll over thread marks). Firing it on every keystroke
  // re-scanned the document per character — the thread set only needs to
  // settle shortly after the user pauses, so 300ms keeps typing smooth
  // without a noticeable lag in the comments sidebar.
  useEffect(() => {
    if (!editor) return;
    const bump = debounce(() => setDocVersion((v) => v + 1), 300);
    const unsubscribe = editor.onChange(bump);
    // BlockNote's onChange registration may return void if the editor isn't
    // mounted yet; guard so the cleanup doesn't crash.
    return () => {
      bump.cancel();
      if (typeof unsubscribe === "function") unsubscribe();
    };
  }, [editor]);

  const liveThreads = useMemo(() => {
    void docVersion;
    if (!editor?.domElement || !threads) return [] as ThreadData[];

    const ordered: string[] = [];
    const seen = new Set<string>();
    editor.domElement
      .querySelectorAll<HTMLElement>(".bn-thread-mark[data-bn-thread-id]")
      .forEach((el) => {
        if (el.getAttribute("data-orphan") === "true") return;
        const id = el.getAttribute("data-bn-thread-id");
        if (!id || seen.has(id)) return;
        seen.add(id);
        ordered.push(id);
      });

    const result: ThreadData[] = [];
    for (const id of ordered) {
      const thread = threads.get(id);
      if (!thread) continue;
      if (thread.resolved) continue;
      if (thread.deletedAt) continue;
      result.push(thread);
    }
    return result;
  }, [editor, threads, docVersion]);

  // No open threads → render nothing. Otherwise the empty sidebar shows as a
  // stray white 320px box (with a left border) next to the editor on pages that
  // use the comments layout (e.g. database rows) — it reads as a glitch. When a
  // comment is added the sidebar appears; the editor simply uses the full width
  // until then.
  if (liveThreads.length === 0) return null;

  return (
    <div className="bn-threads-sidebar w-full md:w-[320px] shrink-0 border-t md:border-t-0 md:border-l overflow-y-auto md:max-h-[calc(100vh-200px)] p-2">
      {liveThreads.map((thread) => (
        <Thread key={thread.id} thread={thread} />
      ))}
    </div>
  );
}

// Tiny retry-with-linear-backoff for fire-and-forget side effects (mention
// notifications, etc.) where transient network blips shouldn't drop the
// signal. Throws the last error if every attempt fails so the caller can
// decide whether to surface it.
async function retryAsync<T>(
  fn: () => Promise<T>,
  {
    attempts = 3,
    baseDelayMs = 500,
  }: { attempts?: number; baseDelayMs?: number } = {},
): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (i < attempts - 1) {
        await new Promise((r) => setTimeout(r, baseDelayMs * (i + 1)));
      }
    }
  }
  throw lastErr;
}

// Liveblocks room status states we treat as "actively unhealthy" for the
// banner. `initial` is the brief pre-handshake window — we don't surface it
// because it'd flash on every fresh page load. Everything else means the
// editor is either disconnected or trying to recover.
function ConnectionBanner({
  status,
  syncTimedOut,
  graceElapsed,
}: {
  status: RoomStatus;
  syncTimedOut: boolean;
  graceElapsed: boolean;
}) {
  // Decision logic lives in connection-banner-state.ts (pure + unit-tested).
  const state = connectionBannerState(status, syncTimedOut, graceElapsed);
  if (!state) return null;
  const { message, isHardError } = state;

  return (
    <div
      role="status"
      className={cn(
        "px-3 py-1.5 text-xs font-medium border-b flex items-center justify-between",
        isHardError
          ? "bg-destructive/10 text-destructive border-destructive/30"
          : "bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-900",
      )}
    >
      <span>{message}</span>
      {isHardError && (
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="underline hover:no-underline ml-3"
        >
          Reload page
        </button>
      )}
    </div>
  );
}

export function BlockEditor({
  pageId,
  initialContent,
  contentExternalRev = 0,
  initialThreadsState,
  editable = true,
  currentUserId,
  currentUserName,
  people,
  workspacePages,
  showComments,
  orgId,
  orgSlug,
  pageTitle,
  onCommentRequest,
  onSave,
  onMentionedPageIds,
  onReady,
  prefetchedEmbeds,
}: BlockEditorProps) {
  const persist = onSave ?? updatePageContent;
  const { resolvedTheme } = useTheme();
  const router = useRouter();
  const globalLoading = useGlobalLoading();
  // Label for the floating busy pill shown during a slash-command insert that
  // hits the server before its block appears (e.g. creating a database). null =
  // nothing in flight. The top loading bar is too subtle for a deliberate
  // insert, so we show a centered spinner + climbing % for reassurance.
  const [slashBusy, setSlashBusy] = useState<string | null>(null);
  const ydocRef = useRef<Y.Doc | null>(null);
  const saveTimerRef = useRef<NodeJS.Timeout | null>(null);
  // Separate from saveTimerRef (which the Yjs threads-save effect owns) so
  // the keystroke debounce and the threads-state debounce don't clobber
  // each other's timers.
  const changeTimerRef = useRef<NodeJS.Timeout | null>(null);
  const seededRef = useRef(false);
  // Separate from seededRef (which is the threads-state guard) so the
  // two seed effects don't accidentally lock each other out — both used
  // to share seededRef and whichever fired first prevented the other
  // from running.
  const contentSeededRef = useRef(false);
  // Tracks whether the last save attempt failed. Used to dedupe error
  // toasts (we don't want one toast per keystroke on a sustained outage)
  // and to know when to dismiss the sticky error toast on recovery.
  const lastSaveFailedRef = useRef(false);
  // Latest handleSave reference exposed to the error toast's Retry action.
  // Without this ref the toast action would close over the original
  // handleSave at toast-creation time, which is fine functionally but
  // brittle if the callback ever depends on changing state.
  const handleSaveRef = useRef<() => Promise<void>>(undefined);
  // Editor instance held in a ref so the Yjs threads-save handler (Phase 3
  // dual-write) can read the current document without re-running the effect
  // every render.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const editorRef = useRef<any>(null);

  // Liveblocks room — every BlockEditor call site is wrapped in a
  // <CollaborativeRoom> so this hook is always safe. The Yjs document
  // backing this room is shared across every user currently viewing the
  // page, giving us conflict-free concurrent editing for free (CRDT
  // semantics — two people typing in the same paragraph just merge).
  const room = useRoom();
  const yProvider = useMemo(() => getYjsProviderForRoom(room), [room]);
  const ydoc = useMemo(() => yProvider.getYDoc(), [yProvider]);
  const threadsMap = useMemo(() => ydoc.getMap("threads"), [ydoc]);
  const [providerSynced, setProviderSynced] = useState(false);

  useEffect(() => {
    const handler = (synced: boolean) => setProviderSynced(synced);
    yProvider.on("sync", handler);
    if (yProvider.synced) setProviderSynced(true);
    return () => {
      yProvider.off("sync", handler);
    };
  }, [yProvider]);

  // Mirror providerSynced into a ref so the debounced autosave can read the
  // current value at FIRE time without being recreated on every sync toggle.
  const providerSyncedRef = useRef(false);
  useEffect(() => {
    providerSyncedRef.current = providerSynced;
  }, [providerSynced]);

  // Connection-aware banner state. `useStatus` reflects the underlying
  // websocket; `syncTimedOut` covers the case where the socket connects
  // but the Yjs sync handshake stalls (rare, but the user-visible symptom
  // — empty editor on a populated page — is the same as a full outage,
  // so we surface a banner either way).
  const status = useStatus() as RoomStatus;
  const [syncTimedOut, setSyncTimedOut] = useState(false);
  // Grace window: a fresh page load / breadcrumb navigation always passes
  // through "connecting" for ~1-2 s on a healthy room (longer from
  // Pakistan ↔ Liveblocks ~300 ms RTT). Surfacing the banner inside that
  // window made every navigation flash a yellow "Connecting…" stripe and
  // looked broken even when the handshake was fine. Hold the banner back
  // for the first 3 s — slow / actually-broken connections still show it
  // (any handshake taking >3 s genuinely deserves user attention), but
  // fast ones never paint.
  const [connectGraceElapsed, setConnectGraceElapsed] = useState(false);

  // Synced-block picker state. The pending block ref captures the
  // editor block the cursor was on at the time the user opened the
  // picker, so the resulting reference inserts at that position even
  // if the dialog blurs the editor. The actual insertion handler is
  // defined further down — it depends on `editor`, which isn't
  // declared until useCreateBlockNote below.
  const [syncedDialogOpen, setSyncedDialogOpen] = useState(false);
  const [imagePickerOpen, setImagePickerOpen] = useState(false);
  // Cursor block captured when "/" -> "Reference image" is chosen, so the
  // picked image inserts where the slash was typed (focus leaves the editor
  // while the dialog is open).
  const pendingImageInsertBlockRef = useRef<unknown>(null);
  const pendingSyncedInsertBlockRef = useRef<unknown>(null);

  // Read-only "Synced status" panel: per-page summary of what this
  // page borrows from elsewhere and what others borrow from it.
  const [syncedStatusOpen, setSyncedStatusOpen] = useState(false);

  useEffect(() => {
    if (providerSynced) {
      setSyncTimedOut(false);
      return;
    }
    // Only surface "Slow connection…" if the sync is genuinely stuck — not for
    // the transient stalls that happen from Pakistan ↔ Liveblocks (~300ms RTT)
    // when a heartbeat queues behind an auth re-fetch on session rotation. The
    // SDK reconnects under the hood and edits still persist to Supabase, so a
    // sub-30s stall is noise (matches lostConnectionTimeout = 30s). Reset and
    // restart per room so navigation doesn't carry a stale timer.
    setSyncTimedOut(false);
    const t = setTimeout(() => setSyncTimedOut(true), 30_000);
    return () => clearTimeout(t);
  }, [providerSynced, room]);

  // Once the editor has been mounted for 3 s, allow the connecting
  // banner to surface. Reset (via dependency on `room`) when the user
  // navigates between pages — each room is a fresh handshake.
  useEffect(() => {
    setConnectGraceElapsed(false);
    const t = setTimeout(() => setConnectGraceElapsed(true), 3_000);
    return () => clearTimeout(t);
  }, [room]);

  // Toast on lost / restored / failed reconnects so the user gets a
  // notification even when their cursor isn't on the banner.
  useLostConnectionListener((event) => {
    if (event === "lost") {
      toast.warning("Connection lost. Trying to reconnect…");
    } else if (event === "restored") {
      toast.success("Connection restored");
    } else if (event === "failed") {
      toast.error("Could not reconnect. Please refresh the page.");
    }
  });

  ydocRef.current = ydoc;

  const blocks = useMemo(() => {
    if (!initialContent || !Array.isArray(initialContent)) {
      return [{ type: "paragraph" as const }];
    }
    // Historically, imported content mixed two shapes in the same array:
    //   1. Native BlockNote: { type, content: [{ text, type: "text", styles }] }
    //   2. Simple imported:  { type, text: "..." }
    // The previous all-or-nothing branch passed mixed arrays straight to
    // BlockNote, which silently dropped the simple-shape blocks (their text
    // lived in `text` not `content`), making the page look empty.
    // Fix: normalize block-by-block. Any block that has a string `text` field
    // and no `content` array is converted via the simple-shape converter.
    const normalized: PartialBlock[] = [];
    for (const raw of initialContent) {
      const block = raw as Record<string, unknown>;
      if (!block || typeof block !== "object") continue;

      // Non-canonical heading types ("heading1" / "h2" / "header3") — common in
      // MCP/LLM-written content. BlockNote's schema has one "heading" block with
      // a `level` prop; an unknown type like "heading1" throws "Error creating
      // document from blocks" and blanks the WHOLE page (the reported "MCP
      // content shows in SSR but not on the editor" bug). Rewrite to the
      // canonical shape so existing content renders without a data migration.
      const headingAlias =
        typeof block.type === "string"
          ? /^(?:heading|h|header)[\s_-]*([123])$/i.exec(block.type)
          : null;
      if (headingAlias) {
        const bprops = (
          block.props && typeof block.props === "object" ? block.props : {}
        ) as Record<string, unknown>;
        normalized.push({
          ...(block as object),
          type: "heading",
          props: { ...bprops, level: Number(headingAlias[1]) },
        } as unknown as PartialBlock);
        continue;
      }

      // Legacy `pageLink` block (68+ instances in production from earlier
      // imports). The block type was never registered with mentionSchema
      // so BlockNote rejects the whole document. Convert to a paragraph
      // wrapping a pageMention inline — semantically equivalent, uses an
      // already-registered inline content type. Title/icon resolved from
      // workspacePages prop when available; falls back to empty so the
      // pageMention component shows its default 📄 affordance.
      if (block.type === "pageLink") {
        const props = (block.props ?? {}) as Record<string, unknown>;
        const pageId = (props.pageId as string) ?? "";
        const linked = workspacePages?.find((p) => p.id === pageId);
        normalized.push({
          type: "paragraph",
          content: [
            {
              type: "pageMention",
              props: {
                pageId,
                pageTitle: linked?.title ?? "",
                pageIcon: linked?.icon ?? "",
              },
            },
          ],
        } as unknown as PartialBlock);
        continue;
      }

      // Custom blocks registered with mentionSchema have `content: "none"`
      // and therefore omit the `content` field in their stored JSON. We
      // must pass them through unmodified — converting them to paragraph
      // (the previous fallback) is what was breaking embedded databases,
      // callouts, PDFs, and bookmarks on existing pages.
      // Every custom block registered with mentionSchema that uses
      // `content: "none"`. Any registered type missing here is silently
      // degraded to an empty paragraph (data loss), so this MUST list them
      // all — keep it in sync when adding a no-content block to the schema.
      const knownNoContentTypes = new Set([
        "databaseEmbed",
        "callout",
        "pdfEmbed",
        "webBookmark",
        "syncedBlock",
        "embed",
        "breadcrumb",
        "actionButton",
        "equation",
        "numberChart",
        "tableOfContents",
        "formBlock",
        "barChart",
        "lineChart",
        "donutChart",
        "linkedView",
      ]);
      if (
        typeof block.type === "string" &&
        knownNoContentTypes.has(block.type)
      ) {
        normalized.push(block as PartialBlock);
        continue;
      }

      const hasContentArray = Array.isArray(block.content);
      const hasTextField = typeof block.text === "string";
      if (hasContentArray) {
        // Native BlockNote block — pass through.
        normalized.push(block as PartialBlock);
      } else if (hasTextField) {
        // Simple-shape block — convert via the import mapper.
        const [converted] = toBlockNoteBlocks([block]);
        if (converted) normalized.push(converted);
      } else if (block.type === "divider") {
        // BlockNote has no native divider — map to a horizontal rule paragraph.
        const [converted] = toBlockNoteBlocks([
          { type: "divider", text: "" } as { type: string; text: string },
        ]);
        if (converted) normalized.push(converted);
      } else {
        // Truly unknown structural block. Earlier versions of this code
        // passed unknown blocks through hoping BlockNote would ignore
        // them, but unrecognized types throw "Error creating document
        // from blocks" and the whole page fails to render. Degrade to
        // an empty paragraph so the rest of the document still loads.
        // pageLink (handled above) was the only known offender.
        if (process.env.NODE_ENV !== "production") {
          // eslint-disable-next-line no-console
          console.warn(
            "[BlockEditor] dropping unrenderable block type",
            block.type,
            block,
          );
        }
        normalized.push({ type: "paragraph" as const } as PartialBlock);
      }
    }
    if (normalized.length === 0) {
      return [{ type: "paragraph" as const }];
    }
    return normalized;
  }, [initialContent, workspacePages]);

  // First-time seed of the Liveblocks Yjs doc with this page's saved
  // content + threads. Notion-style: the Y.Doc is the canonical store
  // once a room is alive; on cold start the room is empty and we
  // populate it from the server-rendered initialContent + persisted
  // threads_state. Subsequent users join the populated room and skip
  // seeding entirely.
  //
  // Race: if two users open a brand-new page within the same ~100 ms
  // window, both might try to seed. Yjs's CRDT merge handles this
  // safely (worst case: duplicate paragraphs, instantly visible and
  // user-fixable). The `seededRef` guard prevents the same client from
  // double-seeding across re-renders.
  useEffect(() => {
    if (!providerSynced) return;
    if (seededRef.current) return;

    // Seed threads only when no thread has been authored yet (size 0
    // is the safe heuristic — populated rooms always have at least the
    // map metadata once anything has been written).
    //
    // Y.applyUpdate fires Yjs observers synchronously, which the
    // Liveblocks/BlockNote bindings translate into React state
    // updates. Running that during the useEffect commit phase
    // triggers React's "flushSync was called from inside a lifecycle
    // method" warning — by the time we get here the render that
    // mounted us hasn't fully settled. queueMicrotask defers the
    // apply until after the current React work yields, so the
    // observer-driven updates run as a fresh scheduling round.
    if (initialThreadsState && threadsMap.size === 0) {
      const seedValue = initialThreadsState;
      queueMicrotask(() => {
        try {
          let bytes: Uint8Array;
          if (seedValue.startsWith("\\x")) {
            const hex = seedValue.slice(2);
            bytes = new Uint8Array(
              hex.match(/.{1,2}/g)!.map((b) => parseInt(b, 16)),
            );
          } else {
            bytes = Uint8Array.from(atob(seedValue), (c) => c.charCodeAt(0));
          }
          Y.applyUpdate(ydoc, bytes);
        } catch (e) {
          console.error("Failed to load threads state:", e);
        }
      });
    }

    seededRef.current = true;
  }, [providerSynced, initialThreadsState, threadsMap, ydoc]);

  // Save Yjs state to Supabase when threads change
  useEffect(() => {
    const handler = () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        const state = Y.encodeStateAsUpdate(ydoc);
        const base64 = btoa(String.fromCharCode(...state));
        saveThreadsState(pageId, base64);

        // Phase 3 dual-write: snapshot thread metadata + thread→block map
        // and post to syncBlockThreadsForPage. Yjs is still authoritative
        // for now — block_comments mirror lets Phase 4 read-switch make
        // them canonical without touching the editor wire format.
        try {
          const threadIdToAnchor = collectThreadAnchors(
            (editorRef.current as { document?: unknown[] })?.document ?? [],
          );
          const threadsRaw = threadsMap.toJSON() as Record<string, unknown>;
          const snapshot: ThreadSnapshot[] = [];
          for (const [tid, raw] of Object.entries(threadsRaw)) {
            const t = raw as {
              comments?: Array<{
                id: string;
                userId: string;
                body?: unknown;
                createdAt?: string | Date;
                updatedAt?: string | Date;
                deletedAt?: string | Date | null;
              }>;
              resolved?: boolean;
              resolvedBy?: string;
              resolvedUpdatedAt?: string | Date;
              deletedAt?: string | Date | null;
            };
            const comments = (t.comments ?? []).map((c) => ({
              id: c.id,
              userId: c.userId,
              body: c.body ?? "",
              createdAt: toIso(c.createdAt),
              updatedAt: toIso(c.updatedAt),
              deletedAt: c.deletedAt ? toIso(c.deletedAt) : null,
            }));
            const anchor = threadIdToAnchor.get(tid) ?? null;
            snapshot.push({
              id: tid,
              blockId: anchor?.blockId ?? null,
              startOffset: anchor?.startOffset ?? null,
              endOffset: anchor?.endOffset ?? null,
              resolved: !!t.resolved,
              resolvedBy: t.resolvedBy ?? null,
              resolvedAt: t.resolvedUpdatedAt
                ? toIso(t.resolvedUpdatedAt)
                : null,
              comments,
              deletedAt: t.deletedAt ? toIso(t.deletedAt) : null,
            });
          }
          if (snapshot.length > 0) {
            void syncBlockThreadsForPage(pageId, snapshot);
          }
        } catch (e) {
          console.error("[dual-write] thread snapshot failed:", e);
        }
      }, 2000);
    };

    ydoc.on("update", handler);
    return () => {
      ydoc.off("update", handler);
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [ydoc, pageId, threadsMap]);

  // Build comments extension
  const commentsExtension = useMemo(() => {
    if (!currentUserId || !showComments) return undefined;

    const peopleMap = new Map((people || []).map((p) => [p.id, p]));

    return CommentsExtension({
      threadStore: new YjsThreadStore(
        currentUserId,
        threadsMap,
        new DefaultThreadStoreAuth(currentUserId, "editor"),
      ),
      resolveUsers: async (userIds: string[]) => {
        return userIds.map((id) => {
          const person = peopleMap.get(id);
          return {
            id,
            username: person?.name || "Unknown",
            avatarUrl: `https://ui-avatars.com/api/?name=${encodeURIComponent(person?.name || "U")}&background=random&size=32`,
          };
        });
      },
    });
  }, [currentUserId, showComments, threadsMap, people]);

  // BlockNote's collaboration mode binds the editor's document to a Yjs
  // XmlFragment shared via Liveblocks. When two users edit, every
  // keystroke flows through Yjs's CRDT merge — concurrent edits never
  // overwrite each other. `initialContent` is *ignored* once
  // collaboration is set, so we seed the fragment manually below
  // (after sync) for first-time pages.
  const editor = useCreateBlockNote({
    schema: mentionSchema,
    extensions: commentsExtension ? [commentsExtension] : undefined,
    dropCursor: multiColumnDropCursor,
    collaboration: {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      provider: yProvider as any,
      fragment: ydoc.getXmlFragment("document-store"),
      user: {
        name: currentUserName || "Anonymous",
        color: getCollaborationColor(
          currentUserId || currentUserName || "anon",
        ),
      },
    },
    uploadFile: async (file: File) => {
      // All files — including .md — go through the regular upload
      // pipeline as attachments. BlockNote renders a file block with
      // the file name; clicking it opens / downloads the raw file
      // from Supabase Storage. Earlier behaviour parsed .md content
      // inline at drop time, but that meant users couldn't keep the
      // .md as a downloadable attachment alongside the page (e.g.
      // shipping a script + the source markdown). Treating .md as
      // just-another-file restores that flexibility — the bulk
      // markdown import flow (importMarkdownDialog) is still
      // available for users who do want the content inlined.
      // Guard the storage bucket's 50 MB ceiling up front with a clear
      // message, instead of letting the server action reject it and leaving
      // the block stuck on "Loading…".
      const MAX_UPLOAD = 50 * 1024 * 1024;
      if (file.size > MAX_UPLOAD) {
        toast.error("File too large", {
          id: "upload-too-large",
          description: "The maximum upload size is 50 MB.",
        });
        throw new Error("File too large");
      }
      const formData = new FormData();
      formData.append("file", file);
      formData.append("pageId", pageId);
      let result: Awaited<ReturnType<typeof uploadWorkspaceFile>>;
      try {
        result = await uploadWorkspaceFile(formData);
      } catch (err) {
        console.error("[block-editor] upload threw:", err);
        toast.error("Couldn't upload the file", {
          id: "upload-failed",
          description: "Please try again.",
        });
        throw err;
      }
      if (!result?.url) {
        toast.error("Couldn't upload the file", {
          id: "upload-failed",
          description: "The file didn't save. Please try again.",
        });
        throw new Error("Upload failed");
      }
      // BlockNote applies the returned URL to the file/image block in the
      // same task that consumes our return value. The regular onChange
      // path will then debounce and save 1s later — but if the user
      // navigates away before that fires, the URL is lost. Schedule a
      // single deterministic save after BlockNote has had a chance to
      // commit the URL to the block. Goes through handleSaveRef so the
      // toast/retry path covers upload saves too.
      setTimeout(() => {
        void handleSaveRef.current?.();
      }, 250);
      return result.url;
    },
  });

  // When the synced-block picker resolves, drop a syncedBlock at the
  // captured cursor position with the original's id in props. The
  // save → sync layer copies the prop into
  // workspace_blocks.synced_from_block_id at next persist; on next
  // read the SyncedBlock component renders the live source preview.
  const handleSyncedSelected = useCallback(
    (originalBlockId: string) => {
      const target = pendingSyncedInsertBlockRef.current;
      pendingSyncedInsertBlockRef.current = null;
      if (!target) return;
      // Background server-side insert keeps the FK column populated
      // even if the BlockNote save path is delayed (e.g. user closes
      // the tab before debounce flushes). The editor's local insert
      // below produces the canonical visible block.
      void createSyncedBlockReference(originalBlockId, pageId).catch(() => {
        /* sync layer will catch it on next save */
      });
      editor.insertBlocks(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        [
          {
            type: "syncedBlock" as any,
            props: { syncedFromBlockId: originalBlockId },
          },
        ],
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        target as any,
        "after",
      );
    },
    [editor, pageId],
  );
  // Insert a referenced image as a normal image block at the captured slash
  // anchor. The URL is an existing workspace-files public URL, so this reuses
  // the same stored file (no re-upload, no extra storage).
  const handleImageReferenceSelected = useCallback(
    (url: string, name: string) => {
      const target =
        pendingImageInsertBlockRef.current ??
        editor.getTextCursorPosition().block;
      pendingImageInsertBlockRef.current = null;
      editor.insertBlocks(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        [{ type: "image", props: { url, name } }] as any,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        target as any,
        "after",
      );
      // Persist after BlockNote commits the new block.
      setTimeout(() => void handleSaveRef.current?.(), 250);
    },
    [editor],
  );
  useEffect(() => {
    if (!providerSynced) return;
    if (contentSeededRef.current) return;
    if (!blocks || blocks.length === 0) return;

    const fragment = ydoc.getXmlFragment("document-store");
    const blocksHaveRealText = blocks.some((b) => {
      const c = (b as { content?: unknown }).content;
      return Array.isArray(c) && c.length > 0;
    });

    // Revision this room was last seeded from (stored inside the Yjs doc so it
    // travels with the room AND its IndexedDB cache).
    const meta = ydoc.getMap("meta");
    const seenRev = Number(meta.get("seen_external_rev") ?? 0);

    // Case C: an external (MCP) write bumped page.content_external_rev past the
    // rev this room was last seeded from. The room holds STALE content (Case A
    // won't fire — fragment isn't empty; Case B won't fire if that stale doc
    // has real text), so force-replace it with the fresh server blocks and
    // record the rev we adopted. This is what makes an MCP edit win over a
    // stale or IndexedDB-cached Yjs room on a warm reload — a server-side room
    // flush alone can't evict the client cache. Acts only when the room has
    // content AND the server is provably newer, so it never clobbers live
    // unsynced edits on a normally-collaborated page (rev unchanged there).
    if (fragment.length > 0 && contentExternalRev > seenRev) {
      const t = setTimeout(() => {
        if (contentSeededRef.current) return;
        contentSeededRef.current = true;
        try {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (editor as any).replaceBlocks(editor.document, blocks);
          meta.set("seen_external_rev", contentExternalRev);
        } catch (e) {
          console.error("[collab] external-rev reseed failed:", e);
        }
      }, 150);
      return () => clearTimeout(t);
    }

    // Case A: cold-start room — seed immediately on next tick so the
    // BlockNote collaboration plugin has attached.
    if (fragment.length === 0) {
      const t = setTimeout(() => {
        if (contentSeededRef.current) return;
        contentSeededRef.current = true;
        try {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (editor as any).replaceBlocks(editor.document, blocks);
          meta.set("seen_external_rev", contentExternalRev);
        } catch (e) {
          console.error("[collab] cold-start seed failed:", e);
        }
      }, 100);
      return () => clearTimeout(t);
    }

    // Case B: degenerate-stuck room — recovery path. Only run when the
    // server-side initialContent has real text (otherwise there's
    // nothing to recover). Wait long enough that healthy rooms have
    // fully synced and we won't false-trigger on an in-flight peer
    // edit.
    if (!blocksHaveRealText) return;

    const t = setTimeout(() => {
      if (contentSeededRef.current) return;
      const editorDoc = (editor as unknown as { document?: unknown[] })
        .document;
      if (!Array.isArray(editorDoc) || editorDoc.length === 0) return;

      const docHasText = editorDoc.some((b) => {
        const c = (b as { content?: unknown }).content;
        return Array.isArray(c) && c.length > 0;
      });
      // After 2s of settled sync, editor still has zero inline text.
      // That's only possible on a genuinely stuck room.
      if (docHasText) return;

      contentSeededRef.current = true;
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (editor as any).replaceBlocks(editor.document, blocks);
        meta.set("seen_external_rev", contentExternalRev);
      } catch (e) {
        console.error("[collab] stuck-room recovery seed failed:", e);
      }
    }, 2000);
    return () => clearTimeout(t);
  }, [providerSynced, blocks, editor, ydoc, contentExternalRev]);

  // Keep ref in sync — the Yjs threads-save effect uses this to snapshot
  // editor.document without forcing a re-run on every editor instance change.
  editorRef.current = editor;

  const handleSave = useCallback(async () => {
    // Save native BlockNote JSON format to preserve all block types (images, files, etc.)
    try {
      const ok = await persist(pageId, editor.document as Block[]);
      if (ok === "stale") {
        // The server intentionally blocked this save: this (likely older)
        // tab's payload would have erased page references / content that
        // still exist — a stale-tab stomp. Data is safe, but THIS tab's
        // edit did NOT apply. Warn (amber) so the user refreshes to load
        // the current version instead of silently losing their change.
        toast.warning("Changes from an older tab weren't saved", {
          id: "page-stale-blocked",
          description:
            "This page was updated elsewhere. Refresh to load the latest version before editing.",
        });
        return;
      }
      if (!ok) {
        if (!lastSaveFailedRef.current) {
          lastSaveFailedRef.current = true;
          toast.error("Couldn't save changes", {
            id: "page-save-failed",
            description:
              "Some recent edits may not be on the server yet. We'll keep trying as you type.",
            action: {
              label: "Retry",
              onClick: () => {
                void handleSaveRef.current?.();
              },
            },
          });
        }
        return;
      }
      if (lastSaveFailedRef.current) {
        lastSaveFailedRef.current = false;
        toast.dismiss("page-save-failed");
      }
    } catch (err) {
      console.error("[BlockEditor] save threw:", err);
      if (!lastSaveFailedRef.current) {
        lastSaveFailedRef.current = true;
        toast.error("Save failed", {
          id: "page-save-failed",
          description:
            "Network or server error. We'll keep trying as you type.",
          action: {
            label: "Retry",
            onClick: () => {
              void handleSaveRef.current?.();
            },
          },
        });
      }
    }
  }, [editor, pageId, persist]);

  handleSaveRef.current = handleSave;

  const handleChange = useCallback(() => {
    if (changeTimerRef.current) clearTimeout(changeTimerRef.current);
    // Don't persist until the Yjs room has finished its initial sync.
    // BlockNote fires onChange repeatedly DURING hydration while the document
    // is still being seeded from the room; saving then sends a partial doc
    // (missing pageLink / databaseEmbed references that still exist in the DB),
    // which the server's stale-stomp guard rejects — surfacing the recurring
    // "Changes from an older tab weren't saved" toast on a perfectly normal
    // page open. Wait for sync, re-checking every 500ms, then save. The 10s
    // cap is a backstop: on a genuinely stuck room we still attempt the save
    // (the server guard protects the data) rather than loop forever.
    let waited = 0;
    const fire = () => {
      if (!providerSyncedRef.current && waited < 10_000) {
        waited += 500;
        changeTimerRef.current = setTimeout(fire, 500);
        return;
      }
      void handleSave();
    };
    changeTimerRef.current = setTimeout(fire, 1000);
  }, [handleSave]);

  // Flush the pending debounced save on unmount. The 1s change debounce
  // means a just-made edit (e.g. a /page link inserted right before the
  // user navigates INTO the new page) is still pending when this editor
  // unmounts. Merely clearing the timer DROPPED that save — the page row
  // was created on its own channel but the body pageMention never persisted,
  // so the link "vanished on refresh" (reported 2026-06-04). Fire the save
  // best-effort: a server action, once dispatched, completes server-side
  // regardless of this component tearing down. handleSaveRef holds the
  // latest closure (this effect runs once with empty deps).
  useEffect(() => {
    return () => {
      if (changeTimerRef.current) {
        clearTimeout(changeTimerRef.current);
        changeTimerRef.current = null;
        void handleSaveRef.current?.();
      }
    };
  }, []);
  useEffect(() => {
    const dom = editor?.domElement;
    if (!dom || !editor) return;
    const PAGE_ID_RE = /([a-f0-9]{32})(?:[^a-f0-9]|$)/i;
    const expandUuid = (compact: string) =>
      `${compact.slice(0, 8)}-${compact.slice(8, 12)}-${compact.slice(12, 16)}-${compact.slice(16, 20)}-${compact.slice(20, 32)}`;

    const isInside = (e: DragEvent) => {
      const target = e.target;
      return target instanceof Node && dom.contains(target);
    };

    const onDragOver = (e: DragEvent) => {
      if (!isInside(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    };

    const onDrop = (e: DragEvent) => {
      if (!isInside(e)) return;
      e.preventDefault();
      e.stopImmediatePropagation();

      const dt = e.dataTransfer;
      if (!dt) return;
      const url = dt.getData("text/uri-list") || dt.getData("text/plain") || "";
      if (!url.includes("/workspace/")) return;
      const match = url.match(PAGE_ID_RE);
      if (!match) return;
      const pageUuid = expandUuid(match[1].toLowerCase());
      const findTargetBlockId = (start: EventTarget | null): string | null => {
        let el =
          start instanceof Element
            ? start
            : start instanceof Node
              ? start.parentElement
              : null;
        while (el) {
          const id = el.getAttribute?.("data-id");
          if (id) return id;
          el = el.parentElement;
        }
        return null;
      };
      try {
        const blocks = editor.document;
        const tail = blocks[blocks.length - 1];
        const targetBlockId = findTargetBlockId(e.target) ?? tail.id;
        editor.insertBlocks(
          [
            {
              type: "paragraph",
              content: [
                {
                  type: "pageMention",
                  props: {
                    pageId: pageUuid,
                    pageTitle: "",
                    pageIcon: "",
                  },
                },
              ],
            } as never,
          ],
          targetBlockId,
          "after",
        );
      } catch (err) {
        console.warn("[block-editor] pageMention drop insert failed:", err);
      }
    };
    window.addEventListener("drop", onDrop, true);
    window.addEventListener("dragover", onDragOver, true);
    document.addEventListener("drop", onDrop, true);
    document.addEventListener("dragover", onDragOver, true);
    dom.addEventListener("drop", onDrop, true);
    dom.addEventListener("dragover", onDragOver, true);
    return () => {
      window.removeEventListener("drop", onDrop, true);
      window.removeEventListener("dragover", onDragOver, true);
      document.removeEventListener("drop", onDrop, true);
      document.removeEventListener("dragover", onDragOver, true);
      dom.removeEventListener("drop", onDrop, true);
      dom.removeEventListener("dragover", onDragOver, true);
    };
  }, [editor]);
  // Signal the parent that the editor's first mount has completed so it
  // can drop the SSR StaticBlocksPreview overlay. Fires once. We wait
  // for `editor` to exist (useCreateBlockNote settled) and schedule on
  // the next paint via rAF so the editor's first paragraph has actually
  // been committed to the DOM before we hide the static preview —
  // otherwise there's a single frame of blank space.
  const readyFiredRef = useRef(false);
  useEffect(() => {
    if (!editor || !onReady || readyFiredRef.current) return;
    // Hold the server-rendered StaticBlocksPreview overlay in place until the
    // live editor actually HAS its content — i.e. until the Yjs provider has
    // synced (an already-populated room arrives with content; a cold room
    // seeds initialContent right after). Previously onReady fired on mere
    // editor-mount, which dropped the preview immediately and left a blank
    // editor for the 1-3s Liveblocks sync — the "page doesn't load, just says
    // Connecting" symptom. Two rAFs let the synced content paint before we
    // reveal the editor, so there's never a blank frame between the two.
    if (!providerSynced) return;
    readyFiredRef.current = true;
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => onReady());
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [editor, onReady, providerSynced]);

  // Fallback: if the Yjs sync stalls (slow/offline room), don't leave the
  // read-only preview up forever — reveal the editor anyway after a few
  // seconds so the page is always eventually editable.
  useEffect(() => {
    if (!editor || !onReady) return;
    const t = setTimeout(() => {
      if (!readyFiredRef.current) {
        readyFiredRef.current = true;
        onReady();
      }
    }, 8000);
    return () => clearTimeout(t);
  }, [editor, onReady]);

  useEffect(() => {
    const isSwallowable = (m: string) =>
      m.includes("Node should be a bnBlock");
    const onError = (e: ErrorEvent) => {
      const msg = e.error?.message ?? e.message ?? "";
      if (typeof msg === "string" && isSwallowable(msg)) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    };
    const onUnhandled = (e: PromiseRejectionEvent) => {
      const reason = e.reason as { message?: string } | string | undefined;
      const msg = typeof reason === "string" ? reason : (reason?.message ?? "");
      if (typeof msg === "string" && isSwallowable(msg)) {
        e.preventDefault();
      }
    };
    window.addEventListener("error", onError, true);
    window.addEventListener("unhandledrejection", onUnhandled);
    return () => {
      window.removeEventListener("error", onError, true);
      window.removeEventListener("unhandledrejection", onUnhandled);
    };
  }, []);

  useEffect(() => {
    if (!onMentionedPageIds || !editor) return;
    const PAGE_ID_RE = /[a-f0-9]{32}$/i;
    const extract = () => {
      const ids = new Set<string>();
      const walkInline = (inline: unknown) => {
        if (!inline || typeof inline !== "object") return;
        const item = inline as Record<string, unknown>;
        if (
          item.type === "pageMention" &&
          item.props &&
          typeof item.props === "object"
        ) {
          const pid = (item.props as { pageId?: string }).pageId;
          if (pid) ids.add(pid);
        }
        if (item.type === "link" && typeof item.href === "string") {
          const m = item.href.match(PAGE_ID_RE);
          if (m) {
            const c = m[0];
            ids.add(
              `${c.slice(0, 8)}-${c.slice(8, 12)}-${c.slice(12, 16)}-${c.slice(16, 20)}-${c.slice(20)}`,
            );
          }
        }
        if (Array.isArray(item.content))
          (item.content as unknown[]).forEach(walkInline);
      };
      const walk = (blocks: unknown[]) => {
        for (const b of blocks) {
          if (!b || typeof b !== "object") continue;
          const block = b as Record<string, unknown>;
          if (Array.isArray(block.content))
            (block.content as unknown[]).forEach(walkInline);
          if (Array.isArray(block.children)) walk(block.children as unknown[]);
        }
      };
      walk(editor.document as unknown[]);
      onMentionedPageIds(ids);
    };
    // Run once immediately so the first paint has the mentioned-page set,
    // then debounce the per-change re-extraction: walking the full document
    // tree on every keystroke is the single biggest typing-lag source. The
    // mentioned-page set only needs to settle after the user pauses.
    extract();
    const debouncedExtract = debounce(extract, 400);
    const unsub = editor.onChange(debouncedExtract);
    return () => {
      debouncedExtract.cancel();
      if (typeof unsub === "function") unsub();
    };
  }, [editor, onMentionedPageIds]);

  // Handle mention insertion: insert inline content + send notification
  const handleMentionSelect = useCallback(
    (item: { id: string; name: string }) => {
      editor.insertInlineContent([
        {
          type: "mention",
          props: { userId: item.id, userName: item.name },
        } as any,
        " ",
      ]);

      // Send mention notification
      if (orgId && currentUserName && item.id !== currentUserId) {
        const link = orgSlug
          ? `/workspace/${pageId}`
          : undefined;
        const absoluteLink = link
          ? `https://v2okr.vercel.app${link}`
          : undefined
        void Promise.allSettled([
          retryAsync(() =>
            createNotification(
              item.id,
              orgId,
              "mention",
              `${currentUserName} mentioned you in "${pageTitle || "a page"}"`,
              `Mentioned in page content`,
              link || undefined,
              absoluteLink
                ? {
                    event: "mention",
                    actorName: currentUserName,
                    pageTitle: pageTitle || "a page",
                    pageUrl: absoluteLink,
                  }
                : undefined,
            ),
          ),
          retryAsync(() =>
            sendWorkspaceAlert(
              orgId,
              "mention",
              currentUserName,
              [item.id],
              pageTitle || "a page",
              absoluteLink,
            ),
          ),
        ]).then((results) => {
          const failures = results.filter((r) => r.status === "rejected");
          failures.forEach((r) =>
            console.error(
              "[mention] notification failed after retries:",
              (r as PromiseRejectedResult).reason,
            ),
          );
          if (failures.length === results.length) {
            toast.warning(`${item.name} might not be notified`, {
              description:
                "We couldn't reach the notification service. Please reach out another way if it's urgent.",
            });
          }
        });
      }
    },
    [editor, orgId, orgSlug, pageId, currentUserId, currentUserName, pageTitle],
  );

  // Handle page mention insertion: insert inline content with link
  const handlePageMentionSelect = useCallback(
    (item: { id: string; title: string; icon: string | null }) => {
      editor.insertInlineContent([
        {
          type: "pageMention",
          props: {
            pageId: item.id,
            pageTitle: item.title,
            pageIcon: item.icon || "",
          },
        } as any,
        " ",
      ]);
    },
    [editor],
  );

  // Handle figure reference insertion (`&` trigger): inline pill pointing at an
  // image already on this page. Clicking it opens the right-side lens panel.
  const handleFigureSelect = useCallback(
    (fig: { id: string; url: string; caption: string }) => {
      editor.insertInlineContent([
        {
          type: "figureRef",
          props: {
            imageBlockId: fig.id,
            caption: fig.caption,
            url: fig.url,
          },
        } as any,
        " ",
      ]);
    },
    [editor],
  );

  // Handle /database slash command — inline embedded database.
  // One server action (createDatabase) does it all: creates the page, resolves
  // the workspace_databases mirror, and inserts the default Status property +
  // Table view in parallel — server-side. (createDatabase always adds the title
  // property itself.) This replaces the old createPage + 3 parallel seed calls,
  // collapsing two client→server round-trip waves into one so the insert lands
  // ~2x sooner. The embed is inserted only AFTER the db exists because the
  // embed renderer fetches once on mount and won't re-fetch when a not-yet-
  // created db appears — so a true-optimistic insert would render empty.
  const handleInsertDatabase = useCallback(async () => {
    setSlashBusy("Creating database");
    try {
      const db = await createDatabase(
        pageId,
        "Untitled Database",
        DB_DEFAULT_PROPERTIES,
        undefined,
        "table",
      );
      if (db) {
        editor.insertBlocks(
          [
            {
              type: "databaseEmbed" as any,
              props: { databaseId: db.id },
            },
          ],
          editor.getTextCursorPosition().block,
          "after",
        );
      }
    } finally {
      setSlashBusy(null);
    }
  }, [editor, pageId]);

  // Handle /database-fullpage — creates a database as a child page and
  // navigates to it (no inline embed). Mirrors Notion's "Database — Full page".
  // We leave the pill up through navigation (no finally-clear on the success
  // path) so it stays visible until the new page paints, then unmounts with it.
  const handleInsertDatabaseFullPage = useCallback(async () => {
    if (!orgSlug) return;
    setSlashBusy("Creating database");
    try {
      const db = await createDatabase(
        pageId,
        "Untitled Database",
        DB_DEFAULT_PROPERTIES,
        undefined,
        "table",
      );
      if (db) {
        router.push(workspacePageHref(orgSlug, db));
      } else {
        setSlashBusy(null);
      }
    } catch (err) {
      setSlashBusy(null);
      throw err;
    }
  }, [pageId, orgSlug, router]);

  // Handle /page — creates a sub-page under the current page and inserts a
  // pageLink block at the cursor. Notion-style: the parent stays open and the
  // child appears inline as a clickable link. Replaces the (now-empty) block
  // the slash command was triggered from so we don't leave a trailing blank
  // paragraph above the new link.
  //
  // Optimistic id: pre-allocate the new page's UUID, drop the pageLink
  // block in immediately, then fire createPage in the background. Before
  // this the slash command sat on the server roundtrip before the link
  // appeared — same UX gap as the dialog and database-row patterns.
  const handleInsertPage = useCallback(() => {
    const newId = crypto.randomUUID();
    // Plain text of a block (BlockNote inline content → string).
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const plainText = (b: any): string =>
      Array.isArray(b?.content)
        ? b.content
            .map((c: unknown) =>
              c && typeof c === "object" && "text" in c
                ? ((c as { text?: string }).text ?? "")
                : "",
            )
            .join("")
            .trim()
        : "";
    // A block whose ENTIRE text is just a slash-command token (e.g. "/page").
    const isTriggerText = (t: string) => /^\/\S*$/.test(t);

    // BlockNote's slash menu *usually* deletes the "/page" trigger text
    // (clearQuery) before this handler runs. But when the item is chosen
    // with Enter, BlockNote can also process the keystroke and split the
    // trigger block — moving the cursor to a fresh EMPTY block while the
    // literal "/page" text stays behind in the previous block. The old
    // code then operated on that empty cursor block and left the "/page"
    // line above the new link (reported on production 2026-06-03, see
    // Desktop/11.PNG; confirmed in DB: a top-level "/PAGE" paragraph with
    // no children survived next to the link). So: if the cursor block is
    // empty and the block just above it is leftover trigger text, treat
    // THAT as the real trigger block and drop the stray empty block.
    const pos = editor.getTextCursorPosition();
    const cursorBlock = pos.block;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const prevBlock = (pos as any).prevBlock as any | undefined;
    const cursorIsStrayEmpty =
      plainText(cursorBlock) === "" &&
      !!prevBlock &&
      isTriggerText(plainText(prevBlock));
    const triggerBlock = cursorIsStrayEmpty ? prevBlock : cursorBlock;
    const triggerText = plainText(triggerBlock);
    const isLeftoverTrigger = isTriggerText(triggerText);
    // A block is "blank" (safe to REPLACE) only when ALL hold:
    //   - it's a plain text-container type (paragraph/heading/list/quote) —
    //     a pageLink / image / divider / database block has empty text too
    //     but replacing it would DESTROY an existing reference;
    //   - it has no real text (empty, or just the leftover "/page" token);
    //   - it carries no inline pageMention (a paragraph that is only a
    //     sub-page mention reads as empty text but must not be clobbered).
    // This is the "creating a page next to an existing link removed the old
    // one" bug (reported 2026-06-03). Anything not blank → insert AFTER.
    const TEXT_CONTAINER_TYPES = new Set([
      "paragraph",
      "heading",
      "bulletListItem",
      "numberedListItem",
      "checkListItem",
      "quote",
      "toggleListItem",
    ]);
    const triggerType =
      typeof (triggerBlock as { type?: unknown })?.type === "string"
        ? (triggerBlock as { type: string }).type
        : "";
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const hasMentionInline = (b: any): boolean => {
      const c = (b as { content?: unknown }).content;
      return (
        Array.isArray(c) &&
        c.some(
          (x) =>
            x &&
            typeof x === "object" &&
            (x as { type?: string }).type === "pageMention",
        )
      );
    };
    const triggerIsBlank =
      TEXT_CONTAINER_TYPES.has(triggerType) &&
      (triggerText === "" || isLeftoverTrigger) &&
      !hasMentionInline(triggerBlock);
    const hasChildren =
      Array.isArray(triggerBlock.children) && triggerBlock.children.length > 0;
    // Insert a paragraph wrapping an inline pageMention. (A block-level
    // pageLink was tried but it round-trips through the workspace_blocks
    // mirror back to a paragraph on reload, so the inline mention is the
    // stable representation and matches existing pages.) The "cursor jumps
    // into the gap beside a page link" bug is handled at click time by
    // handleWrapperMouseDownCapture, which refuses to drop a caret on a
    // card-only line. The save-path stomp guard protects pageMention inlines.
    const newBlock = {
      type: "paragraph",
      content: [
        {
          type: "pageMention",
          props: { pageId: newId, pageTitle: "New page", pageIcon: "" },
        },
      ],
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any;
    if (triggerIsBlank && !hasChildren) {
      // Clean line (empty, or only the leftover "/page" token) and no
      // children — turn it INTO the page link (Notion behaviour).
      editor.replaceBlocks([triggerBlock], [newBlock]);
    } else {
      // The trigger block carries real text and/or nested children we must
      // NOT destroy — e.g. the user typed "/page" at the end of an existing
      // line ("hello /page"), or the line has indented children. Drop the
      // link in as the NEXT block instead of replacing.
      editor.insertBlocks([newBlock], triggerBlock, "after");
      // If the block was only the leftover "/page" token but had children,
      // strip the token so it doesn't linger above the link.
      if (isLeftoverTrigger) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (editor as any).updateBlock(triggerBlock, { content: [] });
      }
    }
    // Remove the stray empty block the Enter-split left at the cursor so we
    // don't leave a blank line where the link should be.
    if (cursorIsStrayEmpty) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (editor as any).removeBlocks([cursorBlock]);
      } catch {
        // best-effort cleanup — the link insertion above already succeeded
      }
    }
    // Fire createPage optimistically — instant mention insert (no await).
    // Register the in-flight promise so mention.navigate() can await it
    // before pushing the new-page route — that's how we avoid the 404
    // when the user clicks the mention before createPage settles, without
    // making the slash command itself feel slow.
    // If createPage returns null we walk the document for the orphan
    // mention with our newId and remove it so the editor never persists
    // a reference to a page that didn't get inserted.
    // skipParentBodyAppend=true: we already inserted the link block above,
    // so the server must NOT auto-append a duplicate pageLink at the end of
    // this page's body (that duplicate competed with our insert and made the
    // new page surface in the wrong place / not at all).
    const createPromise = globalLoading.withLoading(
      createPage(pageId, "New page", "page", undefined, newId, true),
    );
    registerPendingPageCreate(newId, createPromise);
    void (async () => {
      const created = await createPromise;
      if (created) return;
      try {
        // Recursive scan: pageMentions can be nested inside columnList /
        // column / toggle / list children, not just top-level blocks. The
        // previous flat blocks.find(...) only walked the document root, so
        // an orphan pageMention dropped inside a column survived the
        // rollback — confirmed by Hammad's "page bana lekin block pe page
        // nahi" report on Production Documentation (2026-05-21). Now we walk
        // children too. Matches the paragraph+pageMention we insert above.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const findOrphan = (arr: any[]): any | null => {
          for (const b of arr) {
            const inline = (b as { content?: unknown[] }).content;
            if (Array.isArray(inline)) {
              const hit = inline.some(
                (c) =>
                  c &&
                  typeof c === "object" &&
                  (c as { type?: string }).type === "pageMention" &&
                  (c as { props?: { pageId?: string } }).props?.pageId ===
                    newId,
              );
              if (hit) return b;
            }
            const children = (b as { children?: unknown[] }).children;
            if (Array.isArray(children) && children.length > 0) {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const nested = findOrphan(children as any[]);
              if (nested) return nested;
            }
          }
          return null;
        };
        const orphan = findOrphan(editor.document);
        if (orphan) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (editor as any).removeBlocks([orphan]);
        }
        console.error(
          "[block-editor] /page createPage failed; rolled back orphan mention for",
          newId,
        );
        // Tell the user — otherwise the link just silently vanishes and the
        // failure reads as "nothing happened". A visible red toast makes the
        // failure obvious so they can retry instead of guessing.
        toast.error("Couldn't create the page", {
          id: "page-create-failed",
          description: "It didn't save, so the link was removed. Please try again.",
        });
      } catch (err) {
        console.warn("[block-editor] orphan rollback failed:", err);
        toast.error("Couldn't create the page", {
          id: "page-create-failed",
          description: "Something went wrong. Please refresh and try again.",
        });
      }
    })();
  }, [editor, pageId, globalLoading]);

  // Mention suggestion menu component
  const mentionMenu = people?.length ? (
    <SuggestionMenuController
      triggerCharacter="@"
      getItems={async (query: string) =>
        getMentionItems(people, query).map((p) => ({
          title: p.name,
          onItemClick: () => handleMentionSelect(p),
          id: p.id,
          name: p.name,
        }))
      }
    />
  ) : null;

  // [[ page mention suggestion menu
  const pageMentionMenu = workspacePages?.length ? (
    <SuggestionMenuController
      triggerCharacter="["
      getItems={async (query: string) =>
        getPageMentionItems(workspacePages, query).map((p) => ({
          title: `${p.icon || "📄"} ${p.title}`,
          onItemClick: () => handlePageMentionSelect(p),
          id: p.id,
        }))
      }
    />
  ) : null;

  // & figure reference suggestion menu — lists the images already on THIS
  // page (walks nested column/toggle children too) so the author can cite one
  // as "Figure N". The label is the image's caption (manual numbering). `&`
  // chosen over `#`/`*` precisely because it has no markdown shortcut.
  const figureMenu = (
    <SuggestionMenuController
      triggerCharacter="&"
      getItems={async (query: string) =>
        collectFigureItems(editor.document as unknown[], query).map((img) => ({
          title: img.label,
          onItemClick: () =>
            handleFigureSelect({
              id: img.id,
              url: img.url,
              caption: img.label,
            }),
          id: img.id || img.label,
        }))
      }
    />
  );

  // Slash menu: extend default with /database command
  const slashMenuGetItems = useCallback(
    async (query: string) => {
      // Note: a previous dead-zone gate checked
      // `document.activeElement.closest('[data-content-type]')` to
      // suppress the menu when the user typed `/` after clicking the
      // inter-block dead zone. It produced false positives — BlockNote's
      // contenteditable root has no `data-content-type` ancestor, so
      // every valid slash command was rejected with a "click on a line
      // first" toast. Reverted on 2026-05-21. The rare dead-zone
      // anchored-fail UX is tracked in memory
      // `project-blocknote-deadzone-slash-ux` and needs a real
      // click-redirect handler, not a downstream gate.
      const defaults = getDefaultSlashMenuItems(editor);
      const databaseItem = {
        key: "database" as any,
        title: "Database — Inline",
        // No "table" alias — /table reaches BlockNote's native table block
        // (added to block_type enum in 00080) instead of the database wrapper.
        aliases: ["database", "db", "inline database"],
        group: "Other" as const,
        icon: <Database className="h-4 w-4" />,
        onItemClick: handleInsertDatabase,
      } as (typeof defaults)[number];
      const databaseFullPageItem = {
        key: "database-fullpage" as any,
        title: "Database — Full page",
        aliases: ["database full page", "full page database", "db page"],
        group: "Other" as const,
        icon: <Table className="h-4 w-4" />,
        onItemClick: handleInsertDatabaseFullPage,
      } as (typeof defaults)[number];
      const numberChartItem = {
        key: "number-chart" as any,
        title: "Number chart",
        aliases: ["number chart", "metric", "kpi", "stat", "counter"],
        group: "Other" as const,
        icon: <Hash className="h-4 w-4" />,
        onItemClick: () => {
          editor.insertBlocks(
            [{ type: "numberChart" as any, props: {} }],
            editor.getTextCursorPosition().block,
            "after",
          );
        },
      } as (typeof defaults)[number];
      const tocItem = {
        key: "toc" as any,
        title: "Table of contents",
        aliases: ["table of contents", "toc", "outline", "headings"],
        group: "Basic blocks" as const,
        icon: <TreeStructure className="h-4 w-4" />,
        onItemClick: () => {
          editor.insertBlocks(
            [{ type: "tableOfContents" as any, props: {} }],
            editor.getTextCursorPosition().block,
            "after",
          );
        },
      } as (typeof defaults)[number];
      const formItem = {
        key: "form" as any,
        title: "Form",
        aliases: ["form", "survey", "input"],
        group: "Other" as const,
        icon: <ClipboardText className="h-4 w-4" />,
        onItemClick: () => {
          editor.insertBlocks(
            [{ type: "formBlock" as any, props: {} }],
            editor.getTextCursorPosition().block,
            "after",
          );
        },
      } as (typeof defaults)[number];
      const barChartItem = {
        key: "bar-chart" as any,
        title: "Bar chart",
        aliases: ["bar chart", "horizontal bar chart", "vertical bar chart"],
        group: "Other" as const,
        icon: <ChartBar className="h-4 w-4" />,
        onItemClick: () => {
          editor.insertBlocks(
            [{ type: "barChart" as any, props: {} }],
            editor.getTextCursorPosition().block,
            "after",
          );
        },
      } as (typeof defaults)[number];
      const lineChartItem = {
        key: "line-chart" as any,
        title: "Line chart",
        aliases: ["line chart", "trend", "graph"],
        group: "Other" as const,
        icon: <ChartLine className="h-4 w-4" />,
        onItemClick: () => {
          editor.insertBlocks(
            [{ type: "lineChart" as any, props: {} }],
            editor.getTextCursorPosition().block,
            "after",
          );
        },
      } as (typeof defaults)[number];
      const donutChartItem = {
        key: "donut-chart" as any,
        title: "Donut chart",
        aliases: ["donut chart", "pie chart", "ring chart"],
        group: "Other" as const,
        icon: <ChartPie className="h-4 w-4" />,
        onItemClick: () => {
          editor.insertBlocks(
            [{ type: "donutChart" as any, props: {} }],
            editor.getTextCursorPosition().block,
            "after",
          );
        },
      } as (typeof defaults)[number];
      const linkedViewItem = {
        key: "linked-view" as any,
        title: "Linked view of data source",
        aliases: ["linked view", "linked database", "reference database"],
        group: "Other" as const,
        icon: <LinkSimple className="h-4 w-4" />,
        onItemClick: () => {
          editor.insertBlocks(
            [{ type: "linkedView" as any, props: {} }],
            editor.getTextCursorPosition().block,
            "after",
          );
        },
      } as (typeof defaults)[number];
      const calloutItem = {
        key: "callout" as any,
        title: "Callout",
        aliases: ["callout", "alert", "notice", "tip", "warning"],
        group: "Basic blocks" as const,
        icon: <Info className="h-4 w-4" />,
        onItemClick: () => {
          editor.insertBlocks(
            [{ type: "callout" as any, props: { calloutType: "info" } }],
            editor.getTextCursorPosition().block,
            "after",
          );
        },
      } as (typeof defaults)[number];
      // /pdf — native <input type=file> so the user picks a PDF, we upload
      // it through the same uploadWorkspaceFile pipeline, then insert an
      // iframe-backed pdfEmbed block instead of BlockNote's plain file
      // block.
      const pdfItem = {
        key: "pdf" as any,
        title: "PDF",
        aliases: ["pdf", "document", "preview"],
        group: "Media" as const,
        icon: <FileText className="h-4 w-4" />,
        onItemClick: () => {
          const input = document.createElement("input");
          input.type = "file";
          input.accept = "application/pdf";
          input.onchange = async () => {
            const file = input.files?.[0];
            if (!file) return;
            const fd = new FormData();
            fd.append("file", file);
            fd.append("pageId", pageId);
            const result = await uploadWorkspaceFile(fd);
            if (!result?.url) return;
            editor.insertBlocks(
              [
                {
                  type: "pdfEmbed" as any,
                  props: {
                    url: result.url,
                    name: file.name,
                    size: file.size,
                  },
                },
              ],
              editor.getTextCursorPosition().block,
              "after",
            );
          };
          input.click();
        },
      } as (typeof defaults)[number];
      // /bookmark — inserts an empty webBookmark block; the block's own
      // render handles URL input + OG fetch from there.
      const bookmarkItem = {
        key: "bookmark" as any,
        title: "Web bookmark",
        aliases: ["bookmark", "link", "url", "web", "embed"],
        group: "Media" as const,
        icon: <Bookmark className="h-4 w-4" />,
        onItemClick: () => {
          editor.insertBlocks(
            [{ type: "webBookmark" as any, props: {} }],
            editor.getTextCursorPosition().block,
            "after",
          );
        },
      } as (typeof defaults)[number];
      const pageItem = {
        key: "page" as any,
        title: "Page",
        aliases: ["page", "subpage", "child page", "new page"],
        group: "Basic blocks" as const,
        icon: <FileText className="h-4 w-4" />,
        onItemClick: handleInsertPage,
      } as (typeof defaults)[number];
      // /synced — opens the picker so the user can choose an existing
      // block from any page in their org. The actual insertion happens
      // in onSelect (handler defined where the dialog is rendered) so
      // that the cursor block we capture here stays in scope.
      const syncedItem = {
        key: "synced" as any,
        title: "Synced block",
        aliases: ["synced", "sync", "reference", "embed block", "linked"],
        group: "Basic blocks" as const,
        icon: <LinkIcon className="h-4 w-4" />,
        onItemClick: () => {
          pendingSyncedInsertBlockRef.current =
            editor.getTextCursorPosition().block;
          setSyncedDialogOpen(true);
        },
      } as (typeof defaults)[number];
      // /reference image — pick an image already uploaded anywhere in the
      // workspace and insert it (same stored file, no re-upload). Like the
      // synced picker, the insert happens in onSelect so the cursor block we
      // capture here stays valid while the dialog is open.
      const imageRefItem = {
        key: "reference-image" as any,
        title: "Reference image",
        aliases: [
          "reference image",
          "existing image",
          "image library",
          "pick image",
          "reuse image",
          "insert image",
        ],
        group: "Basic blocks" as const,
        icon: <ImageIcon className="h-4 w-4" />,
        onItemClick: () => {
          pendingImageInsertBlockRef.current =
            editor.getTextCursorPosition().block;
          setImagePickerOpen(true);
        },
      } as (typeof defaults)[number];
      // /sync-status — read-only summary panel for the current page:
      // which originals on this page are referenced where, and which
      // references on this page point at which sources. Lets users
      // manage refs (break sync) without scrolling to find each card.
      const syncStatusItem = {
        key: "sync-status" as any,
        title: "Synced status",
        aliases: [
          "sync-status",
          "synced status",
          "sync info",
          "manage synced",
          "references",
        ],
        group: "Basic blocks" as const,
        icon: <LinkIcon className="h-4 w-4" />,
        onItemClick: () => {
          setSyncedStatusOpen(true);
        },
      } as (typeof defaults)[number];
      // /embed — universal iframe block (YouTube, Figma, Loom, etc.)
      const embedItem = {
        key: "embed" as any,
        title: "Embed",
        aliases: [
          "embed",
          "youtube",
          "vimeo",
          "loom",
          "figma",
          "spotify",
          "iframe",
          "video",
        ],
        group: "Media" as const,
        icon: <VideoCamera className="h-4 w-4" />,
        onItemClick: () => {
          editor.insertBlocks(
            [{ type: "embed" as any, props: {} }],
            editor.getTextCursorPosition().block,
            "after",
          );
        },
      } as (typeof defaults)[number];
      // /breadcrumb — renders the page's ancestor chain
      const breadcrumbItem = {
        key: "breadcrumb" as any,
        title: "Breadcrumb",
        aliases: ["breadcrumb", "path", "trail", "navigation"],
        group: "Basic blocks" as const,
        icon: <CaretRightIcon className="h-4 w-4" />,
        onItemClick: () => {
          editor.insertBlocks(
            [{ type: "breadcrumb" as any, props: {} }],
            editor.getTextCursorPosition().block,
            "after",
          );
        },
      } as (typeof defaults)[number];
      // /button — action button (open URL or copy to clipboard)
      const buttonItem = {
        key: "actionButton" as any,
        title: "Button",
        aliases: ["button", "cta", "action", "link button", "copy"],
        group: "Basic blocks" as const,
        icon: <CursorClick className="h-4 w-4" />,
        onItemClick: () => {
          editor.insertBlocks(
            [{ type: "actionButton" as any, props: {} }],
            editor.getTextCursorPosition().block,
            "after",
          );
        },
      } as (typeof defaults)[number];
      // /equation — block-level LaTeX rendered with KaTeX (lazy-loaded).
      const equationItem = {
        key: "equation" as any,
        title: "Equation",
        aliases: ["equation", "latex", "math", "formula", "katex", "tex"],
        group: "Basic blocks" as const,
        icon: <MathOperations className="h-4 w-4" />,
        onItemClick: () => {
          editor.insertBlocks(
            [{ type: "equation" as any, props: { latex: "" } }],
            editor.getTextCursorPosition().block,
            "after",
          );
        },
      } as (typeof defaults)[number];
      const allItems = [
        ...defaults,
        equationItem,
        pageItem,
        databaseItem,
        databaseFullPageItem,
        numberChartItem,
        tocItem,
        formItem,
        barChartItem,
        lineChartItem,
        donutChartItem,
        linkedViewItem,
        calloutItem,
        pdfItem,
        bookmarkItem,
        embedItem,
        breadcrumbItem,
        buttonItem,
        syncedItem,
        syncStatusItem,
        imageRefItem,
      ].map((it) => ({ ...it, size: "small" as const }));
      // Group items so the menu renders one header per group, not multiple
      // duplicate headers when items in the same group are interleaved.
      const groupOrder = new Map<string, number>();
      allItems.forEach((it) => {
        const g = (it as { group?: string }).group ?? "";
        if (!groupOrder.has(g)) groupOrder.set(g, groupOrder.size);
      });
      const sorted = [...allItems].sort((a, b) => {
        const ga = (a as { group?: string }).group ?? "";
        const gb = (b as { group?: string }).group ?? "";
        return (groupOrder.get(ga) ?? 0) - (groupOrder.get(gb) ?? 0);
      });
      return filterSuggestionItems(sorted, query);
    },
    [
      editor,
      handleInsertDatabase,
      handleInsertDatabaseFullPage,
      handleInsertPage,
      pageId,
    ],
  );

  const slashMenu = (
    <SuggestionMenuController
      triggerCharacter="/"
      getItems={slashMenuGetItems}
    />
  );

  const embedContext = useMemo(
    () => ({ orgSlug: orgSlug || "", orgId, people, prefetchedEmbeds }),
    [orgSlug, orgId, people, prefetchedEmbeds],
  );

  const pageLinkContext = useMemo(
    () => ({ orgSlug: orgSlug || "", orgId, pages: workspacePages }),
    [orgSlug, orgId, workspacePages],
  );

  const fileBlockStyles = `
    /* Slash menu — compact, scrollable, not overwhelming */
    .bn-suggestion-menu {
      max-height: 320px !important;
      overflow-y: auto !important;
      width: 220px !important;
      padding: 4px !important;
    }
    .bn-suggestion-menu [role="option"],
    .bn-suggestion-menu button {
      padding: 5px 8px !important;
      font-size: 13px !important;
      border-radius: 4px !important;
      gap: 8px !important;
    }
    .bn-suggestion-menu [class*="icon"],
    .bn-suggestion-menu svg {
      width: 14px !important;
      height: 14px !important;
    }
    .bn-suggestion-menu [class*="subtitle"],
    .bn-suggestion-menu [class*="Subtitle"],
    .bn-suggestion-menu p + p,
    .bn-suggestion-menu [class*="description"] {
      display: none !important;
    }
    .bn-suggestion-menu [class*="group"],
    .bn-suggestion-menu [class*="Group"] {
      font-size: 10px !important;
      padding: 4px 8px 2px !important;
    }
    /* Fix slash menu keyboard navigation visibility */
    .bn-suggestion-menu [aria-selected="true"],
    .bn-suggestion-menu [data-hovered="true"] {
      background: hsl(var(--accent)) !important;
      color: hsl(var(--accent-foreground)) !important;
    }
    /* File block - download card style */
    [data-content-type="file"] .bn-file-default-preview {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px 16px;
      border-radius: 8px;
      background: hsl(var(--muted));
      border: 1px solid hsl(var(--border));
      cursor: pointer;
    }
    [data-content-type="file"] .bn-file-default-preview:hover {
      background: hsl(var(--muted)) !important;
    }
    [data-content-type="file"]:hover,
    [data-content-type="file"] *:hover,
    .bn-block-content[data-content-type="file"]:hover,
    [data-node-type="blockContainer"]:has([data-content-type="file"]):hover > *,
    [data-content-type="file"] a:hover {
      background-color: transparent !important;
      background: transparent !important;
    }
    [data-content-type="file"] .bn-file-default-preview .bn-file-default-preview-icon {
      font-size: 24px;
      opacity: 0.7;
    }
    [data-content-type="file"] .bn-file-default-preview .bn-file-default-preview-name {
      font-weight: 500;
      font-size: 14px;
    }
    /* Image/video block - show at full container width by default */
    .bn-block-content[data-content-type="image"] [class*="wrapper"],
    .bn-block-content[data-content-type="image"] [class*="Wrapper"],
    .bn-block-content[data-content-type="image"] > div > div {
      width: 100% !important;
      max-width: 100% !important;
    }
    .bn-block-content[data-content-type="image"] img {
      width: 100% !important;
      height: auto !important;
      max-width: 100% !important;
      border-radius: 6px;
      object-fit: contain;
    }
    /* Database embed — pin to container width so the inner kanban's
       overflow-x-auto actually engages. Without these the BlockNote
       block-content cell sized itself to its content (~3000px for an
       11-column kanban), the parent grew beyond viewport, and the
       horizontal scrollbar never appeared. min-width: 0 defeats the
       flex/grid intrinsic-sizing that otherwise lets the children
       widen the parent. */
    .bn-block-content[data-content-type="databaseEmbed"],
    .bn-block-content[data-content-type="databaseEmbed"] > div {
      width: 100% !important;
      max-width: 100% !important;
      min-width: 0 !important;
      display: block !important;
    }
  `;

  // Custom formatting toolbar with Comment button before Bold
  const customFormattingToolbar = onCommentRequest
    ? {
        formattingToolbar: () => (
          <FormattingToolbarController
            formattingToolbar={() => {
              const items = getFormattingToolbarItems();
              // Insert comment button right after the block-type selector
              // (index 1) so it sits just before Bold.
              const withComment = [
                ...items.slice(0, 1),
                <CommentToolbarButton
                  key="comment-toolbar"
                  onCommentRequest={onCommentRequest}
                />,
                ...items.slice(1),
              ];
              return <FormattingToolbar>{withComment}</FormattingToolbar>;
            }}
          />
        ),
      }
    : {};

  // Walks the editor document after a paste/drop and rewrites any
  // inline `link` whose href is a `.md` reference to a `pageMention`
  // pointing at the matching workspace page. This is the Notion-parity
  // behaviour: a pasted/dropped markdown cross-reference turns into a
  // real page mention immediately, instead of a dead external link
  // the user has to click through (and rely on the click-time fuzzy
  // resolver to recover).
  //
  // Runs as setTimeout(0) from the paste/drop handlers so BlockNote
  // has finished applying its own paste pipeline first; we only see
  // the final block tree to scan.
  const normalizeMdLinksRef = useRef<(() => void) | null>(null);
  normalizeMdLinksRef.current = () => {
    if (!editor || !editable) return;
    const pages: MarkdownLinkCandidate[] | undefined = workspacePages?.map(
      (p) => ({ id: p.id, title: p.title }),
    );
    if (!pages || pages.length === 0) return;
    const doc = editor.document;
    for (const block of doc) {
      if (!Array.isArray(block.content)) continue;
      let changed = false;
      const newContent = (block.content as Array<Record<string, unknown>>).map(
        (inline) => {
          if (
            inline &&
            inline.type === "link" &&
            typeof inline.href === "string"
          ) {
            const matched = resolveMdHrefToPage(
              inline.href as string,
              pages,
            );
            if (matched) {
              changed = true;
              const cached = workspacePages?.find((p) => p.id === matched.id);
              return {
                type: "pageMention",
                props: {
                  pageId: matched.id,
                  pageTitle: cached?.title ?? matched.title,
                  pageIcon: cached?.icon ?? "",
                },
              };
            }
          }
          return inline;
        },
      );
      if (changed) {
        try {
          editor.updateBlock(block, {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            content: newContent as any,
          });
        } catch (err) {
          console.warn(
            "[block-editor] md-link normalize updateBlock failed:",
            err,
          );
        }
      }
    }
  };

  // Paste handler — covers two cases that BlockNote's default doesn't
  // surface for us:
  //   1. Workspace page URLs pasted as text: detect the
  //      /org/<slug>/workspace/<slug>-<compact-uuid> shape and insert a
  //      pageMention inline node so the link reads as a Notion-style
  //      page card (with live title + icon) instead of a plain "T"
  //      hyperlink to a raw URL.
  //   2. Screenshots from the system clipboard: detect the image,
  //      upload via uploadWorkspaceFile, and insert an image block at
  //      the cursor. BlockNote's default doesn't always catch clipboard
  //      image blobs reliably (works for dragged files; less so for
  //      pasted screenshots).
  //   3. Markdown text containing `[Foo](Foo.md)` cross-refs: after
  //      BlockNote applies its own markdown paste, the `.md` link
  //      hrefs get normalised to `pageMention` inlines via the
  //      post-paste scheduler (see normalizeMdLinksRef above).
  const handleEditorPaste = async (e: React.ClipboardEvent<HTMLDivElement>) => {
    // 1) Workspace URL paste → pageMention. Read the plain-text portion
    //    of the clipboard; if it's exactly a workspace page URL whose
    //    trailing 32-hex segment resolves to a page id, replace the
    //    paste with a standalone pageMention block.
    const pastedText = e.clipboardData?.getData("text/plain")?.trim();
    if (pastedText) {
      let url: URL | null = null;
      try {
        url = new URL(pastedText);
      } catch {
        url = null;
      }
      const workspaceMatch = url?.pathname.match(
        /^\/org\/[^/]+\/workspace\/([^/?#]+)/,
      );
      const linkedPageId = workspaceMatch
        ? resolvePageId(workspaceMatch[1])
        : null;
      if (linkedPageId) {
        e.preventDefault();
        e.stopPropagation();
        const cached = workspacePages?.find((p) => p.id === linkedPageId);
        const block = editor.getTextCursorPosition().block;
        const hasChildren =
          Array.isArray(block.children) && block.children.length > 0;
        const newBlock = {
          type: "paragraph",
          content: [
            {
              type: "pageMention",
              props: {
                pageId: linkedPageId,
                pageTitle: cached?.title ?? "Untitled",
                pageIcon: cached?.icon ?? "",
              },
            },
          ],
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
        } as any;
        if (hasChildren) {
          editor.insertBlocks([newBlock], block, "after");
        } else {
          editor.replaceBlocks([block], [newBlock]);
        }
        return;
      }
    }

    // 2) Plain-text markdown → formatted blocks. When the clipboard holds
    //    markdown SOURCE (headings, lists, **bold**, `code`, links, code
    //    fences, tables…), BlockNote's default paste drops it in as literal
    //    text — one paragraph per line, `#`/`*` and all. Parse it into real
    //    blocks so a pasted .md reads as formatted content. Gated on markdown
    //    markers so ordinary prose and rich-HTML pastes (which carry their
    //    own formatting) are left to BlockNote's default pipeline.
    if (looksLikeMarkdown(pastedText)) {
      // preventDefault synchronously — the parse below is async, so we must
      // stop BlockNote's default paste now, before the await yields.
      e.preventDefault();
      e.stopPropagation();
      try {
        const blocks = await editor.tryParseMarkdownToBlocks(pastedText!);
        if (blocks && blocks.length > 0) {
          const cur = editor.getTextCursorPosition().block;
          const curEmpty =
            cur.type === "paragraph" &&
            (!Array.isArray(cur.content) || cur.content.length === 0);
          if (curEmpty) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            editor.replaceBlocks([cur], blocks as any);
          } else {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            editor.insertBlocks(blocks as any, cur, "after");
          }
          // Rewrite any `[Foo](Foo.md)` cross-refs in the pasted markdown to
          // pageMention inlines once BlockNote has applied the blocks.
          setTimeout(() => normalizeMdLinksRef.current?.(), 0);
          return;
        }
      } catch (err) {
        console.error("[paste] markdown parse failed, inserting raw:", err);
      }
      // Parse produced nothing / threw — drop the raw text so it isn't lost.
      const cur = editor.getTextCursorPosition().block;
      editor.insertBlocks(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        [{ type: "paragraph", content: pastedText ?? "" }] as any,
        cur,
        "after",
      );
      return;
    }

    // 3) Markdown / .md link text → schedule a post-paste rewrite to
    //    pageMentions. We don't preventDefault — let BlockNote run
    //    its own paste pipeline first; we walk the result on the
    //    next tick and replace any link inlines whose href resolves
    //    to a workspace page. Covers both `[Foo](Foo.md)` markdown
    //    cross-refs AND bare `http://Foo.md` / `Foo.md` URLs that the
    //    browser turns into a link automatically. Gated by a `.md`
    //    substring so plain-text pastes don't pay the doc walk cost.
    if (pastedText && /\.md\b/i.test(pastedText)) {
      setTimeout(() => normalizeMdLinksRef.current?.(), 0);
      // Fall through — BlockNote handles the actual paste.
    }

    // 4) Screenshot paste → image block.
    const items = e.clipboardData?.items;
    if (!items) return;
    let imageFile: File | null = null;
    for (let i = 0; i < items.length; i += 1) {
      const it = items[i];
      if (it.kind === "file" && it.type.startsWith("image/")) {
        imageFile = it.getAsFile();
        break;
      }
    }
    if (!imageFile) return;
    e.preventDefault();
    e.stopPropagation();
    const ext = imageFile.type.split("/")[1] || "png";
    const filename = `pasted-${Date.now()}.${ext}`;
    const namedFile = new File([imageFile], filename, {
      type: imageFile.type,
    });
    const fd = new FormData();
    fd.append("file", namedFile);
    fd.append("pageId", pageId);
    const result = await uploadWorkspaceFile(fd);
    if (!result?.url) return;
    editor.insertBlocks(
      [
        {
          type: "image",
          props: { url: result.url, name: filename },
        },
      ],
      editor.getTextCursorPosition().block,
      "after",
    );
  };

  // Wrapper click handler. We DELIBERATELY do not place the cursor when a
  // click lands on blank/dead space — the editor's own padding, the gaps
  // between blocks, or the empty region below the last block. That space is
  // inert: clicking it does nothing and leaves the cursor where it is (like
  // Notion's outer page area). Real content clicks are handled by BlockNote /
  // ProseMirror itself. The only thing we still intercept here is a broken
  // relative-".md" anchor, which we route to the matching workspace page
  // instead of letting the browser 404 on an external host.
  const handleWrapperClick = (e: React.MouseEvent<HTMLDivElement>) => {
    // Intercept clicks on `<a>` whose href looks like a relative .md
    // reference (the broken-paste shape — e.g. "http://BASICS.md"). If
    // we can fuzzy-match the stem to a workspace page, route there
    // instead of letting the browser 404 on an external host. Works on
    // read-only mounts too (comments sidebar reader, share token viewer).
    const anchor = (e.target as HTMLElement | null)?.closest?.("a");
    if (anchor && anchor instanceof HTMLAnchorElement) {
      const href = anchor.getAttribute("href");
      const matched = resolveMdHrefToPage(href, workspacePages);
      if (matched && orgSlug) {
        e.preventDefault();
        e.stopPropagation();
        router.push(workspacePageHref(orgSlug, matched));
      }
    }
    if (!editor || !editable) return;
    const editorDom = editor.domElement;
    if (!editorDom) return;
    // Notion-style: a click in the empty region BELOW the last block drops the
    // caret at the end (creating a fresh trailing paragraph when the last
    // block isn't already an empty one) so the user can start typing / a
    // /page there. Clicks ON content, on cards, or in the gaps between them
    // are NOT handled here — those are inert or stopped in the mousedown
    // capture handler — so this fires ONLY for the genuine blank area under
    // the document.
    const blocks = editor.document;
    if (blocks.length === 0) return;
    const lastBlock = blocks[blocks.length - 1];
    const lastEl = editorDom.querySelector(`[data-id="${lastBlock.id}"]`);
    const lastBottom = lastEl ? lastEl.getBoundingClientRect().bottom : 0;
    if (e.clientY <= lastBottom) return; // not below the document → leave it
    try {
      const isEmptyParagraph =
        lastBlock.type === "paragraph" &&
        (!Array.isArray(lastBlock.content) || lastBlock.content.length === 0);
      if (isEmptyParagraph) {
        editor.setTextCursorPosition(lastBlock, "end");
      } else {
        const newId = crypto.randomUUID();
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        editor.insertBlocks([{ id: newId, type: "paragraph" } as any], lastBlock, "after");
        const inserted = editor.getBlock(newId);
        if (inserted) editor.setTextCursorPosition(inserted, "end");
      }
      editor.focus();
    } catch {
      /* best-effort: page-link card or torn-down editor */
    }
  };

  // Keep the caret PUT when the user clicks a CARD-ONLY line — a line whose
  // only content is a standalone page card (pageMention / pageLink). The
  // visual gap around such a card belongs to the paragraph box, so a click
  // there would drop a caret beside the card ("cursor jumps into the gap
  // between page links" bug). The browser/ProseMirror place the caret on
  // MOUSEDOWN, so onClick is too late; we intercept in the CAPTURE phase and
  // preventDefault + stopPropagation before ProseMirror's mousedown handler.
  // NOTE: only card-only lines are blocked. Real text, empty lines, and the
  // blank region BELOW the document are left alone — clicking below the
  // document still creates a new line (handled in handleWrapperClick), so
  // page creation in blank space keeps working. (User, 2026-06-04.)
  const handleWrapperMouseDownCapture = (
    e: React.MouseEvent<HTMLDivElement>,
  ) => {
    if (!editor || !editable) return;
    const target = e.target as HTMLElement | null;
    if (!target) return;
    // Editor chrome + interactive elements — never interfere with these.
    // NOTE: we deliberately do NOT whitelist [contenteditable="false"] here.
    // The page card itself is contenteditable="false"; whitelisting it let the
    // browser drop a caret on the card-only line when the card was clicked,
    // which flashed the "Press Enter…" alert before the card's own onClick
    // navigated. Letting the click fall through to the card-only-line check
    // below preventDefaults the caret (the card still navigates via onClick,
    // which fires regardless of the mousedown default). Other non-text
    // contenteditable=false blocks (database embeds, images) are unaffected:
    // they're not TEXT_BLOCK_TYPES, so the check below returns early for them.
    if (
      target.closest(
        '.bn-toolbar, .bn-formatting-toolbar, .bn-side-menu, .bn-drag-handle-menu, .bn-suggestion-menu, .bn-menu-dropdown, .bn-color-picker-dropdown, [data-radix-popper-content-wrapper], [role="menu"], [role="dialog"], [role="listbox"], a, button, input, textarea',
      )
    ) {
      return;
    }
    // Find the block the click landed in. We ONLY block a card-only text line
    // — a paragraph/heading/list/quote whose sole content is a standalone page
    // card. A line with real prose, an empty line, or the blank area outside
    // any block is left alone (so typing, empty lines, and click-below-to-
    // create all keep working).
    const TEXT_BLOCK_TYPES = new Set([
      "paragraph",
      "heading",
      "bulletListItem",
      "numberedListItem",
      "checkListItem",
      "quote",
      "toggleListItem",
    ]);
    const contentEl = target.closest("[data-content-type]");
    if (!contentEl) return; // blank area below/around the document → leave it
    if (!TEXT_BLOCK_TYPES.has(contentEl.getAttribute("data-content-type") || ""))
      return;
    const card = contentEl.querySelector(
      '[data-page-mention-id], [contenteditable="false"]',
    );
    if (!card) return; // real text or empty line → allow the caret
    const blockText = (contentEl.textContent || "").trim();
    const cardText = (card.textContent || "").trim();
    if (blockText && blockText !== cardText) return; // prose around a card → allow
    // Card-only line → keep the caret put (don't drop it beside the card).
    e.preventDefault();
    e.stopPropagation();
  };

  // Keyboard fallback for the same card-only-line problem. The mousedown
  // guard above stops the MOUSE from dropping a caret beside a page card, but
  // arrow-key navigation can still land the caret on a card-only line (it's a
  // text paragraph under the hood). Rather than fight ProseMirror's keyboard
  // selection, we DETECT that state on selectionchange and surface a red ping
  // + a tooltip telling the user to press Enter for a real editable line. The
  // page link itself stays non-text; this just makes the "why can't I type
  // here" moment obvious instead of a silent stray cursor.
  const [cardLineHint, setCardLineHint] = useState<{
    top: number;
    left: number;
    width: number;
    height: number;
  } | null>(null);
  useEffect(() => {
    if (!editor || !editable) return;
    const TEXT = new Set([
      "paragraph",
      "heading",
      "bulletListItem",
      "numberedListItem",
      "checkListItem",
      "quote",
      "toggleListItem",
    ]);
    // Track the currently-flagged block so repeated selectionchange events on
    // the same line don't thrash React state.
    let activeBlock: HTMLElement | null = null;
    const clear = () => {
      if (activeBlock) {
        activeBlock = null;
        setCardLineHint(null);
      }
    };
    const onSel = () => {
      // Read domElement fresh each time — it can be null when this effect
      // first runs (editor created before its DOM mounts), so capturing it
      // once would silently disable the whole feature.
      const dom = editor.domElement;
      if (!dom) return clear();
      const sel = window.getSelection();
      if (!sel || !sel.anchorNode || !dom.contains(sel.anchorNode))
        return clear();
      let n: Node | null = sel.anchorNode;
      let block: HTMLElement | null = null;
      while (n && n !== dom) {
        if (n instanceof HTMLElement && n.hasAttribute("data-content-type")) {
          block = n;
          break;
        }
        n = n.parentNode;
      }
      if (!block || !TEXT.has(block.getAttribute("data-content-type") || ""))
        return clear();
      const card = block.querySelector(
        '[data-page-mention-id], [contenteditable="false"]',
      );
      if (!card) return clear();
      const bt = (block.textContent || "").trim();
      const ct = (card.textContent || "").trim();
      if (bt && bt !== ct) return clear(); // real prose around a card → fine
      if (activeBlock === block) return; // same line, already shown
      activeBlock = block;
      const r = block.getBoundingClientRect();
      setCardLineHint({
        top: r.top,
        left: r.left,
        width: r.width,
        height: r.height,
      });
    };
    document.addEventListener("selectionchange", onSel);
    return () => {
      document.removeEventListener("selectionchange", onSel);
      activeBlock = null;
      setCardLineHint(null);
    };
  }, [editor, editable]);

  // Rendered as React overlays (NOT a class on the ProseMirror block, which
  // ProseMirror strips on its next redraw): a pulsing red ring over the
  // card-only line plus a tooltip telling the user to press Enter.
  const cardLineTooltip = cardLineHint ? (
    <>
      {/* small pulsing red "ping" dot just left of the card-only line */}
      <div
        data-testid="card-line-ping"
        aria-hidden
        className="fixed z-[9998] pointer-events-none"
        style={{
          top: cardLineHint.top + cardLineHint.height / 2 - 5,
          left: Math.max(4, cardLineHint.left - 18),
        }}
      >
        <span className="relative flex h-2.5 w-2.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-75" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-600" />
        </span>
      </div>
      {/* tooltip telling the user how to get an editable line */}
      <div
        data-testid="card-line-hint"
        role="status"
        className="fixed z-[9999] -translate-y-full pointer-events-none select-none rounded-md bg-red-600 px-2 py-1 text-xs font-medium text-white shadow-lg"
        style={{ top: cardLineHint.top - 4, left: cardLineHint.left }}
      >
        Press Enter to add an editable line
      </div>
    </>
  ) : null;

  // Floating busy pill for slash-command inserts that wait on the server before
  // their block appears (e.g. /database). Fixed + centered so it's the same in
  // either render branch.
  const slashBusyPill = slashBusy ? (
    <BusyPill
      label={slashBusy}
      className="fixed bottom-6 left-1/2 z-[9999] -translate-x-1/2"
    />
  ) : null;

  // No comments — simple editor
  if (!showComments || !currentUserId) {
    return (
      <DatabaseEmbedContext.Provider value={embedContext}>
        <PageLinkContext.Provider value={pageLinkContext}>
          <SyncedBlockContext.Provider value={pageLinkContext}>
            <style>{fileBlockStyles}</style>
            <ConnectionBanner
              status={status}
              syncTimedOut={syncTimedOut}
              graceElapsed={connectGraceElapsed}
            />
            <div
              className="blocknote-wrapper min-h-[30vh]"
              onPaste={handleEditorPaste}
              onMouseDownCapture={handleWrapperMouseDownCapture}
              onClick={handleWrapperClick}
            >
              {cardLineTooltip}
              {slashBusyPill}
              <BlockNoteView
                editor={editor}
                editable={editable}
                theme={resolvedTheme === "dark" ? "dark" : "light"}
                onChange={handleChange}
                slashMenu={false}
                formattingToolbar={onCommentRequest ? false : undefined}
              >
                {mentionMenu}
                {pageMentionMenu}
                {figureMenu}
                {slashMenu}
                {onCommentRequest &&
                  customFormattingToolbar.formattingToolbar?.()}
              </BlockNoteView>
            </div>
            {orgId && (
              <SyncedBlockPickerDialog
                open={syncedDialogOpen}
                onOpenChange={setSyncedDialogOpen}
                orgId={orgId}
                onSelect={handleSyncedSelected}
              />
            )}
            {orgSlug && (
              <SyncedStatusDialog
                open={syncedStatusOpen}
                onOpenChange={setSyncedStatusOpen}
                pageId={pageId}
                orgSlug={orgSlug}
              />
            )}
            <ImagePickerDialog
              open={imagePickerOpen}
              onOpenChange={setImagePickerOpen}
              onSelect={handleImageReferenceSelected}
            />
          </SyncedBlockContext.Provider>
        </PageLinkContext.Provider>
      </DatabaseEmbedContext.Provider>
    );
  }

  // With comments: use renderEditor=false for custom layout (like commit 9b29e7e)
  return (
    <DatabaseEmbedContext.Provider value={embedContext}>
      <PageLinkContext.Provider value={pageLinkContext}>
        <SyncedBlockContext.Provider value={pageLinkContext}>
          <ConnectionBanner
            status={status}
            syncTimedOut={syncTimedOut}
            graceElapsed={connectGraceElapsed}
          />
          <div
            className="blocknote-comments-wrapper min-h-[30vh]"
            onPaste={handleEditorPaste}
            onMouseDownCapture={handleWrapperMouseDownCapture}
            onClick={handleWrapperClick}
          >
            {cardLineTooltip}
            {slashBusyPill}
            <style>{fileBlockStyles}</style>
            <style>{`
        /* Notion-style yellow highlight for commented text */
        .bn-thread-mark:not([data-orphan="true"]) {
          background: rgba(255, 212, 0, 0.35) !important;
          border-bottom: 2px solid rgba(255, 196, 0, 0.7) !important;
          padding-bottom: 1px;
          cursor: pointer;
          transition: background 0.15s ease;
        }
        /* Active/selected thread mark - stronger highlight */
        .bn-thread-mark-selected,
        .bn-thread-mark:not([data-orphan="true"]):hover {
          background: rgba(255, 196, 0, 0.55) !important;
          border-bottom-color: rgba(255, 180, 0, 0.9) !important;
        }
        /* Dark mode adjustments */
        [data-color-scheme="dark"] .bn-thread-mark:not([data-orphan="true"]) {
          background: rgba(255, 212, 0, 0.25) !important;
          border-bottom: 2px solid rgba(255, 196, 0, 0.6) !important;
        }
        [data-color-scheme="dark"] .bn-thread-mark-selected,
        [data-color-scheme="dark"] .bn-thread-mark:not([data-orphan="true"]):hover {
          background: rgba(255, 196, 0, 0.45) !important;
        }
        /* Sidebar thread hover - highlight effect */
        .bn-threads-sidebar .bn-thread:hover {
          background: hsl(var(--muted)) !important;
        }
      `}</style>
            <BlockNoteView
              editor={editor}
              editable={editable}
              theme={resolvedTheme === "dark" ? "dark" : "light"}
              onChange={handleChange}
              slashMenu={false}
              comments={false}
              renderEditor={false}
            >
              {mentionMenu}
              {figureMenu}
              {slashMenu}
              <div className="flex flex-col md:flex-row">
                <div className="flex-1 min-w-0">
                  <BlockNoteViewEditor />
                  <FloatingComposerController />
                </div>
                <OrphanFilteredThreadsSidebar />
              </div>
            </BlockNoteView>
          </div>
          {orgId && (
            <SyncedBlockPickerDialog
              open={syncedDialogOpen}
              onOpenChange={setSyncedDialogOpen}
              orgId={orgId}
              onSelect={handleSyncedSelected}
            />
          )}
          {orgSlug && (
            <SyncedStatusDialog
              open={syncedStatusOpen}
              onOpenChange={setSyncedStatusOpen}
              pageId={pageId}
              orgSlug={orgSlug}
            />
          )}
          <ImagePickerDialog
            open={imagePickerOpen}
            onOpenChange={setImagePickerOpen}
            onSelect={handleImageReferenceSelected}
          />
        </SyncedBlockContext.Provider>
      </PageLinkContext.Provider>
    </DatabaseEmbedContext.Provider>
  );
}
