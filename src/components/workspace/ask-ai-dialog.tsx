"use client";

import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import { Sparkle as Sparkles } from "@phosphor-icons/react/dist/csr/Sparkle";
import { CircleNotch as Loader2 } from "@phosphor-icons/react/dist/csr/CircleNotch";
import { PaperPlaneTilt as Send } from "@phosphor-icons/react/dist/csr/PaperPlaneTilt";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";

interface AskAiDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pageTitle?: string;
  pageId?: string;
  onCreateTemplate?: (initialPrompt: string) => void;
}

const SUGGESTIONS = [
  "What can I do in this workspace?",
  "Who is on the team?",
  "What databases exist in this workspace?",
  "/create-template weekly engineering review",
];

export function AskAiDialog({
  open,
  onOpenChange,
  pageTitle,
  pageId,
  onCreateTemplate,
}: AskAiDialogProps) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // The workspace theme (palette + dark/light) lives as a `wsp-theme-<id>` +
  // `dark` class on a wrapper div, NOT on <html>. Radix Dialog portals to
  // <body> — OUTSIDE that wrapper — so without help it falls back to the
  // global (light) theme and renders white over a dark workspace. Copy the
  // workspace wrapper's theme classes onto the portaled DialogContent so it
  // matches.
  const [themeClass, setThemeClass] = useState("");
  useEffect(() => {
    if (!open) return;
    const el = document.querySelector("[data-workspace-theme]");
    if (!el) return;
    setThemeClass(
      Array.from(el.classList)
        .filter((c) => c.startsWith("wsp-theme-") || c === "dark")
        .join(" "),
    );
  }, [open]);

  const submit = async (q: string) => {
    if (!q.trim() || loading) return;

    // Slash command: /create-template <description>
    const trimmed = q.trim();
    if (trimmed.toLowerCase().startsWith("/create-template")) {
      const desc = trimmed.replace(/^\/create-template\s*/i, "");
      if (onCreateTemplate) {
        onOpenChange(false);
        onCreateTemplate(desc);
        setQuestion("");
        return;
      }
    }

    setLoading(true);
    setError(null);
    setAnswer(null);
    try {
      const res = await fetch("/api/ask-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, pageTitle, pageId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Something went wrong");
      } else {
        setAnswer(data.answer);
      }
    } catch {
      setError("Failed to reach the server");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = () => submit(question);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={`max-w-2xl ${themeClass}`}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4" />
            Ask AI about the workspace
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="relative">
            <Textarea
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask anything about this workspace — pages, databases, team, features…"
              rows={3}
              className="resize-none pr-12"
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
            />
            <Button
              size="icon"
              variant="ghost"
              className="absolute right-2 bottom-2 h-7 w-7"
              disabled={loading || !question.trim()}
              onClick={handleSubmit}
              aria-label="Send"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
            </Button>
          </div>

          {!answer && !loading && !error && (
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  onClick={() => {
                    setQuestion(s);
                    submit(s);
                  }}
                  className="text-xs px-2.5 py-1 rounded-full bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                >
                  {s}
                </button>
              ))}
            </div>
          )}

          {error && (
            <div className="text-sm text-destructive bg-destructive/10 rounded px-3 py-2">
              {error}
            </div>
          )}

          {answer && (
            <div className="rounded-lg border bg-muted/30 px-4 py-3 text-sm prose prose-sm dark:prose-invert max-w-none [&_p]:my-2 [&_ul]:my-2 [&_ol]:my-2">
              <ReactMarkdown>{answer}</ReactMarkdown>
            </div>
          )}

          <div className="flex items-center justify-between text-[10px] text-muted-foreground/60">
            <span>
              Type{" "}
              <code className="px-1 py-0.5 rounded bg-muted/60">
                /create-template &lt;description&gt;
              </code>{" "}
              to generate a custom template
            </span>
            <span>⌘/Ctrl + Enter to send</span>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
