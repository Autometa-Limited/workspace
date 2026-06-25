# Rule: reusable components, never hardcoded / duplicated UI

When building or changing UI, **extract a reusable component instead of
hardcoding or copy-pasting markup**, and **use theme design tokens, never
hardcoded colours**.

## Components, not hardcoded markup

- If the same UI (a table, card, menu, dialog, empty state, badge, etc.) is
  needed in more than one place — or is likely to be — put it in a single
  component under `src/components/` and import it everywhere. Do **not** inline
  a second copy.
- Before writing new markup, check whether a component already exists
  (`DashedCard`, `EmbedSafeMenu`/`EmbedSafeSelect`, `ShareDatabaseTable`,
  `CautionTapeEmpty`, the `ui/` primitives, …) and reuse it.
- If you find existing UI that is hardcoded/duplicated while working nearby,
  lift it into a component (as we did extracting the share read-only DB table
  into `ShareDatabaseTable`).

## Theme tokens, not hardcoded colours

- Style with semantic theme tokens — `bg-background`, `text-foreground`,
  `text-muted-foreground`, `border-border`, `bg-popover`, `bg-primary`,
  `hsl(var(--…))`, etc. — so everything adapts to the active workspace theme
  and to dark mode.
- **Never** hardcode `gray-*` / `dark:gray-*` / `rgba(128,128,128,…)` / hex
  colours for app chrome. (Deliberate decorative motifs — e.g. the caution-tape
  hazard yellow — are the only exception and must be commented as such.)
- Reusable scroll/utility styles live as classes (`scrollbar-thin`,
  `scrollbar-visible` in `globals.css`), not inline styles repeated per call
  site.

## Why

One source of truth = consistent look, correct theming/dark-mode everywhere,
and a fix in one place instead of N. Hardcoded/duplicated UI drifts and breaks
theming.
