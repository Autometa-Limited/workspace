import { NotFoundView } from "@/components/not-found-view";

// App-level fallback for any unmatched route (and notFound() calls that bubble
// past a segment). Renders inside the root layout's providers, so it's themed.
export default function NotFound() {
  return <NotFoundView />;
}
