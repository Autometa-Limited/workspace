"use client";

import { useState, useTransition, type ComponentPropsWithoutRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { FileText, Pencil, Check, X } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { setTaskDocument } from "@/lib/actions/tasks";

interface TaskDocumentProps {
  taskId: string;
  initial: string | null;
}

/**
 * Native document body for a delivery artifact (BRD / Feature PRD / Requirements
 * …). The long-form content lives ON the OKR ticket — not in a Workspace page —
 * stored in tasks.document_md. Edit raw markdown; view renders it inline.
 *
 * Tailwind's typography (`prose`) plugin isn't installed, so each markdown
 * element is styled explicitly below.
 */

// Explicit element styles — stand in for the missing `prose` classes.
const md = {
  h1: (p: ComponentPropsWithoutRef<"h1">) => (
    <h1 className="mt-5 mb-2 text-xl font-bold first:mt-0" {...p} />
  ),
  h2: (p: ComponentPropsWithoutRef<"h2">) => (
    <h2 className="mt-5 mb-2 text-lg font-semibold first:mt-0" {...p} />
  ),
  h3: (p: ComponentPropsWithoutRef<"h3">) => (
    <h3 className="mt-4 mb-1.5 text-base font-semibold first:mt-0" {...p} />
  ),
  h4: (p: ComponentPropsWithoutRef<"h4">) => (
    <h4 className="mt-3 mb-1 text-sm font-semibold first:mt-0" {...p} />
  ),
  p: (p: ComponentPropsWithoutRef<"p">) => (
    <p className="my-2 text-sm leading-relaxed" {...p} />
  ),
  ul: (p: ComponentPropsWithoutRef<"ul">) => (
    <ul className="my-2 ml-5 list-disc space-y-1 text-sm" {...p} />
  ),
  ol: (p: ComponentPropsWithoutRef<"ol">) => (
    <ol className="my-2 ml-5 list-decimal space-y-1 text-sm" {...p} />
  ),
  li: (p: ComponentPropsWithoutRef<"li">) => (
    <li className="text-sm leading-relaxed" {...p} />
  ),
  a: (p: ComponentPropsWithoutRef<"a">) => (
    <a
      className="text-primary underline underline-offset-2"
      target="_blank"
      rel="noopener noreferrer"
      {...p}
    />
  ),
  code: (p: ComponentPropsWithoutRef<"code">) => (
    <code
      className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]"
      {...p}
    />
  ),
  pre: (p: ComponentPropsWithoutRef<"pre">) => (
    <pre
      className="my-2 overflow-x-auto rounded-md bg-muted p-3 text-xs [&_code]:bg-transparent [&_code]:p-0"
      {...p}
    />
  ),
  blockquote: (p: ComponentPropsWithoutRef<"blockquote">) => (
    <blockquote
      className="my-2 border-l-2 border-border pl-3 text-sm italic text-muted-foreground"
      {...p}
    />
  ),
  table: (p: ComponentPropsWithoutRef<"table">) => (
    <div className="my-2 overflow-x-auto">
      <table className="w-full border-collapse text-sm" {...p} />
    </div>
  ),
  th: (p: ComponentPropsWithoutRef<"th">) => (
    <th
      className="border border-border bg-muted px-2 py-1 text-left font-semibold"
      {...p}
    />
  ),
  td: (p: ComponentPropsWithoutRef<"td">) => (
    <td className="border border-border px-2 py-1" {...p} />
  ),
  hr: (p: ComponentPropsWithoutRef<"hr">) => (
    <hr className="my-4 border-border" {...p} />
  ),
  strong: (p: ComponentPropsWithoutRef<"strong">) => (
    <strong className="font-semibold" {...p} />
  ),
};

export function TaskDocument({ taskId, initial }: TaskDocumentProps) {
  const router = useRouter();
  const [value, setValue] = useState(initial ?? "");
  const [draft, setDraft] = useState(initial ?? "");
  const [editing, setEditing] = useState(false);
  const [pending, startTransition] = useTransition();

  const save = () =>
    startTransition(async () => {
      const next = draft.trim() ? draft : null;
      const res = await setTaskDocument(taskId, next);
      if (!res.success) {
        toast.error("Failed to save document", { description: res.error });
        return;
      }
      setValue(next ?? "");
      setEditing(false);
      toast.success("Document saved");
      router.refresh();
    });

  const cancel = () => {
    setDraft(value);
    setEditing(false);
  };

  const startEdit = () => {
    setDraft(value);
    setEditing(true);
  };

  return (
    <Card data-testid="task-document">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center justify-between text-sm font-medium text-muted-foreground">
          <span className="flex items-center gap-2">
            <FileText className="h-4 w-4" />
            Document
          </span>
          {editing ? (
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2"
                disabled={pending}
                onClick={cancel}
              >
                <X className="mr-1 h-4 w-4" />
                Cancel
              </Button>
              <Button
                size="sm"
                className="h-7 px-2"
                disabled={pending}
                onClick={save}
              >
                <Check className="mr-1 h-4 w-4" />
                Save
              </Button>
            </div>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2"
              onClick={startEdit}
            >
              <Pencil className="mr-1 h-4 w-4" />
              {value ? "Edit" : "Add"}
            </Button>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {editing ? (
          <div className="space-y-2">
            <Textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                "# Heading\n\nWrite the artifact here in markdown — business problem, goals, golden path, edge cases…"
              }
              className="min-h-[320px] font-mono text-sm"
              autoFocus
            />
            <p className="text-xs text-muted-foreground">
              Markdown supported — headings, lists, tables, links, code.
            </p>
          </div>
        ) : value ? (
          <div data-testid="task-document-render">
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={md}>
              {value}
            </ReactMarkdown>
          </div>
        ) : (
          <button
            type="button"
            onClick={startEdit}
            className={cn(
              "flex w-full flex-col items-center justify-center gap-1 rounded-md border border-dashed py-8 text-sm text-muted-foreground transition-colors hover:bg-muted/50",
            )}
          >
            <FileText className="h-5 w-5" />
            <span>Write the document for this item</span>
            <span className="text-xs">
              BRD, requirements, feature spec — lives here on the ticket
            </span>
          </button>
        )}
      </CardContent>
    </Card>
  );
}
