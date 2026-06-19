import { toast } from "sonner";

// Friendly, on-brand toast shown when a member tries to delete content they
// didn't create. The server already blocks it (created_by gate) — this just
// explains why, in the app's playful voice and its hand-drawn dashed-outline
// style (matches the tour cards / sidebar tab strip), instead of a flat error.
export function toastDeleteDenied() {
  toast.error(
    "Nice try 😄 — you can only delete pages you created. Ask the workspace owner to remove this one.",
    { className: "rounded-2xl border-2 border-dashed border-border" },
  );
}
