// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";

// StaticBlocksPreview is the server-rendered first-paint of a page's content
// (shown until the live BlockNote editor syncs). The key regression these tests
// guard: a paragraph whose only content is a page-mention must render as the
// SAME full-width card the live editor shows — not a bare title link. Before,
// it painted "New page" as plain text that then morphed into a card, a visible
// 3-stage flicker (empty -> text -> card).

import { StaticBlocksPreview } from "../static-blocks-preview";

const mentionBlock = (pageId: string, pageTitle: string) => ({
  type: "paragraph",
  content: [{ type: "pageMention", props: { pageId, pageTitle } }],
});

describe("StaticBlocksPreview — standalone page-mention", () => {
  it("renders a standalone page-mention as a card (icon + title in a box)", () => {
    const { container, getByText } = render(
      <StaticBlocksPreview
        content={[mentionBlock("p1", "My Page")]}
        orgSlug="acme"
      />,
    );
    // Title shows…
    expect(getByText("My Page")).toBeTruthy();
    // …inside a card box (matches mention.tsx cardClass tint), not a bare <p>.
    const card = container.querySelector(".bg-muted\\/30");
    expect(card).toBeTruthy();
    // …with the document icon the live card draws.
    expect(card?.querySelector("svg")).toBeTruthy();
    // …as a link when we have a pageId + orgSlug.
    expect(card?.tagName.toLowerCase()).toBe("a");
  });

  it("does NOT card-ify a mention that sits inside real prose", () => {
    const { container, getByText } = render(
      <StaticBlocksPreview
        content={[
          {
            type: "paragraph",
            content: [
              { type: "text", text: "see " },
              { type: "pageMention", props: { pageId: "p1", pageTitle: "My Page" } },
            ],
          },
        ]}
        orgSlug="acme"
      />,
    );
    expect(getByText("see")).toBeTruthy();
    // No card box, no icon — it's inline text in a paragraph.
    expect(container.querySelector(".bg-muted\\/30")).toBeNull();
    expect(container.querySelector("svg")).toBeNull();
    expect(container.querySelector("p")).toBeTruthy();
  });
});

describe("StaticBlocksPreview — basic blocks", () => {
  it("renders paragraphs and headings", () => {
    const { container, getByText } = render(
      <StaticBlocksPreview
        content={[
          { type: "heading", props: { level: 1 }, content: [{ type: "text", text: "Title" }] },
          { type: "paragraph", content: [{ type: "text", text: "Body text" }] },
        ]}
        orgSlug="acme"
      />,
    );
    expect(container.querySelector("h1")?.textContent).toBe("Title");
    expect(getByText("Body text").tagName.toLowerCase()).toBe("p");
  });

  it("renders nothing for empty content", () => {
    const { container } = render(
      <StaticBlocksPreview content={[]} orgSlug="acme" />,
    );
    expect(container.firstChild).toBeNull();
  });
});
