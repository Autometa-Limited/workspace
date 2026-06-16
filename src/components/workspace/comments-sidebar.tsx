"use client";

import { useState, useEffect, useRef, useTransition, useCallback } from "react";
import type { PageComment, CommentAttachment } from "@/lib/actions/comments";
import {
  createPageComment,
  updatePageComment,
  deletePageComment,
  resolveComment,
} from "@/lib/actions/comments";
import { uploadWorkspaceFile } from "@/lib/actions/workspace";
import { rangeFromAnchor } from "@/lib/utils/comment-anchor";
import {
  listReactionsForComments,
  type ReactionSummary,
} from "@/lib/actions/reactions";
import { CommentReactionsBar } from "./comment-reactions-bar";
import {
  flashHighlightBlock,
  clearFlashHighlight,
  getEditorEl,
  findQuotedRange,
} from "./comment-highlights";
import {
  createNotification,
  sendWorkspaceAlert,
} from "@/lib/workspace/notify";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ChatCircle as MessageSquare } from "@phosphor-icons/react/dist/csr/ChatCircle";
import { PaperPlaneTilt as Send } from "@phosphor-icons/react/dist/csr/PaperPlaneTilt";
import { X } from "@phosphor-icons/react/dist/csr/X";
import { Check } from "@phosphor-icons/react/dist/csr/Check";
import { ArrowCounterClockwise as RotateCcw } from "@phosphor-icons/react/dist/csr/ArrowCounterClockwise";
import { Trash as Trash2 } from "@phosphor-icons/react/dist/csr/Trash";
import { PencilSimple as Pencil } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { ArrowUUpLeft as Reply } from "@phosphor-icons/react/dist/csr/ArrowUUpLeft";
import { Quotes as Quote } from "@phosphor-icons/react/dist/csr/Quotes";
import { FileText } from "@phosphor-icons/react/dist/csr/FileText";
import { Paperclip } from "@phosphor-icons/react/dist/csr/Paperclip";
import { Download } from "@phosphor-icons/react/dist/csr/Download";
import { Play } from "@phosphor-icons/react/dist/csr/Play";
import { Image as ImageIcon } from "@phosphor-icons/react/dist/csr/Image";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

// Image paste handler — used by every comment textarea (new, edit, reply).
// Detects an image on the clipboard, uploads it via the same path as the
// file picker, and appends the resulting URL to the in-progress
// attachment list. If the clipboard has no image, the default text paste
// is allowed to proceed.
async function pasteImageToComment(
  e: React.ClipboardEvent<HTMLTextAreaElement>,
  pageId: string,
  setIsUploading: (v: boolean) => void,
  appendAttachment: (att: CommentAttachment) => void,
): Promise<void> {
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
  const IMAGE_LIMIT = 10 * 1024 * 1024;
  if (imageFile.size > IMAGE_LIMIT) {
    toast.error("Pasted image too large. Must be under 10 MB.");
    return;
  }
  setIsUploading(true);
  try {
    const ext = imageFile.type.split("/")[1] || "png";
    const filename = `pasted-${Date.now()}.${ext}`;
    const namedFile = new File([imageFile], filename, {
      type: imageFile.type,
    });
    const fd = new FormData();
    fd.append("file", namedFile);
    fd.append("pageId", pageId);
    const result = await uploadWorkspaceFile(fd);
    if (result) {
      appendAttachment({
        url: result.url,
        name: filename,
        type: "image",
        size: imageFile.size,
      });
    }
  } finally {
    setIsUploading(false);
  }
}

interface CommentsSidebarProps {
  pageId: string;
  pageTitle?: string;
  currentUserId: string;
  currentUserName?: string;
  orgId: string;
  orgSlug: string;
  people?: { id: string; name: string }[];
  selectedText?: string | null;
  selectedAnchor?: import("@/lib/utils/comment-anchor").CommentAnchor | null;
  onClearSelection?: () => void;
  /** Called when comments list changes — parent gets quoted texts for highlighting */
  onCommentsChange?: (quotedTexts: string[]) => void;
  /** Called when a comment is clicked — parent highlights that text in editor */
  onCommentClick?: (quotedText: string | null) => void;
  /** Render inline (no sidebar wrapper) for database row detail */
  inline?: boolean;
  onClose?: () => void;
  comments: PageComment[];
  setComments: React.Dispatch<React.SetStateAction<PageComment[]>>;
  invalidateInFlightLoad: () => void;
  notifyCommentMutation?: () => void;
}

function timeAgo(dateStr: string): string {
  const now = new Date();
  const date = new Date(dateStr);
  const seconds = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function renderContentWithMentions(
  content: string,
  people?: { id: string; name: string }[],
) {
  if (!people || !content.includes("@")) return content;

  const parts: (string | React.ReactElement)[] = [];
  const mentionRegex = /@(\w[\w\s]*?\w)/g;
  let lastIndex = 0;
  let match;

  while ((match = mentionRegex.exec(content)) !== null) {
    const mentionName = match[1];
    const person = people.find(
      (p) => p.name.toLowerCase() === mentionName.toLowerCase(),
    );

    if (person) {
      if (match.index > lastIndex) {
        parts.push(content.slice(lastIndex, match.index));
      }
      parts.push(
        <span
          key={match.index}
          className="text-primary font-medium bg-primary/10 rounded px-0.5"
        >
          @{person.name}
        </span>,
      );
      lastIndex = match.index + match[0].length;
    }
  }

  if (lastIndex < content.length) {
    parts.push(content.slice(lastIndex));
  }

  return parts.length > 0 ? <>{parts}</> : content;
}

function CommentItem({
  comment,
  replies,
  currentUserId,
  parentPageId,
  people,
  isActive,
  isOrphaned,
  onReply,
  onUpdate,
  onDelete,
  onResolve,
  onClick,
  onOpenLightbox,
  reactionsByComment,
}: {
  comment: PageComment;
  replies: PageComment[];
  currentUserId: string;
  parentPageId: string;
  people?: { id: string; name: string }[];
  isActive?: boolean;
  isOrphaned?: boolean;
  onReply: (commentId: string) => void;
  // Edit can now include attachments (image/video/file). Passing
  // undefined leaves the existing attachments alone (matches the
  // server action's "absent → preserve" contract); passing [] clears
  // them; passing a fresh array replaces them.
  onUpdate: (
    commentId: string,
    content: string,
    attachments?: CommentAttachment[],
  ) => void;
  onDelete: (commentId: string) => void;
  onResolve: (commentId: string, resolved: boolean) => void;
  onClick?: () => void;
  onOpenLightbox?: (att: CommentAttachment) => void;
  // Map of commentId → its reactions. The parent batches the fetch
  // for every visible comment so we render with hydrated data and
  // CommentReactionsBar can manage optimistic toggles from there.
  reactionsByComment?: Record<string, ReactionSummary[]>;
}) {
  // Inline edit state — only one comment / reply can be in edit mode at
  // a time within this card. Owner-only at the UI layer; the server
  // action is also owner-gated as a defence in depth.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [editAttachments, setEditAttachments] = useState<CommentAttachment[]>(
    [],
  );
  const [isEditUploading, setIsEditUploading] = useState(false);
  const editFileInputRef = useRef<HTMLInputElement>(null);

  const startEdit = (id: string, current: string) => {
    setEditingId(id);
    setEditText(current);
    // Seed edit-mode attachments from the live comment so users can
    // remove existing ones or add more without losing what's there.
    setEditAttachments([...(comment.attachments || [])]);
  };
  const cancelEdit = () => {
    setEditingId(null);
    setEditText("");
    setEditAttachments([]);
  };
  const saveEdit = (id: string) => {
    const next = editText.trim();
    // Allow saving if EITHER text or attachments are present — a
    // comment with just an image is valid.
    if (!next && editAttachments.length === 0) return;
    onUpdate(id, next, editAttachments);
    setEditingId(null);
    setEditText("");
    setEditAttachments([]);
  };

  const handleEditAttachFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const IMAGE_LIMIT = 10 * 1024 * 1024;
    const VIDEO_LIMIT = 50 * 1024 * 1024;
    const FILE_LIMIT = 20 * 1024 * 1024;

    const isImage = file.type.startsWith("image/");
    const isVideo = file.type.startsWith("video/");
    const limit = isImage ? IMAGE_LIMIT : isVideo ? VIDEO_LIMIT : FILE_LIMIT;
    const limitLabel = isImage ? "10 MB" : isVideo ? "50 MB" : "20 MB";

    if (file.size > limit) {
      toast.error(
        `File too large. ${
          isImage ? "Images" : isVideo ? "Videos" : "Files"
        } must be under ${limitLabel}.`,
      );
      if (editFileInputRef.current) editFileInputRef.current.value = "";
      return;
    }

    setIsEditUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("pageId", parentPageId);
      const result = await uploadWorkspaceFile(fd);
      if (result) {
        const attachType: CommentAttachment["type"] = isImage
          ? "image"
          : isVideo
            ? "video"
            : "file";
        setEditAttachments((prev) => [
          ...prev,
          {
            url: result.url,
            name: file.name,
            type: attachType,
            size: file.size,
          },
        ]);
      }
    } finally {
      setIsEditUploading(false);
      if (editFileInputRef.current) editFileInputRef.current.value = "";
    }
  };
  const isOwner = comment.author_id === currentUserId;
  const authorName = comment.author?.name || "Unknown";
  const initials = authorName
    .split(" ")
    .map((n) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div
      data-comment-card-id={comment.id}
      className={cn(
        "group rounded-lg border p-3 transition-colors cursor-pointer",
        comment.resolved
          ? "border-muted bg-muted/30 opacity-60"
          : isActive
            ? "border-yellow-500/50 bg-yellow-500/10 ring-1 ring-yellow-500/30"
            : "border-border bg-card hover:bg-accent/50",
      )}
      onClick={onClick}
      onMouseEnter={() => {
        if (comment.quoted_text)
          flashHighlightBlock(comment.quoted_text, false);
      }}
      onMouseLeave={() => {
        clearFlashHighlight();
      }}
    >
      {/* Child page label - shown when comment is from a sub-page */}
      {comment.page?.title && comment.page_id !== parentPageId && (
        <div className="flex items-center gap-1 mb-1.5 text-[10px] text-muted-foreground/70 bg-muted/50 rounded px-1.5 py-0.5 w-fit">
          <FileText className="h-2.5 w-2.5" />
          <span>{comment.page.title}</span>
        </div>
      )}

      {/* Quoted text */}
      {comment.quoted_text && (
        <div
          className={cn(
            "flex items-start gap-1.5 mb-2 text-xs rounded px-2 py-1.5 border-l-2",
            isOrphaned
              ? "text-muted-foreground/70 bg-muted/40 border-muted-foreground/30"
              : "text-muted-foreground bg-yellow-500/10 border-yellow-500/40",
          )}
        >
          <Quote className="h-3 w-3 mt-0.5 shrink-0 rotate-180" />
          <span className="line-clamp-2 italic flex-1">
            {comment.quoted_text}
          </span>
          {isOrphaned && (
            <span
              title="This comment's anchor text is not in the page body. Most likely the original text was not fully imported."
              className="shrink-0 text-[9px] uppercase tracking-wide px-1 py-0.5 rounded bg-muted-foreground/10 text-muted-foreground/70"
            >
              Not in text
            </span>
          )}
        </div>
      )}

      {/* Header */}
      <div className="flex items-start gap-2">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-medium text-primary">
          {initials}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium truncate">{authorName}</span>
            <span className="text-xs text-muted-foreground">
              {timeAgo(comment.created_at)}
            </span>
          </div>
          {editingId === comment.id ? (
            <div
              className="mt-1 space-y-2"
              onClick={(e) => e.stopPropagation()}
            >
              <Textarea
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                onPaste={(e) =>
                  pasteImageToComment(
                    e,
                    parentPageId,
                    setIsEditUploading,
                    (att) => setEditAttachments((prev) => [...prev, att]),
                  )
                }
                onKeyDown={(e) => {
                  // Submit on ⌘/Ctrl+Enter, cancel on Escape — matches
                  // the new-comment composer's keyboard semantics.
                  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                    e.preventDefault();
                    saveEdit(comment.id);
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    cancelEdit();
                  }
                }}
                rows={3}
                autoFocus
                className="text-sm"
              />

              {/* Attachment thumbnails — same shape as the new-comment
                  composer so users see one consistent affordance for
                  add/remove across both flows. */}
              {editAttachments.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {editAttachments.map((att, i) => (
                    <div
                      key={i}
                      className="relative group/eatt rounded-md overflow-hidden border"
                      title={att.name}
                    >
                      {att.type === "image" ? (
                        <img
                          src={att.url}
                          alt={att.name}
                          width={64}
                          height={64}
                          loading="lazy"
                          decoding="async"
                          className="h-16 w-16 object-cover"
                        />
                      ) : att.type === "video" ? (
                        <div className="h-16 w-16 bg-muted flex flex-col items-center justify-center gap-1">
                          <Play className="h-5 w-5 text-muted-foreground" />
                          <span className="text-[8px] text-muted-foreground truncate w-14 text-center px-1">
                            {att.name}
                          </span>
                        </div>
                      ) : (
                        <div className="h-16 w-16 bg-muted flex flex-col items-center justify-center gap-1 p-1">
                          <FileText className="h-5 w-5 text-muted-foreground" />
                          <span className="text-[8px] text-muted-foreground truncate w-full text-center">
                            {att.name}
                          </span>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setEditAttachments((prev) =>
                            prev.filter((_, idx) => idx !== i),
                          )
                        }
                        className="absolute top-0.5 right-0.5 h-5 w-5 rounded-full bg-black/60 text-white text-[10px] leading-none flex items-center justify-center opacity-0 group-hover/eatt:opacity-100 transition-opacity"
                        aria-label="Remove attachment"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <input
                ref={editFileInputRef}
                type="file"
                accept="image/*,video/*,application/pdf"
                onChange={handleEditAttachFile}
                className="hidden"
              />

              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => saveEdit(comment.id)}
                  disabled={
                    isEditUploading ||
                    (!editText.trim() && editAttachments.length === 0)
                  }
                >
                  {isEditUploading ? "Uploading…" : "Save"}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs text-muted-foreground"
                  onClick={cancelEdit}
                  disabled={isEditUploading}
                >
                  Cancel
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs text-muted-foreground"
                  onClick={() => editFileInputRef.current?.click()}
                  disabled={isEditUploading}
                  title="Attach image, video, or file"
                >
                  <Paperclip className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ) : (
            comment.content && (
              <p className="text-sm mt-1 whitespace-pre-wrap break-words">
                {renderContentWithMentions(comment.content, people)}
                {comment.updated_at &&
                  comment.created_at &&
                  comment.updated_at !== comment.created_at && (
                    <span className="ml-1 text-[10px] text-muted-foreground/70 italic">
                      (edited)
                    </span>
                  )}
              </p>
            )
          )}

          {/* Attachments */}
          {comment.attachments && comment.attachments.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-2">
              {comment.attachments.map((att, i) => (
                <button
                  key={i}
                  onClick={() => onOpenLightbox?.(att)}
                  className="relative group/att rounded-md overflow-hidden border hover:ring-2 hover:ring-primary/40 transition-all"
                  title={att.name}
                >
                  {att.type === "image" ? (
                    <img
                      src={att.url}
                      alt={att.name}
                      width={80}
                      height={80}
                      loading="lazy"
                      decoding="async"
                      className="h-20 w-20 object-cover"
                    />
                  ) : att.type === "video" ? (
                    <div className="h-20 w-20 bg-muted flex flex-col items-center justify-center gap-1">
                      <Play className="h-6 w-6 text-muted-foreground" />
                      <span className="text-[9px] text-muted-foreground truncate w-16 text-center px-1">
                        {att.name}
                      </span>
                    </div>
                  ) : (
                    <div className="h-20 w-20 bg-muted flex flex-col items-center justify-center gap-1 p-2">
                      <FileText className="h-6 w-6 text-muted-foreground" />
                      <span className="text-[9px] text-muted-foreground truncate w-full text-center">
                        {att.name}
                      </span>
                    </div>
                  )}
                  <div className="absolute inset-0 bg-black/0 group-hover/att:bg-black/20 transition-colors flex items-center justify-center">
                    <Download className="h-4 w-4 text-white opacity-0 group-hover/att:opacity-100 transition-opacity" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Reactions bar — emoji chips + add-reaction button. Shows
          only when the viewer is signed in (we need their id for
          optimistic toggling). The bar handles its own server
          action calls so the parent doesn't need to thread
          handlers per-comment. */}
      {currentUserId && !comment.resolved && (
        <CommentReactionsBar
          commentId={comment.id}
          initialReactions={reactionsByComment?.[comment.id] ?? []}
          currentUserId={currentUserId}
        />
      )}

      {/* Actions — flex-wrap so a 4-button row (Reply / Resolve / Edit /
          Delete) doesn't push Delete off the visible right edge of the
          320px sidebar. Owner-only actions sit at the right; their
          dividing border separates them visually from the universal
          Reply/Resolve. */}
      <div className="flex flex-wrap items-center gap-1 mt-2 ml-9 opacity-0 group-hover:opacity-100 transition-opacity">
        {!comment.resolved && (
          <>
            <Button
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-xs text-muted-foreground"
              onClick={() => onReply(comment.id)}
            >
              <Reply className="h-3 w-3 mr-1" />
              Reply
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-xs text-muted-foreground"
              onClick={() => onResolve(comment.id, true)}
            >
              <Check className="h-3 w-3 mr-1" />
              Resolve
            </Button>
          </>
        )}
        {comment.resolved && (
          <Button
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-xs text-muted-foreground"
            onClick={() => onResolve(comment.id, false)}
          >
            <RotateCcw className="h-3 w-3 mr-1" />
            Re-open
          </Button>
        )}
        {isOwner && !comment.resolved && editingId !== comment.id && (
          <Button
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-xs text-muted-foreground"
            onClick={() => startEdit(comment.id, comment.content)}
          >
            <Pencil className="h-3 w-3 mr-1" />
            Edit
          </Button>
        )}
        {isOwner && (
          <Button
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
            onClick={() => onDelete(comment.id)}
          >
            <Trash2 className="h-3 w-3 mr-1" />
            Delete
          </Button>
        )}
      </div>

      {/* Replies */}
      {replies.length > 0 && (
        <div className="ml-9 mt-3 space-y-2 border-l-2 border-muted pl-3">
          {replies.map((reply) => {
            const replyName = reply.author?.name || "Unknown";
            const replyInitials = replyName
              .split(" ")
              .map((n) => n[0])
              .join("")
              .slice(0, 2)
              .toUpperCase();
            const replyIsOwner = reply.author_id === currentUserId;

            const isEditingReply = editingId === reply.id;
            return (
              <div
                key={reply.id}
                className="group/reply flex items-start gap-2"
              >
                <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-medium text-primary">
                  {replyInitials}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium">{replyName}</span>
                    <span className="text-[10px] text-muted-foreground">
                      {timeAgo(reply.created_at)}
                    </span>
                    {replyIsOwner && !isEditingReply && (
                      <>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-5 w-5 p-0 text-muted-foreground opacity-0 group-hover/reply:opacity-100"
                          onClick={() => startEdit(reply.id, reply.content)}
                          title="Edit"
                        >
                          <Pencil className="h-3 w-3" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-5 w-5 p-0 text-destructive opacity-0 group-hover/reply:opacity-100"
                          onClick={() => onDelete(reply.id)}
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </>
                    )}
                  </div>
                  {isEditingReply ? (
                    <div
                      className="mt-1 space-y-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Textarea
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        onPaste={(e) =>
                          pasteImageToComment(
                            e,
                            parentPageId,
                            setIsEditUploading,
                            (att) =>
                              setEditAttachments((prev) => [...prev, att]),
                          )
                        }
                        onKeyDown={(e) => {
                          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                            e.preventDefault();
                            saveEdit(reply.id);
                          } else if (e.key === "Escape") {
                            e.preventDefault();
                            cancelEdit();
                          }
                        }}
                        rows={2}
                        autoFocus
                        className="text-xs"
                      />
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          className="h-6 text-[11px] px-2"
                          onClick={() => saveEdit(reply.id)}
                          disabled={!editText.trim()}
                        >
                          Save
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 text-[11px] px-2 text-muted-foreground"
                          onClick={cancelEdit}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs mt-0.5 whitespace-pre-wrap break-words">
                      {renderContentWithMentions(reply.content, people)}
                      {reply.updated_at &&
                        reply.created_at &&
                        reply.updated_at !== reply.created_at && (
                          <span className="ml-1 text-[10px] text-muted-foreground/70 italic">
                            (edited)
                          </span>
                        )}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// @mention dropdown
function MentionDropdown({
  people,
  filter,
  onSelect,
  position,
}: {
  people: { id: string; name: string }[];
  filter: string;
  onSelect: (person: { id: string; name: string }) => void;
  position: { top: number; left: number };
}) {
  const filtered = people.filter((p) =>
    p.name.toLowerCase().includes(filter.toLowerCase()),
  );

  if (filtered.length === 0) return null;

  return (
    <div
      className="absolute z-50 w-52 rounded-md border bg-popover p-1 shadow-md"
      style={{ bottom: position.top, left: position.left }}
    >
      {filtered.slice(0, 6).map((person) => (
        <button
          key={person.id}
          className="flex items-center gap-2 w-full px-2 py-1.5 text-sm rounded hover:bg-muted transition-colors text-left"
          onMouseDown={(e) => {
            e.preventDefault();
            onSelect(person);
          }}
        >
          <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[9px] font-medium text-primary">
            {person.name
              .split(" ")
              .map((n) => n[0])
              .join("")
              .slice(0, 2)
              .toUpperCase()}
          </div>
          <span className="truncate">{person.name}</span>
        </button>
      ))}
    </div>
  );
}

export function CommentsSidebar({
  pageId,
  pageTitle,
  currentUserId,
  currentUserName,
  orgId,
  orgSlug,
  people,
  selectedText,
  selectedAnchor,
  onClearSelection,
  onCommentsChange,
  onCommentClick,
  inline,
  onClose,
  comments,
  setComments,
  invalidateInFlightLoad,
  notifyCommentMutation,
}: CommentsSidebarProps) {
  const [newComment, setNewComment] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [showResolved, setShowResolved] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [mentionFilter, setMentionFilter] = useState<string | null>(null);
  const [mentionStart, setMentionStart] = useState<number | null>(null);
  const [activeCommentId, setActiveCommentId] = useState<string | null>(null);
  const [pendingAttachments, setPendingAttachments] = useState<
    CommentAttachment[]
  >([]);
  const [isUploading, setIsUploading] = useState(false);
  const [lightbox, setLightbox] = useState<CommentAttachment | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Set of comment ids whose quoted_text cannot be found in the page body.
  // These comments imported fine but their anchor text is missing from the
  // script content (most commonly because of an incomplete Notion import).
  // We still show them in the sidebar, but with a visual "orphaned" badge so
  // users understand why clicking them doesn't jump anywhere.
  const [orphanedIds, setOrphanedIds] = useState<Set<string>>(new Set());
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  // Reactions for every loaded comment, batched on every comments
  // refetch to avoid N+1 reads. The Map shape lets CommentReactionsBar
  // pull its own initial state without a second roundtrip.
  const [reactionsByComment, setReactionsByComment] = useState<
    Record<string, ReactionSummary[]>
  >({});

  useEffect(() => {
    if (comments.length === 0) {
      setReactionsByComment({});
      return;
    }
    let cancelled = false;
    const ids = comments.map((c) => c.id);
    (async () => {
      try {
        const map = await listReactionsForComments(ids);
        if (!cancelled) setReactionsByComment(map);
      } catch (err) {
        console.warn("[CommentsSidebar] reactions load failed", err);
      }
    })();
    return () => {
      cancelled = true;
    };
    // Re-runs when the set of comment ids changes (new comment posted,
    // resolution toggle, etc.); avoids refetch on every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [comments.map((c) => c.id).join(",")]);

  // Detect orphaned comments — anchor text missing from the rendered body.
  // Runs after comments load + a short delay so the editor has a chance to
  // paint its content to the DOM. Re-runs whenever comments change.
  useEffect(() => {
    if (comments.length === 0) {
      setOrphanedIds(new Set());
      return;
    }
    let cancelled = false;
    const checkOrphans = () => {
      const editorEl = getEditorEl();
      if (!editorEl) return;
      // Skip the check while the editor body is still empty / not painted.
      // BlockNote can take well over the previous 1.5s budget on a cold
      // cache or slow hydration; a premature pass flagged every comment as
      // "NOT IN TEXT" until the next attempt. A truly empty page can't
      // carry comments (you can't anchor a quote against nothing) so this
      // skip is safe — the only effect is deferring evaluation while the
      // editor is still painting its blocks in.
      const blocks = editorEl.querySelectorAll("[data-id]");
      const text = (editorEl.textContent || "").trim();
      if (blocks.length === 0 && text.length < 5) return;

      const orphans = new Set<string>();
      for (const c of comments) {
        // A comment is "orphaned" only if neither the quoted-text matcher
        // (whole-string + head/tail bridging) nor the stored block-level
        // anchor can resolve a range against the current body. Mid-text
        // edits like "see if comment" → "see if X comment" used to flag
        // the comment as orphaned because the strict substring lookup
        // failed; using the same matcher findQuotedRange/rangeFromAnchor
        // use for rendering keeps the badge honest.
        let resolved = false;
        if (c.block_id && c.start_offset != null) {
          resolved =
            rangeFromAnchor(
              {
                blockId: c.block_id,
                startOffset: c.start_offset,
                endOffset: c.end_offset ?? c.start_offset,
              },
              c.quoted_text,
            ) !== null;
        }
        if (!resolved && c.quoted_text) {
          resolved = findQuotedRange(c.quoted_text) !== null;
        }
        if (!resolved && c.quoted_text) orphans.add(c.id);
      }
      if (!cancelled) setOrphanedIds(orphans);
    };

    // Multiple retries — editor render is async and the worst-case path
    // (cold cache + Phase 4a workspace_blocks reconstruction + slow
    // hydration) can take 4–5s. The earlier 400 / 1500 ms budget left
    // long-tail pages stuck on a false-positive "NOT IN TEXT" badge.
    const t1 = setTimeout(checkOrphans, 400);
    const t2 = setTimeout(checkOrphans, 1500);
    const t3 = setTimeout(checkOrphans, 3500);
    const t4 = setTimeout(checkOrphans, 6000);

    // Also re-check whenever the editor's DOM actually mutates — this
    // catches the moment content paints in, which is the real signal
    // (timers are a guess). Throttled so we don't re-evaluate on every
    // keystroke once the user starts editing.
    const editorEl = getEditorEl();
    let observer: MutationObserver | null = null;
    let throttleTimer: ReturnType<typeof setTimeout> | null = null;
    if (editorEl) {
      observer = new MutationObserver(() => {
        if (throttleTimer) return;
        throttleTimer = setTimeout(() => {
          throttleTimer = null;
          checkOrphans();
        }, 300);
      });
      observer.observe(editorEl, { childList: true, subtree: true });
    }

    return () => {
      cancelled = true;
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      clearTimeout(t4);
      if (throttleTimer) clearTimeout(throttleTimer);
      observer?.disconnect();
    };
  }, [comments]);

  // Auto-focus textarea when text is selected in editor
  useEffect(() => {
    if (selectedText) {
      textareaRef.current?.focus();
    }
  }, [selectedText]);

  // Notify parent of quoted texts whenever comments change
  useEffect(() => {
    if (onCommentsChange) {
      const quotedTexts = comments
        .filter((c) => !c.parent_comment_id && !c.resolved && c.quoted_text)
        .map((c) => c.quoted_text as string);
      onCommentsChange(quotedTexts);
    }
  }, [comments, onCommentsChange]);

  // Persistent comment highlights are now owned by useCommentHighlights in
  // the parent (workspace-page-client). Lifting them out of this component
  // means the editor highlights survive sidebar collapse — the previous
  // useEffect's cleanup tore down every CSS Highlight on unmount.

  // Inline comment popup state
  const [inlinePopup, setInlinePopup] = useState<{
    comment: PageComment;
    x: number;
    y: number;
  } | null>(null);
  const [inlineReply, setInlineReply] = useState("");

  // Click on editor text → check if it's commented text → show inline popup
  useEffect(() => {
    const commentedComments = comments.filter(
      (c) => !c.parent_comment_id && !c.resolved && c.quoted_text,
    );
    if (commentedComments.length === 0) return;

    const handleEditorClick = (e: MouseEvent) => {
      const editorEl = getEditorEl();
      if (!editorEl || !editorEl.contains(e.target as Node)) return;

      // Get text at click position
      const sel = globalThis.window?.getSelection?.();
      if (!sel || sel.rangeCount === 0) return;

      // Build full text map
      const walker = document.createTreeWalker(editorEl, NodeFilter.SHOW_TEXT);
      const textNodes: { node: Node; start: number }[] = [];
      let totalLen = 0;
      let n: Node | null;
      while ((n = walker.nextNode())) {
        textNodes.push({ node: n, start: totalLen });
        totalLen += (n.textContent || "").length;
      }
      const fullText = textNodes.map((t) => t.node.textContent || "").join("");
      const lowerFull = fullText.toLowerCase();

      // Find click position in full text
      const clickNode = sel.anchorNode;
      if (!clickNode || clickNode.nodeType !== Node.TEXT_NODE) return;
      const nodeEntry = textNodes.find((t) => t.node === clickNode);
      if (!nodeEntry) return;
      const clickPos = nodeEntry.start + sel.anchorOffset;

      // Check if click position falls within any comment's quoted text range
      for (const comment of commentedComments) {
        const qt = comment.quoted_text!;
        const parts = qt.split("...");
        const startFrag = (parts[0] || "").trim().replace(/[,.\s]+$/, "");
        if (startFrag.length < 4) continue;

        const startIdx = lowerFull.indexOf(startFrag.toLowerCase());
        if (startIdx === -1) continue;

        const endFrag = parts[1]
          ? parts[1]
              .trim()
              .replace(/^[,.\s]+/, "")
              .replace(/[,.\s]+$/, "")
          : "";
        let endIdx = startIdx + startFrag.length;
        if (endFrag.length >= 3) {
          const endSearch = lowerFull.indexOf(
            endFrag.toLowerCase(),
            startIdx + startFrag.length,
          );
          if (endSearch > startIdx) endIdx = endSearch + endFrag.length;
        }

        if (clickPos >= startIdx && clickPos <= endIdx) {
          // Show popup near click position
          setInlinePopup({
            comment,
            x: e.clientX,
            y: e.clientY,
          });
          setInlineReply("");
          setActiveCommentId(comment.id);
          // Scroll the matching comment card in the sidebar into view
          const card = document.querySelector(
            `[data-comment-card-id="${comment.id}"]`,
          );
          card?.scrollIntoView({ behavior: "smooth", block: "center" });
          e.preventDefault();
          e.stopPropagation();
          return;
        }
      }

      // Clicked outside any comment range — close popup
      setInlinePopup(null);
      setActiveCommentId(null);
    };

    document.addEventListener("click", handleEditorClick);
    return () => document.removeEventListener("click", handleEditorClick);
  }, [comments]);

  const handleInlineReplySubmit = async () => {
    if (!inlineReply.trim() || !inlinePopup) return;
    const content = inlineReply.trim();
    const parentId = inlinePopup.comment.id;
    const targetPageId = inlinePopup.comment.page_id;
    setInlineReply("");

    // Same optimistic insert pattern as the main composer — reply
    // appears in the popup / thread immediately, server roundtrip
    // happens in the background and swaps the placeholder for the
    // canonical row when it returns.
    const tempId =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `tmp-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const placeholder: PageComment = {
      id: tempId,
      page_id: targetPageId,
      author_id: currentUserId,
      content,
      quoted_text: null,
      parent_comment_id: parentId,
      resolved: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      attachments: [],
      author: { id: currentUserId, name: currentUserName || "You" },
      block_id: null,
      start_offset: null,
      end_offset: null,
    };
    invalidateInFlightLoad();
    setComments((prev) => [...prev, placeholder]);

    startTransition(async () => {
      const created = await createPageComment(targetPageId, content, parentId);
      if (created) {
        setComments((prev) => prev.map((c) => (c.id === tempId ? created : c)));
        notifyCommentMutation?.();
      } else {
        setComments((prev) => prev.filter((c) => c.id !== tempId));
        setInlineReply(content);
      }
      setInlinePopup(null);
    });
  };

  const topLevelComments = comments.filter((c) => !c.parent_comment_id);
  const getReplies = (commentId: string) =>
    comments.filter((c) => c.parent_comment_id === commentId);

  const openComments = topLevelComments.filter((c) => !c.resolved);
  const resolvedComments = topLevelComments.filter((c) => c.resolved);

  const extractMentionedIds = useCallback(
    (content: string): string[] => {
      if (!people) return [];
      const ids: string[] = [];
      const regex = /@(\w[\w\s]*?\w)/g;
      let match;
      while ((match = regex.exec(content)) !== null) {
        const person = people.find(
          (p) => p.name.toLowerCase() === match![1].toLowerCase(),
        );
        if (person && person.id !== currentUserId) {
          ids.push(person.id);
        }
      }
      return ids;
    },
    [people, currentUserId],
  );

  const handleAttachFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const IMAGE_LIMIT = 10 * 1024 * 1024; // 10 MB
    const VIDEO_LIMIT = 50 * 1024 * 1024; // 50 MB
    const FILE_LIMIT = 20 * 1024 * 1024; // 20 MB

    const isImage = file.type.startsWith("image/");
    const isVideo = file.type.startsWith("video/");
    const limit = isImage ? IMAGE_LIMIT : isVideo ? VIDEO_LIMIT : FILE_LIMIT;
    const limitLabel = isImage ? "10 MB" : isVideo ? "50 MB" : "20 MB";

    if (file.size > limit) {
      toast.error(
        `File too large. ${isImage ? "Images" : isVideo ? "Videos" : "Files"} must be under ${limitLabel}.`,
      );
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    setIsUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("pageId", pageId);
      const result = await uploadWorkspaceFile(fd);
      if (result) {
        const attachType: CommentAttachment["type"] = file.type.startsWith(
          "image/",
        )
          ? "image"
          : file.type.startsWith("video/")
            ? "video"
            : "file";
        setPendingAttachments((prev) => [
          ...prev,
          {
            url: result.url,
            name: file.name,
            type: attachType,
            size: file.size,
          },
        ]);
      }
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleSubmit = async () => {
    if (!newComment.trim() && pendingAttachments.length === 0) return;
    const content = newComment.trim();
    const quotedText = selectedText || undefined;
    const anchor = selectedAnchor || undefined;
    const attachments = [...pendingAttachments];
    setNewComment("");
    setPendingAttachments([]);
    onClearSelection?.();

    // Optimistic insert. Without this the UI sat with the input cleared
    // for the full server round-trip (~200-500ms minimum, sometimes
    // multi-second under cold function start), so users press
    // Cmd+Enter and stare at "where did my comment go" for 4-10s.
    // The placeholder uses a client-generated UUID — we swap it out
    // with the server's authoritative row when the await resolves
    // (resolved=true keeps the row id stable, which keeps any open
    // edit/reply state pinned to the right card across the swap).
    const tempId =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `tmp-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const placeholder: PageComment = {
      id: tempId,
      page_id: pageId,
      author_id: currentUserId,
      content,
      quoted_text: quotedText ?? null,
      parent_comment_id: replyTo || null,
      resolved: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      attachments,
      author: { id: currentUserId, name: currentUserName || "You" },
      block_id: anchor?.blockId ?? null,
      start_offset: anchor?.startOffset ?? null,
      end_offset: anchor?.endOffset ?? null,
    };
    invalidateInFlightLoad();
    setComments((prev) => [...prev, placeholder]);

    startTransition(async () => {
      const created = await createPageComment(
        pageId,
        content,
        replyTo || undefined,
        quotedText,
        attachments.length > 0 ? attachments : undefined,
        anchor,
      );
      if (created) {
        // Swap placeholder for the real row — keeps subsequent reads
        // (search, anchor matching, mention notifications) honest about
        // the canonical id rather than carrying the tempId forward.
        setComments((prev) => prev.map((c) => (c.id === tempId ? created : c)));
        notifyCommentMutation?.();

        // Send notifications for @mentions
        const mentionedIds = extractMentionedIds(content);
        const absolutePageUrl = `https://v2okr.vercel.app/workspace/${pageId}`;
        for (const personId of mentionedIds) {
          await createNotification(
            personId,
            orgId,
            "mention",
            `${currentUserName || "Someone"} mentioned you in a comment`,
            content.slice(0, 120),
            `/workspace/${pageId}`,
            {
              event: "comment",
              actorName: currentUserName || "Someone",
              pageTitle: pageTitle || "a page",
              pageUrl: absolutePageUrl,
            },
          );
        }

        // Note: page owner + thread participant notifications are handled server-side in createPageComment

        sendWorkspaceAlert(
          orgId,
          "comment",
          currentUserName || "Someone",
          mentionedIds,
          pageTitle || "a page",
          absolutePageUrl,
        ).catch((err) => console.error("sendWorkspaceAlert failed:", err));
      } else {
        // Server rejected the insert — drop the optimistic placeholder
        // and put the user's draft back in the composer so they can
        // retry without re-typing.
        setComments((prev) => prev.filter((c) => c.id !== tempId));
        setNewComment(content);
      }
      setReplyTo(null);
    });
  };

  const handleDelete = (commentId: string) => {
    // Optimistic remove — user clicks delete and the card disappears
    // immediately. We snapshot the slice we removed so a server-side
    // failure can put it back without losing nested replies.
    let removed: PageComment[] = [];
    setComments((prev) => {
      removed = prev.filter(
        (c) => c.id === commentId || c.parent_comment_id === commentId,
      );
      return prev.filter(
        (c) => c.id !== commentId && c.parent_comment_id !== commentId,
      );
    });
    invalidateInFlightLoad();
    startTransition(async () => {
      const ok = await deletePageComment(commentId);
      if (ok) {
        notifyCommentMutation?.();
      } else if (removed.length > 0) {
        // Restore — splice back in (order doesn't strictly matter
        // because the sidebar groups by parent on render, but the
        // append keeps the array predictable for any callers that
        // iterate it).
        setComments((prev) => [...prev, ...removed]);
      }
    });
  };

  const handleUpdate = (
    commentId: string,
    content: string,
    attachments?: CommentAttachment[],
  ) => {
    const trimmed = content.trim();
    // Either text OR attachments must be present — empty save is a no-op.
    if (!trimmed && (!attachments || attachments.length === 0)) return;

    // Optimistic update — bump updated_at locally so the UI reflects
    // the edit immediately. When attachments is undefined we keep the
    // existing array (matches the server action's "absent → preserve"
    // contract); when an array is passed, replace the field.
    const previous = comments;
    const now = new Date().toISOString();
    invalidateInFlightLoad();
    setComments((prev) =>
      prev.map((c) =>
        c.id === commentId
          ? {
              ...c,
              content: trimmed,
              updated_at: now,
              ...(attachments !== undefined ? { attachments } : {}),
            }
          : c,
      ),
    );
    startTransition(async () => {
      const ok = await updatePageComment(commentId, trimmed, attachments);
      if (!ok) {
        setComments(previous);
        return;
      }
      notifyCommentMutation?.();
    });
  };

  const handleResolve = (commentId: string, resolved: boolean) => {
    // Optimistic toggle — flips the badge instantly. Server call follows
    // and reverts only if it failed (e.g. permission rejected).
    const previousResolved = comments.find((c) => c.id === commentId)?.resolved;
    invalidateInFlightLoad();
    setComments((prev) =>
      prev.map((c) => (c.id === commentId ? { ...c, resolved } : c)),
    );
    startTransition(async () => {
      const ok = await resolveComment(commentId, resolved);
      if (ok) {
        notifyCommentMutation?.();
      } else if (previousResolved !== undefined) {
        setComments((prev) =>
          prev.map((c) =>
            c.id === commentId ? { ...c, resolved: previousResolved } : c,
          ),
        );
      }
    });
  };

  const handleReply = (commentId: string) => {
    setReplyTo(commentId);
    textareaRef.current?.focus();
  };

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setNewComment(val);

    // Detect @mention
    const cursorPos = e.target.selectionStart;
    const textBefore = val.slice(0, cursorPos);
    const atIndex = textBefore.lastIndexOf("@");

    if (atIndex >= 0 && (atIndex === 0 || textBefore[atIndex - 1] === " ")) {
      const query = textBefore.slice(atIndex + 1);
      if (!query.includes(" ") || query.length < 30) {
        setMentionFilter(query);
        setMentionStart(atIndex);
        return;
      }
    }
    setMentionFilter(null);
    setMentionStart(null);
  };

  const handleMentionSelect = (person: { id: string; name: string }) => {
    if (mentionStart === null) return;
    const before = newComment.slice(0, mentionStart);
    const cursorPos = textareaRef.current?.selectionStart || newComment.length;
    const after = newComment.slice(cursorPos);
    const newVal = `${before}@${person.name} ${after}`;
    setNewComment(newVal);
    setMentionFilter(null);
    setMentionStart(null);
    textareaRef.current?.focus();
  };

  const replyToComment = replyTo
    ? comments.find((c) => c.id === replyTo)
    : null;

  // Get replies for inline popup
  const inlineReplies = inlinePopup
    ? comments.filter((c) => c.parent_comment_id === inlinePopup.comment.id)
    : [];

  return (
    <>
      {/* Inline comment popup — Notion style */}
      {inlinePopup && (
        <div
          className="fixed z-[9999] w-[calc(100vw-1rem)] max-w-[20rem] bg-card border rounded-lg shadow-2xl"
          style={{
            left: `${Math.max(8, Math.min(inlinePopup.x, (globalThis.window?.innerWidth ?? 600) - Math.min(328, (globalThis.window?.innerWidth ?? 600) - 8)))}px`,
            top: `${inlinePopup.y + 12}px`,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Quoted text */}
          <div className="px-3 pt-3 pb-2 border-b">
            <div className="flex items-start gap-1.5 text-xs text-muted-foreground bg-yellow-500/10 rounded px-2 py-1.5 border-l-2 border-yellow-500/40">
              <Quote className="h-3 w-3 mt-0.5 shrink-0 rotate-180" />
              <span className="line-clamp-2 italic">
                {inlinePopup.comment.quoted_text}
              </span>
            </div>
          </div>

          {/* Comment + replies */}
          <div className="px-3 py-2 max-h-48 overflow-y-auto space-y-2">
            {/* Main comment */}
            <div className="flex items-start gap-2">
              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-medium text-primary">
                {(inlinePopup.comment.author?.name || "U")
                  .split(" ")
                  .map((n) => n[0])
                  .join("")
                  .slice(0, 2)
                  .toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium">
                    {inlinePopup.comment.author?.name || "Unknown"}
                  </span>
                  <span className="text-[10px] text-muted-foreground">
                    {timeAgo(inlinePopup.comment.created_at)}
                  </span>
                </div>
                <p className="text-sm mt-0.5">{inlinePopup.comment.content}</p>
              </div>
            </div>

            {/* Replies */}
            {inlineReplies.map((reply) => (
              <div key={reply.id} className="flex items-start gap-2 ml-4">
                <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-muted text-[9px] font-medium">
                  {(reply.author?.name || "U")
                    .split(" ")
                    .map((n) => n[0])
                    .join("")
                    .slice(0, 2)
                    .toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <span className="text-xs font-medium">
                    {reply.author?.name}
                  </span>
                  <p className="text-xs mt-0.5">{reply.content}</p>
                </div>
              </div>
            ))}
          </div>

          {/* Reply input */}
          <div className="px-3 py-2 border-t flex items-center gap-2">
            <input
              autoFocus
              value={inlineReply}
              onChange={(e) => setInlineReply(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleInlineReplySubmit();
                }
                if (e.key === "Escape") setInlinePopup(null);
              }}
              placeholder="Add a comment..."
              className="flex-1 text-sm bg-transparent border-none outline-none placeholder:text-muted-foreground/50"
            />
            {inlineReply.trim() && (
              <button
                onClick={handleInlineReplySubmit}
                className="text-primary hover:text-primary/80"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      <div
        className={cn(
          "flex flex-col bg-background",
          inline ? "" : "h-full border-l",
        )}
      >
        {/* Header */}
        {!inline && (
          <div className="flex items-center gap-2 px-4 py-3 border-b shrink-0">
            <MessageSquare className="h-4 w-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold">Comments</h3>
            {openComments.length > 0 && (
              <span className="text-xs text-muted-foreground">
                ({openComments.length})
              </span>
            )}
            {onClose && (
              <Button
                variant="ghost"
                size="sm"
                className="md:hidden ml-auto h-7 w-7 p-0"
                onClick={onClose}
                aria-label="Close comments"
              >
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>
        )}

        {/* Comments list */}
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {/* Empty-state placeholder is only useful on the dedicated
              workspace-page comments sidebar — inlined under a database
              row's property table the "+ Add a comment" composer is
              already visible, so the bubble icon and "no comments yet"
              copy below it was redundant vertical space. Hide inline. */}
          {openComments.length === 0 && !showResolved && !inline && (
            <div className="text-center py-8 text-muted-foreground">
              <MessageSquare className="h-8 w-8 mx-auto mb-2 opacity-40" />
              <p className="text-sm">No comments yet</p>
              <p className="text-xs mt-1">
                Select text in the editor to comment on it, or add a general
                comment below.
              </p>
            </div>
          )}

          {openComments.map((comment) => (
            <CommentItem
              key={comment.id}
              comment={comment}
              replies={getReplies(comment.id)}
              currentUserId={currentUserId}
              parentPageId={pageId}
              people={people}
              isActive={activeCommentId === comment.id}
              isOrphaned={orphanedIds.has(comment.id)}
              onReply={handleReply}
              onUpdate={handleUpdate}
              onDelete={handleDelete}
              onResolve={handleResolve}
              onOpenLightbox={setLightbox}
              reactionsByComment={reactionsByComment}
              onClick={() => {
                const newActive =
                  activeCommentId === comment.id ? null : comment.id;
                setActiveCommentId(newActive);
                onCommentClick?.(
                  newActive ? comment.quoted_text || null : null,
                );
                if (newActive && comment.quoted_text) {
                  flashHighlightBlock(comment.quoted_text);
                }
              }}
            />
          ))}

          {/* Resolved toggle */}
          {resolvedComments.length > 0 && (
            <button
              className="flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors w-full py-2"
              onClick={() => setShowResolved(!showResolved)}
            >
              <Check className="h-3 w-3" />
              {showResolved ? "Hide" : "Show"} {resolvedComments.length}{" "}
              resolved comment{resolvedComments.length !== 1 ? "s" : ""}
            </button>
          )}

          {showResolved &&
            resolvedComments.map((comment) => (
              <CommentItem
                key={comment.id}
                comment={comment}
                replies={getReplies(comment.id)}
                currentUserId={currentUserId}
                parentPageId={pageId}
                people={people}
                isOrphaned={orphanedIds.has(comment.id)}
                onReply={handleReply}
                onUpdate={handleUpdate}
                onDelete={handleDelete}
                onResolve={handleResolve}
                onOpenLightbox={setLightbox}
                onClick={() => {
                  if (comment.quoted_text) {
                    setActiveCommentId(comment.id);
                    onCommentClick?.(comment.quoted_text);
                  }
                }}
              />
            ))}
        </div>

        {/* New comment input */}
        <div className="border-t p-3 shrink-0">
          {/* Quoted text banner */}
          {selectedText && (
            <div className="flex items-start gap-1.5 mb-2 text-xs text-muted-foreground bg-muted/50 rounded px-2 py-1.5 border-l-2 border-primary/40">
              <Quote className="h-3 w-3 mt-0.5 shrink-0 rotate-180" />
              <span className="line-clamp-2 italic flex-1">{selectedText}</span>
              <Button
                variant="ghost"
                size="sm"
                className="h-4 w-4 p-0 shrink-0"
                onClick={onClearSelection}
              >
                <X className="h-3 w-3" />
              </Button>
            </div>
          )}

          {replyToComment && (
            <div className="flex items-center gap-2 mb-2 text-xs text-muted-foreground bg-muted/50 rounded px-2 py-1.5">
              <Reply className="h-3 w-3 shrink-0" />
              <span className="truncate">
                Replying to {replyToComment.author?.name || "Unknown"}
              </span>
              <Button
                variant="ghost"
                size="sm"
                className="h-4 w-4 p-0 ml-auto shrink-0"
                onClick={() => setReplyTo(null)}
              >
                <X className="h-3 w-3" />
              </Button>
            </div>
          )}

          <div className="relative">
            {mentionFilter !== null && people && people.length > 0 && (
              <MentionDropdown
                people={people}
                filter={mentionFilter}
                onSelect={handleMentionSelect}
                position={{ top: 8, left: 0 }}
              />
            )}

            {/* Pending attachment previews */}
            {pendingAttachments.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-2">
                {pendingAttachments.map((att, i) => (
                  <div key={i} className="relative group/att">
                    {att.type === "image" ? (
                      <img
                        src={att.url}
                        alt={att.name}
                        width={64}
                        height={64}
                        loading="lazy"
                        decoding="async"
                        className="h-16 w-16 object-cover rounded-md border"
                      />
                    ) : att.type === "video" ? (
                      <div className="h-16 w-16 rounded-md border bg-muted flex items-center justify-center">
                        <Play className="h-5 w-5 text-muted-foreground" />
                      </div>
                    ) : (
                      <div className="h-16 w-16 rounded-md border bg-muted flex items-center justify-center">
                        <FileText className="h-5 w-5 text-muted-foreground" />
                      </div>
                    )}
                    <button
                      onClick={() =>
                        setPendingAttachments((prev) =>
                          prev.filter((_, j) => j !== i),
                        )
                      }
                      className="absolute -top-1.5 -right-1.5 h-4 w-4 rounded-full bg-destructive text-white flex items-center justify-center opacity-0 group-hover/att:opacity-100 transition-opacity"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex gap-2">
              <Textarea
                ref={textareaRef}
                value={newComment}
                onChange={handleTextareaChange}
                onPaste={(e) =>
                  pasteImageToComment(e, pageId, setIsUploading, (att) =>
                    setPendingAttachments((prev) => [...prev, att]),
                  )
                }
                placeholder={
                  selectedText
                    ? "Comment on selection..."
                    : "Add a comment... (use @ to mention)"
                }
                className="min-h-[40px] max-h-[120px] resize-none text-sm"
                rows={1}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    handleSubmit();
                  }
                  if (e.key === "Escape") {
                    setMentionFilter(null);
                    setMentionStart(null);
                  }
                }}
              />
              {/* Attach file button */}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,video/*,.pdf,.doc,.docx"
                className="hidden"
                onChange={handleAttachFile}
              />
              <Button
                size="sm"
                variant="ghost"
                className="shrink-0 h-10 w-10 p-0 text-muted-foreground hover:text-foreground"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
                title="Attach image or video"
              >
                {isUploading ? (
                  <span className="text-[10px]">...</span>
                ) : (
                  <Paperclip className="h-4 w-4" />
                )}
              </Button>
              <Button
                size="sm"
                className="shrink-0 h-10 w-10 p-0"
                onClick={handleSubmit}
                disabled={
                  (!newComment.trim() && pendingAttachments.length === 0) ||
                  isPending
                }
              >
                <Send className="h-4 w-4" />
              </Button>
            </div>
            <p className="text-[10px] text-muted-foreground mt-1">
              Ctrl+Enter to send
            </p>
          </div>
        </div>
      </div>

      {/* Lightbox for image/video preview + download */}
      {lightbox && (
        <div
          className="fixed inset-0 z-[99999] bg-black/80 flex items-center justify-center p-4"
          onClick={() => setLightbox(null)}
        >
          <div
            className="relative max-w-4xl w-full max-h-[90vh] flex flex-col items-center gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            {lightbox.type === "image" ? (
              <img
                src={lightbox.url}
                alt={lightbox.name}
                className="max-h-[75vh] max-w-full rounded-lg object-contain"
              />
            ) : lightbox.type === "video" ? (
              <video
                src={lightbox.url}
                controls
                autoPlay
                className="max-h-[75vh] max-w-full rounded-lg"
              />
            ) : (
              <div className="bg-card rounded-lg p-8 flex flex-col items-center gap-3">
                <FileText className="h-16 w-16 text-muted-foreground" />
                <p className="text-sm font-medium">{lightbox.name}</p>
              </div>
            )}
            <div className="flex items-center gap-3">
              <a
                href={lightbox.url}
                download={lightbox.name}
                className="flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:bg-primary/90 transition-colors"
                onClick={(e) => e.stopPropagation()}
              >
                <Download className="h-4 w-4" />
                Download
              </a>
              <button
                onClick={() => setLightbox(null)}
                className="flex items-center gap-2 px-4 py-2 bg-card rounded-lg text-sm hover:bg-muted transition-colors"
              >
                <X className="h-4 w-4" />
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
