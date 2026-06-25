"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Sparkles, ArrowLeft, ArrowRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";

// First-run guided tour. A small welcome card asks the user if they want a
// quick walkthrough; on yes, a dashed "spotlight" hops between real sidebar
// elements (tagged with data-tour="…") with a Next/Back/Skip card. Seen-state
// is persisted to localStorage so it only fires once — and can be replayed by
// dispatching `workspace-tour:start` (the sidebar Settings menu does this).
//
// Pure CSS/JS, no tour library: the dim is a single huge box-shadow on the
// spotlight ring, and the dashed ring + dashed card carry the hand-drawn,
// sketch aesthetic used across the app. All colours are theme tokens.

const SEEN_KEY = "ws-tour-v1-seen";
export const START_TOUR_EVENT = "workspace-tour:start";

interface Step {
  selector: string;
  title: string;
  body: string;
}

const STEPS: Step[] = [
  {
    selector: '[data-tour="home"]',
    title: "This is your workspace",
    body: "Everything lives here — pages, databases, teamspaces. Click the logo anytime to come home.",
  },
  {
    selector: '[data-tour="new-page"]',
    title: "Create a page",
    body: "Start a blank page in one click. Inside a page you can add text, databases, and an AI assistant.",
  },
  {
    selector: '[data-tour="add"]',
    title: "Add anything",
    body: "New page, new database, import markdown, or a whole new teamspace — all from this + menu.",
  },
  {
    selector: '[data-tour="settings"]',
    title: "Templates, import & more",
    body: "Templates, Import, Integrations and Trash live tucked under Settings so the sidebar stays clean.",
  },
  {
    selector: '[data-tour="workspace-menu"]',
    title: "Invite your team",
    body: "Click your workspace name up here → Settings → Invite to add people by email. Everyone you invite gets access to this workspace.",
  },
  {
    selector: '[data-tour="strays"]',
    title: "Your strays live here 🧹",
    body: "Pages that lost their home — orphaned or duplicate imports — get swept into Strays. So before you go yelling at the admin, check your strays first. 😄",
  },
];

type Phase = "off" | "welcome" | "running";

interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const PAD = 6;
const CARD_W = 288;
const GAP = 14;

export function WorkspaceTour() {
  const [phase, setPhase] = useState<Phase>("off");
  const [step, setStep] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const finish = useCallback(() => {
    try {
      localStorage.setItem(SEEN_KEY, "1");
    } catch {
      /* private mode — fine, tour just shows again */
    }
    setPhase("off");
    setRect(null);
    setStep(0);
  }, []);

  // First-run trigger + manual replay via custom event.
  useEffect(() => {
    let seen = false;
    try {
      seen = localStorage.getItem(SEEN_KEY) === "1";
    } catch {
      seen = false;
    }
    if (!seen) setPhase("welcome");

    const onStart = () => {
      setStep(0);
      setPhase("welcome");
    };
    window.addEventListener(START_TOUR_EVENT, onStart);
    return () => window.removeEventListener(START_TOUR_EVENT, onStart);
  }, []);

  // Measure the current step's target. Advance past any element that isn't on
  // screen (e.g. a collapsed sidebar) rather than getting stuck.
  const measure = useCallback(() => {
    if (phaseRef.current !== "running") return;
    const sel = STEPS[step]?.selector;
    const el = sel ? document.querySelector<HTMLElement>(sel) : null;
    if (!el) {
      // Anchor isn't in the DOM — the sidebar is collapsed to its rail, hidden
      // on mobile, or hasn't mounted. Don't silently end the tour (the old bug:
      // every missing anchor advanced → finish, so "Show me" closed instantly).
      // Fall back to a centered card so the step still shows.
      setRect(null);
      return;
    }
    el.scrollIntoView({ block: "nearest", inline: "nearest" });
    const r = el.getBoundingClientRect();
    setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
  }, [step]);

  useLayoutEffect(() => {
    if (phase !== "running") return;
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [phase, measure]);

  // Escape closes the tour from any phase.
  useEffect(() => {
    if (phase === "off") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, finish]);

  if (phase === "off") return null;

  if (phase === "welcome") {
    return (
      <div className="fixed inset-0 z-[200] grid place-items-center bg-foreground/40 p-4 backdrop-blur-[1px]">
        <div className="relative w-full max-w-sm rounded-2xl border-2 border-dashed border-border bg-popover p-6 text-popover-foreground shadow-2xl">
          <button
            type="button"
            onClick={finish}
            aria-label="Close"
            className="absolute right-3 top-3 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border-2 border-dashed border-primary/50 text-primary">
            <Sparkles className="h-5 w-5" />
          </div>
          <h2 className="text-lg font-semibold">Welcome to your workspace 👋</h2>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Want a 20-second tour? I&apos;ll point out the essentials so you know
            where everything lives.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="ghost" onClick={finish}>
              Not now
            </Button>
            <Button
              onClick={() => {
                setStep(0);
                setPhase("running");
              }}
            >
              Show me <ArrowRight className="ml-1 h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // running
  const last = step === STEPS.length - 1;
  const s = STEPS[step];

  // Position the card beside the highlighted element when we have its rect;
  // otherwise (anchor missing → no spotlight) center it on screen.
  let cardClass =
    "absolute w-72 rounded-2xl border-2 border-dashed border-border bg-popover p-4 text-popover-foreground shadow-2xl transition-all duration-300 ease-out";
  let cardStyle: { top: number; left: number } | undefined;
  if (rect) {
    const spaceRight = window.innerWidth - (rect.left + rect.width);
    const placeRight = spaceRight > CARD_W + GAP + 16;
    const cardLeft = placeRight
      ? rect.left + rect.width + GAP
      : Math.max(GAP, rect.left - CARD_W - GAP);
    const cardTop = Math.min(
      Math.max(GAP, rect.top - 4),
      window.innerHeight - 220,
    );
    cardStyle = { top: cardTop, left: cardLeft };
  } else {
    cardClass += " left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2";
  }

  return (
    <div className="fixed inset-0 z-[200]">
      {/* Click-blocker: keeps focus on the tour. With a spotlight rect the
          ring's box-shadow provides the dim so this stays transparent; in the
          centered fallback (no rect) it carries the dim itself. */}
      <div
        className={`absolute inset-0 ${rect ? "" : "bg-foreground/40 backdrop-blur-[1px]"}`}
        aria-hidden
        onClick={() => {}}
      />

      {/* Spotlight ring — only when the target element was located. Dashed,
          with a giant box-shadow that dims everything outside the hole. */}
      {rect && (
        <div
          className="pointer-events-none absolute rounded-lg border-2 border-dashed border-primary transition-all duration-300 ease-out"
          style={{
            top: rect.top - PAD,
            left: rect.left - PAD,
            width: rect.width + PAD * 2,
            height: rect.height + PAD * 2,
            boxShadow: "0 0 0 9999px rgba(15, 15, 15, 0.55)",
          }}
        />
      )}

      {/* Step card */}
      <div className={cardClass} style={cardStyle}>
        <div className="mb-1 flex items-center justify-between">
          <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Step {step + 1} of {STEPS.length}
          </span>
          <button
            type="button"
            onClick={finish}
            className="text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            Skip
          </button>
        </div>
        <h3 className="text-sm font-semibold">{s.title}</h3>
        <p className="mt-1 text-sm text-muted-foreground">{s.body}</p>

        <div className="mt-3 flex items-center justify-between">
          <div className="flex gap-1.5">
            {STEPS.map((_, i) => (
              <span
                key={i}
                className={`h-1.5 w-1.5 rounded-full ${
                  i === step ? "bg-primary" : "bg-muted-foreground/30"
                }`}
              />
            ))}
          </div>
          <div className="flex gap-2">
            {step > 0 && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setStep((v) => v - 1)}
              >
                <ArrowLeft className="mr-1 h-3.5 w-3.5" /> Back
              </Button>
            )}
            <Button
              size="sm"
              onClick={() => (last ? finish() : setStep((v) => v + 1))}
            >
              {last ? "Done" : "Next"}
              {!last && <ArrowRight className="ml-1 h-3.5 w-3.5" />}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
