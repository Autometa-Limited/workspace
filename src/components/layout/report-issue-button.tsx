"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { MessageSquareWarning, X, Send, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { submitIssueReport } from "@/lib/actions/notifications";

const ISSUE_TYPES = [
  { value: "Bug", label: "Bug" },
  { value: "Request", label: "Feature Request" },
  { value: "Question", label: "Question" },
];

export function ReportIssueButton() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState("Bug");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<"idle" | "success" | "error">("idle");
  // Only shift to top-right on workspace pages (script editor has comments at bottom).
  // Everywhere else, keep the default bottom-right placement.
  const isWorkspace = pathname?.includes("/workspace/") ?? false;
  const positionClass = isWorkspace ? "top-20 right-4" : "bottom-6 right-6";

  const handleSubmit = async () => {
    if (!message.trim()) return;

    setSubmitting(true);
    setStatus("idle");

    const result = await submitIssueReport({
      type,
      message: message.trim(),
      pageUrl: pathname,
    });

    if (result.success) {
      setStatus("success");
      setMessage("");
      setType("Bug");
      setTimeout(() => {
        setOpen(false);
        setStatus("idle");
      }, 1500);
    } else {
      setStatus("error");
    }

    setSubmitting(false);
  };

  return (
    <>
      {/* Floating trigger */}
      {!open && (
        <button
          onClick={() => setOpen(true)}
          className={`fixed ${positionClass} z-50 flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-all duration-200 hover:scale-105`}
          title="Report an issue"
        >
          <MessageSquareWarning className="h-5 w-5" />
        </button>
      )}

      {/* Form panel */}
      {open && (
        <div
          className={`fixed ${positionClass} z-50 w-80 rounded-lg border bg-background shadow-xl`}
        >
          <div className="flex items-center justify-between border-b px-4 py-3">
            <h4 className="text-sm font-semibold">Report an Issue</h4>
            <button
              onClick={() => {
                setOpen(false);
                setStatus("idle");
              }}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-3 p-4">
            <Select value={type} onValueChange={setType}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ISSUE_TYPES.map((t) => (
                  <SelectItem key={t.value} value={t.value}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Textarea
              placeholder="Describe the issue..."
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={3}
              className="resize-none"
            />

            {status === "success" && (
              <p className="text-xs text-green-600">
                Issue reported successfully
              </p>
            )}
            {status === "error" && (
              <p className="text-xs text-red-600">
                Failed to submit. Try again.
              </p>
            )}

            <Button
              onClick={handleSubmit}
              disabled={!message.trim() || submitting}
              className="w-full"
              size="sm"
            >
              {submitting ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Send className="mr-2 h-4 w-4" />
              )}
              {submitting ? "Sending..." : "Send Report"}
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
