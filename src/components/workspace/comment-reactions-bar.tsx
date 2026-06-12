"use client";

import { useState, useTransition } from "react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Smiley } from "@phosphor-icons/react/dist/csr/Smiley";
import { Plus } from "@phosphor-icons/react/dist/csr/Plus";
import { cn } from "@/lib/utils";
import {
  toggleReaction,
  type ReactionSummary,
} from "@/lib/actions/reactions";

const QUICK_EMOJIS = ["👍", "❤️", "🎉", "🚀", "👀", "🤔", "😄", "🙏"];

interface CommentReactionsBarProps {
  commentId: string;
  initialReactions: ReactionSummary[];
  currentUserId: string;
}

export function CommentReactionsBar({
  commentId,
  initialReactions,
  currentUserId,
}: CommentReactionsBarProps) {
  const [reactions, setReactions] =
    useState<ReactionSummary[]>(initialReactions);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  const applyToggle = (emoji: string) => {
    if (pending) return;
    // Optimistic: flip viewer_reacted + count locally; if the server
    // rejects we reconcile from the response. The bar shows the
    // expected end-state immediately so multi-click feels snappy.
    setReactions((prev) => {
      const existing = prev.find((r) => r.emoji === emoji);
      if (existing) {
        const newCount = existing.viewer_reacted
          ? existing.count - 1
          : existing.count + 1;
        if (newCount <= 0) return prev.filter((r) => r.emoji !== emoji);
        return prev.map((r) =>
          r.emoji === emoji
            ? {
                ...r,
                count: newCount,
                viewer_reacted: !r.viewer_reacted,
                user_ids: r.viewer_reacted
                  ? r.user_ids.filter((id) => id !== currentUserId)
                  : [...r.user_ids, currentUserId],
              }
            : r,
        );
      }
      return [
        ...prev,
        {
          emoji,
          count: 1,
          user_ids: [currentUserId],
          viewer_reacted: true,
        },
      ];
    });
    setPickerOpen(false);
    startTransition(async () => {
      try {
        const res = await toggleReaction({ comment_id: commentId }, emoji);
        if (res.ok && res.reactions) {
          // Reconcile with server truth.
          setReactions(res.reactions);
        }
      } catch (err) {
        console.error("[CommentReactionsBar] toggle failed", err);
        // Best-effort recovery: don't roll back here, refresh on next
        // sidebar load will pick up real state.
      }
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-1 mt-1 ml-9">
      {reactions.map((r) => (
        <button
          key={r.emoji}
          onClick={() => applyToggle(r.emoji)}
          disabled={pending}
          className={cn(
            "inline-flex items-center gap-1 h-6 px-1.5 rounded-full text-xs border transition-colors",
            r.viewer_reacted
              ? "bg-primary/10 border-primary/40 text-foreground"
              : "bg-muted/50 border-border/40 text-muted-foreground hover:bg-muted",
          )}
          title={r.user_ids.length === 1 ? "1 person" : `${r.count} people`}
        >
          <span className="leading-none">{r.emoji}</span>
          <span className="leading-none tabular-nums">{r.count}</span>
        </button>
      ))}
      <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
        <PopoverTrigger asChild>
          <button
            className="h-6 inline-flex items-center gap-0.5 px-1.5 rounded-full text-muted-foreground/60 hover:text-foreground hover:bg-muted transition-colors opacity-0 group-hover:opacity-100"
            title="Add reaction"
          >
            <Smiley className="h-4 w-4" />
            <Plus className="h-2.5 w-2.5" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          sideOffset={4}
          className="w-auto p-1 flex gap-0.5"
        >
          {QUICK_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              onClick={() => applyToggle(emoji)}
              className="h-8 w-8 inline-flex items-center justify-center rounded hover:bg-muted text-lg leading-none"
            >
              {emoji}
            </button>
          ))}
        </PopoverContent>
      </Popover>
    </div>
  );
}
