"use client";

import { useContext, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createReactInlineContentSpec } from "@blocknote/react";
import { defaultInlineContentSpecs, defaultBlockSpecs } from "@blocknote/core";
import { BlockNoteSchema } from "@blocknote/core";
import { DatabaseEmbed } from "./database-embed-block";
import { CalloutBlock } from "./callout-block";
import { PdfEmbedBlock } from "./pdf-embed-block";
import { WebBookmarkBlock } from "./web-bookmark-block";
import { FileBlockEnhanced } from "./file-block-enhanced";
import { NumberChartBlock } from "./number-chart-block";
import { TableOfContentsBlock } from "./toc-block";
import { FormBlock } from "./form-block";
import { BarChartBlock, LineChartBlock, DonutChartBlock } from "./chart-blocks";
import { LinkedViewBlock } from "./linked-view-block";
import { PageLinkBlock, PageLinkContext } from "./page-link-block";
import { workspacePageHref } from "@/lib/utils/page-slug";
import { getWorkspacePage } from "@/lib/actions/workspace";
import { SyncedBlock } from "./synced-block";
import { EmbedBlock } from "./embed-block";
import { BreadcrumbBlock } from "./breadcrumb-block";
import { ButtonBlock } from "./button-block";
import { EquationBlock } from "./equation-block";
import { withMultiColumn } from "@blocknote/xl-multi-column";
import { RenderStoredIcon } from "./render-stored-icon";
import { FileText } from "@phosphor-icons/react/dist/csr/FileText";
import { Image as ImageReferenceIcon } from "@phosphor-icons/react/dist/csr/Image";
import { getPendingPageCreate } from "@/lib/workspace/pending-page-creates";
import { useGlobalLoading } from "@/components/ui/global-loading-bar";

// Custom mention inline content spec
export const Mention = createReactInlineContentSpec(
  {
    type: "mention" as const,
    propSchema: {
      userId: { default: "" },
      userName: { default: "" },
    },
    content: "none",
  },
  {
    render: (props) => {
      return (
        <span
          className="inline-flex items-center bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 rounded px-1 py-0.5 text-sm font-medium cursor-default"
          data-mention-user-id={props.inlineContent.props.userId}
        >
          @{props.inlineContent.props.userName}
        </span>
      );
    },
  },
);

// Remove audio block — audio files should show as download-only (file block).
// Also remove the default file block — FileBlockEnhanced replaces it and
// adds size/mime labels parsed from the URL fragment that uploadWorkspaceFile
// now appends.
const {
  audio: _audio,
  file: _file,
  ...blockSpecsWithoutAudioAndFile
} = defaultBlockSpecs;

function PageMentionRenderer({
  pageId,
  pageTitle: storedTitle,
  pageIcon: storedIcon,
}: {
  pageId: string;
  pageTitle: string;
  pageIcon: string;
}) {
  const ctx = useContext(PageLinkContext);
  const router = useRouter();

  const cached = ctx.pages?.find((p) => p.id === pageId);
  const [liveTitle, setLiveTitle] = useState<string | null>(
    cached?.title ?? null,
  );
  const [liveIcon, setLiveIcon] = useState<string | null>(cached?.icon ?? null);
  const [deleted, setDeleted] = useState<boolean>(false);

  // Stale-while-revalidate: render cached snapshot instantly when
  // available, but ALWAYS fetch fresh in the background. PageLinkContext
  // is seeded from allChildren at page-render time; a child page
  // renamed after the parent's cache populated would otherwise stick at
  // the stale title. Background revalidation swaps in the live title
  // when the round-trip resolves.
  useEffect(() => {
    if (!pageId) return;
    let cancelled = false;
    void (async () => {
      // If this mention came from a /page slash command and createPage is
      // still in flight, its pageId is the optimistic id and is NOT in the
      // DB yet. Wait for the create to settle first; the stored title
      // ("New page") shows meanwhile.
      const pendingCreate = getPendingPageCreate(pageId);
      if (pendingCreate) {
        try {
          await pendingCreate;
        } catch {
          return;
        }
        if (cancelled) return;
      }
      // Single-shot, NO retry: after any in-flight create has been awaited
      // the row normally exists and resolves on the one hop. This kills the
      // ~16s retry storm an orphan triggered on every parent re-render.
      // On a null answer we DELIBERATELY do nothing (keep the cached title):
      // a null can also be a transient miss for a page that was just created
      // through a path that didn't register a pending-create (e.g. another
      // tab), and hiding a real, fresh page is far worse than leaving a
      // link whose title is briefly stale. Only an explicit archive flag
      // marks the mention deleted.
      const p = await getWorkspacePage(pageId, ctx.orgId, { retry: false });
      if (cancelled || !p) return;
      if ((p as unknown as { is_archived?: boolean }).is_archived) {
        setDeleted(true);
      } else {
        setLiveTitle(p.title);
        setLiveIcon(p.icon ?? null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pageId, ctx.orgId]);

  const displayTitle = liveTitle ?? (storedTitle || "New page");
  const displayIcon = liveIcon ?? storedIcon;

  // Standalone-mention detection: if the parent paragraph contains nothing
  // but this mention (no surrounding text, no other inline content), render
  // it as a block-style card so it visually reads as a page reference, not
  // a raw hyperlink. Otherwise (mid-paragraph mention inside prose) stay
  // inline. Runs on mount + via MutationObserver on the inline-content
  // parent so edits flip the layout in real time.
  const ref = useRef<HTMLSpanElement>(null);
  const [isStandalone, setIsStandalone] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const inlineContent = el.parentElement;
    if (!inlineContent) return;
    const check = () => {
      const elementSiblings = Array.from(inlineContent.children).filter(
        (c) => c !== el,
      );
      const textContent = (inlineContent.textContent ?? "").replace(
        el.textContent ?? "",
        "",
      );
      setIsStandalone(
        elementSiblings.length === 0 && textContent.trim().length === 0,
      );
    };
    check();
    const observer = new MutationObserver(check);
    observer.observe(inlineContent, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    return () => observer.disconnect();
  }, []);

  const loading = useGlobalLoading();
  const navigate = async () => {
    if (!pageId || !ctx.orgSlug || deleted) return;
    // If this mention came from a /page slash command in the same session
    // and createPage is still in flight, wait for it before pushing. The
    // pending registry resolves the moment createPage settles, so this is
    // typically a no-op (user takes >500ms to mouse over); only the
    // click-within-200ms-of-slash case defers — and that defer is far
    // better than the previous "navigate, route 404s after 13s" outcome.
    // While waiting, push the global loading bar so the click does not
    // read as "frozen" or "didn't register".
    const pending = getPendingPageCreate(pageId);
    if (pending) await loading.withLoading(pending);
    // Cover the RSC fetch for the new route too — without this the user
    // sees the same lull between click and first paint that started this
    // whole UX bug report.
    loading.start();
    router.push(
      workspacePageHref(ctx.orgSlug, { id: pageId, title: displayTitle }),
    );
    // Best-effort: clear after a tick so even slow route fetches don't
    // leave the bar pinned. Pathname-change effect in the provider also
    // hard-resets, so this is just a backstop.
    setTimeout(() => loading.done(), 800);
  };

  if (deleted) {
    // Target page was archived — render nothing visible. The marker stays
    // in the document so BlockNote's inline content invariants hold, but
    // the user no longer sees a dangling strikethrough reference to a
    // page they already deleted. The data attribute lets CSS collapse
    // any paragraph block whose only content is dead mentions.
    return (
      <span
        ref={ref}
        className="hidden"
        aria-hidden
        data-page-mention-id={pageId}
        data-page-mention-deleted="true"
      />
    );
  }

  // Two render modes:
  //   - standalone: paragraph contains nothing but this mention → render as
  //     a Notion-style block bar (no border, subtle bg tint, prominent icon,
  //     underlined title). Matches the "linked page" treatment users see
  //     in Notion when a page reference sits on its own line.
  //   - inline: mid-paragraph mention inside prose → small underlined pill
  //     so the text flow isn't broken up.
  const cardClass =
    "group/page-mention flex w-full items-center gap-3 px-4 py-2 my-0.5 rounded-md bg-muted/30 cursor-pointer text-foreground hover:bg-muted/50 transition-colors no-underline";
  const inlineClass =
    "group/page-mention inline-flex items-baseline gap-1 rounded px-1 py-0.5 cursor-pointer text-foreground/90 hover:bg-muted/60 hover:text-foreground transition-colors";

  // Always render a flat Phosphor FileText regardless of the page's
  // stored icon (emoji, "icon:Name:color" ref, or empty). The mention
  // block-bar surfaces in the editor body — competing icons next to
  // each other (one page's 📦 emoji, another's red cube, another's
  // calendar) made the document chrome noisy. A single monochrome
  // outline matches the sub-pages grid treatment so every page
  // reference reads as the same UI primitive.
  const iconNode = (
    <FileText
      className={
        isStandalone
          ? "h-5 w-5 text-muted-foreground/70"
          : "h-3.5 w-3.5 text-muted-foreground/70"
      }
    />
  );

  return (
    <span
      ref={ref}
      className={isStandalone ? cardClass : inlineClass}
      data-page-mention-id={pageId}
      data-standalone={isStandalone || undefined}
      role="link"
      tabIndex={0}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        void navigate();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          void navigate();
        }
      }}
    >
      <span
        className={
          isStandalone
            ? "shrink-0 inline-flex items-center"
            : "self-center inline-flex items-center text-muted-foreground/70"
        }
      >
        {iconNode}
      </span>
      <span
        className={
          isStandalone
            ? "text-[15px] font-medium truncate underline decoration-muted-foreground/40 underline-offset-[3px] group-hover/page-mention:decoration-foreground/70 transition-colors"
            : "border-b border-muted-foreground/30 group-hover/page-mention:border-foreground/60 transition-colors"
        }
      >
        {displayTitle}
      </span>
    </span>
  );
}

// Page mention inline content spec
export const PageMention = createReactInlineContentSpec(
  {
    type: "pageMention" as const,
    propSchema: {
      pageId: { default: "" },
      pageTitle: { default: "" },
      pageIcon: { default: "" },
    },
    content: "none",
  },
  {
    render: (props) => (
      <PageMentionRenderer
        pageId={props.inlineContent.props.pageId}
        pageTitle={props.inlineContent.props.pageTitle}
        pageIcon={props.inlineContent.props.pageIcon}
      />
    ),
  },
);

// Figure reference (`&` trigger). Points at an image block already placed on
// the page and renders an inline "Figure N"-style pill. Clicking it dispatches
// a window event that the page shell listens for to open the right-side lens
// panel (image shown beside the prose). The display label is the image's own
// caption — manual numbering, exactly what the author typed (e.g. "Figure 1").
// `&` is deliberate: unlike `#`/`*`, it has no markdown shortcut to clash with.
export const FIGURE_LENS_EVENT = "workspace:figure-lens";

export interface FigureLensDetail {
  url: string;
  caption: string;
  imageBlockId: string;
}

function FigureRefRenderer({
  imageBlockId,
  caption,
  url,
}: {
  imageBlockId: string;
  caption: string;
  url: string;
}) {
  const label = caption.trim() || "Figure";
  const [hover, setHover] = useState(false);
  const [thumbBroken, setThumbBroken] = useState(false);
  const open = () => {
    if (!url) return;
    window.dispatchEvent(
      new CustomEvent<FigureLensDetail>(FIGURE_LENS_EVENT, {
        detail: { url, caption: label, imageBlockId },
      }),
    );
  };
  return (
    <span
      className="group/figure-ref relative inline-flex items-baseline gap-1 rounded px-1 py-0.5 cursor-pointer text-foreground/90 hover:bg-muted/60 hover:text-foreground transition-colors align-baseline"
      data-figure-ref-id={imageBlockId}
      role="button"
      tabIndex={0}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        open();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
        }
      }}
    >
      <span className="self-center inline-flex items-center text-muted-foreground/70">
        <ImageReferenceIcon className="h-3.5 w-3.5" />
      </span>
      <span className="border-b border-muted-foreground/30 group-hover/figure-ref:border-foreground/60 transition-colors">
        {label}
      </span>
      {/* Hover preview — a small thumbnail so you get the idea without opening
          the lens. contentEditable=false keeps ProseMirror out of it. */}
      {hover && url && !thumbBroken && (
        <span
          contentEditable={false}
          className="absolute left-0 top-full z-50 mt-1 block rounded-md border bg-popover p-1 shadow-lg"
          data-testid="figure-ref-thumb"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={url}
            alt={label}
            onError={() => setThumbBroken(true)}
            className="block max-h-40 max-w-[240px] rounded"
          />
        </span>
      )}
    </span>
  );
}

// Figure reference inline content spec
export const FigureRef = createReactInlineContentSpec(
  {
    type: "figureRef" as const,
    propSchema: {
      imageBlockId: { default: "" },
      caption: { default: "" },
      url: { default: "" },
    },
    content: "none",
  },
  {
    render: (props) => (
      <FigureRefRenderer
        imageBlockId={props.inlineContent.props.imageBlockId}
        caption={props.inlineContent.props.caption}
        url={props.inlineContent.props.url}
      />
    ),
  },
);

// Updated schema with page mention support + multi-column (Notion-style columns)
const baseSchema = BlockNoteSchema.create({
  blockSpecs: {
    ...blockSpecsWithoutAudioAndFile,
    file: FileBlockEnhanced(),
    databaseEmbed: DatabaseEmbed(),
    callout: CalloutBlock(),
    pdfEmbed: PdfEmbedBlock(),
    webBookmark: WebBookmarkBlock(),
    numberChart: NumberChartBlock(),
    tableOfContents: TableOfContentsBlock(),
    formBlock: FormBlock(),
    barChart: BarChartBlock(),
    lineChart: LineChartBlock(),
    donutChart: DonutChartBlock(),
    linkedView: LinkedViewBlock(),
    pageLink: PageLinkBlock(),
    syncedBlock: SyncedBlock(),
    embed: EmbedBlock(),
    breadcrumb: BreadcrumbBlock(),
    actionButton: ButtonBlock(),
    equation: EquationBlock(),
  },
  inlineContentSpecs: {
    ...defaultInlineContentSpecs,
    mention: Mention,
    pageMention: PageMention,
    figureRef: FigureRef,
  },
});

export const mentionSchema = withMultiColumn(baseSchema);

// Type for mention suggestion items
export interface MentionSuggestionItem {
  id: string;
  name: string;
}

// Type for page suggestion items
export interface PageSuggestionItem {
  id: string;
  title: string;
  icon: string | null;
}

// Get mention items filtered by query
export function getMentionItems(
  people: { id: string; name: string }[],
  query: string,
): MentionSuggestionItem[] {
  const lower = query.toLowerCase();
  return people.filter((p) => p.name.toLowerCase().includes(lower)).slice(0, 8);
}

// Get page items filtered by query
export function getPageMentionItems(
  pages: { id: string; title: string; icon: string | null }[],
  query: string,
): PageSuggestionItem[] {
  const lower = query.toLowerCase();
  return pages
    .filter((p) => p.title && p.title.toLowerCase().includes(lower))
    .slice(0, 8);
}
