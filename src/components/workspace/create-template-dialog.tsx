"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useCreateBlockNote } from "@blocknote/react";
import { BlockNoteView } from "@blocknote/shadcn";
import type { Block } from "@blocknote/core";
import "@blocknote/core/fonts/inter.css";
import "@blocknote/shadcn/style.css";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  createTemplate,
  getAvailableDatabases,
  createDatabase,
} from "@/lib/actions/workspace";
import { Sparkle as Sparkles } from "@phosphor-icons/react/dist/csr/Sparkle";
import { toast } from "sonner";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialPrompt?: string;
  // When provided, scope the database picker to this org's databases
  // instead of the cookie-selected org. Critical for AI Labs (and any
  // org the user is browsing without having explicitly switched the
  // selected-org cookie) — otherwise the dropdown silently shows the
  // wrong org's databases and template saves attach to the wrong DB.
  orgSlug?: string;
  // Fired after a template is saved so the opener can refresh its own
  // template list (e.g. the empty-page "Templates" dropdown caches its
  // fetch and otherwise wouldn't show the just-created template).
  onCreated?: () => void;
}

type Step = "meta" | "edit";

export function CreateTemplateDialog({
  open,
  onOpenChange,
  initialPrompt,
  orgSlug,
  onCreated,
}: Props) {
  const router = useRouter();
  const { resolvedTheme } = useTheme();
  const [step, setStep] = useState<Step>("meta");
  const [name, setName] = useState("");
  const [databaseId, setDatabaseId] = useState<string>("");
  const [databases, setDatabases] = useState<{ id: string; title: string }[]>(
    [],
  );
  const [saving, setSaving] = useState(false);
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [creatingDb, setCreatingDb] = useState(false);

  const editor = useCreateBlockNote();

  // Templates require a database (workspace_templates.database_id is NOT NULL).
  // When the org has none, the picker was a dead end — "No databases yet" and a
  // disabled Continue. Let the user create one right here so the flow proceeds.
  const createDbForTemplate = async () => {
    if (creatingDb) return;
    setCreatingDb(true);
    setSaveError(null);
    try {
      const db = await createDatabase(null, "Untitled Database", undefined, null);
      if (db) {
        const list = await getAvailableDatabases(orgSlug);
        setDatabases(list);
        setDatabaseId(db.id);
      } else {
        setSaveError("Couldn't create a database. Please try again.");
      }
    } finally {
      setCreatingDb(false);
    }
  };

  const handleGenerate = async () => {
    if (!aiPrompt.trim() || aiLoading) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch("/api/ask-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "template",
          question: `Template name: ${name}\n\nUser request: ${aiPrompt.trim()}`,
        }),
      });
      const data = (await res.json()) as { answer?: string; error?: string };
      if (!res.ok) {
        setAiError(data.error || `AI request failed (${res.status})`);
        return;
      }
      if (!data.answer || !data.answer.trim()) {
        setAiError("AI returned an empty response — try rewording the prompt.");
        return;
      }
      try {
        const blocks = await Promise.resolve(
          editor.tryParseMarkdownToBlocks(data.answer),
        );
        editor.replaceBlocks(editor.document, blocks);
      } catch (parseErr) {
        console.error("[create-template] parse failure:", parseErr);
        setAiError(
          "AI output could not be parsed into blocks — try rewording the prompt.",
        );
      }
    } catch (err) {
      console.error("[create-template] generate fetch failed:", err);
      setAiError("Could not reach the AI server. Check connectivity and retry.");
    } finally {
      setAiLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    getAvailableDatabases(orgSlug).then((list) => {
      setDatabases(list);
      if (list.length && !databaseId) setDatabaseId(list[0].id);
    });
  }, [open, databaseId, orgSlug]);

  useEffect(() => {
    if (!open) {
      // reset when closed
      setStep("meta");
      setName("");
      setSaving(false);
      setAiPrompt("");
      setAiError(null);
      setSaveError(null);
    }
  }, [open]);

  // When opened via the /create-template slash command, prefill the AI prompt
  useEffect(() => {
    if (open && initialPrompt) {
      setAiPrompt(initialPrompt);
    }
  }, [open, initialPrompt]);

  const handleEditContinue = () => {
    if (!name.trim() || !databaseId) return;
    setStep("edit");
  };

  const handleSubmit = async () => {
    if (saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      const content = editor.document as unknown as Block[];
      const t = await createTemplate({
        database_id: databaseId,
        name: name.trim(),
        content: content as unknown[],
      });
      if (t) {
        const dbName =
          databases.find((d) => d.id === databaseId)?.title || "the database";
        toast.success(`Template "${name.trim()}" saved`, {
          description: `Find it under Settings → Templates, in any page's "Templates" button, or when creating a new page (${dbName}).`,
        });
        onOpenChange(false);
        onCreated?.();
        router.refresh();
      } else {
        // createTemplate returns null on auth / org-resolution / DB-insert
        // failure (logs server-side). Surface this in the dialog so the
        // user knows the click did something — previously the dialog
        // just sat there with "Saving…" reverting to "Submit".
        setSaveError(
          "Could not save the template. Verify the database is in your org and try again.",
        );
      }
    } catch (err) {
      console.error("[create-template] submit failed:", err);
      setSaveError(
        err instanceof Error ? err.message : "Unexpected error while saving.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={
          step === "edit"
            ? "sm:max-w-3xl h-[80vh] flex flex-col"
            : "sm:max-w-md"
        }
      >
        <DialogHeader>
          <DialogTitle>
            {step === "meta"
              ? "Create custom template"
              : `Editing template — ${name}`}
          </DialogTitle>
        </DialogHeader>

        {step === "meta" ? (
          <>
            <div className="space-y-3 py-2">
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">
                  Template name
                </label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Weekly review"
                  autoFocus
                />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">
                  Database
                </label>
                {databases.length === 0 ? (
                  // No databases yet → offer to create one instead of dead-ending.
                  <div className="rounded-md border border-dashed border-border bg-muted/30 p-3">
                    <p className="text-xs text-muted-foreground">
                      Templates are saved to a database, and you don&apos;t have
                      one yet.
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="mt-2"
                      onClick={createDbForTemplate}
                      disabled={creatingDb}
                    >
                      {creatingDb ? "Creating database…" : "Create a database"}
                    </Button>
                  </div>
                ) : (
                  <>
                    <Select value={databaseId} onValueChange={setDatabaseId}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select a database" />
                      </SelectTrigger>
                      <SelectContent>
                        {databases.map((d) => (
                          <SelectItem key={d.id} value={d.id}>
                            {d.title || "Untitled"}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-[11px] text-muted-foreground mt-1">
                      Templates belong to a database. Next, add the content
                      blocks you want in this template.
                    </p>
                  </>
                )}
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button
                onClick={handleEditContinue}
                disabled={!name.trim() || !databaseId}
              >
                Edit & continue
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <div className="flex items-center gap-2 mb-2">
              <div className="relative flex-1">
                <Sparkles className="h-4 w-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="Describe this template and let AI generate it…"
                  className="pl-8"
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleGenerate();
                    }
                  }}
                />
              </div>
              <Button
                variant="outline"
                onClick={handleGenerate}
                disabled={!aiPrompt.trim() || aiLoading}
              >
                {aiLoading ? "Generating…" : "Generate"}
              </Button>
            </div>
            {aiError && (
              <div className="text-xs text-destructive bg-destructive/10 border border-destructive/20 rounded px-2 py-1.5 mb-2">
                {aiError}
              </div>
            )}
            <div className="flex-1 overflow-y-auto border rounded-md bg-background">
              <BlockNoteView
                editor={editor}
                theme={resolvedTheme === "dark" ? "dark" : "light"}
              />
            </div>
            {saveError && (
              <div className="text-xs text-destructive bg-destructive/10 border border-destructive/20 rounded px-2 py-1.5 mt-2">
                {saveError}
              </div>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={() => setStep("meta")}>
                Back
              </Button>
              <Button onClick={handleSubmit} disabled={saving}>
                {saving ? "Saving…" : "Submit"}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
