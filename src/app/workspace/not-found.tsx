import { NotFoundView } from "@/components/not-found-view";

// Workspace-scoped not-found: notFound() inside /workspace/* renders here,
// nested in the workspace layout — so the sidebar + active per-user theme
// (wsp-theme) stay around the 404 and the user can keep navigating.
export default function WorkspaceNotFound() {
  return <NotFoundView />;
}
