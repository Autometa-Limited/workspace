"use client";

// Reusable "nothing here" empty state: two crossed caution-tape bands with a
// labelled front strip, plus an optional title + caption. Fixed hazard yellow +
// black stripes (a decorative motif, deliberately not theme tokens). Each
// band's stripe lean is mirrored (+45 / −45) so the tapes cross like a real X.
//
// Drop it into any empty list/inbox:
//   <CautionTapeEmpty title="Inbox zero" caption="No notifications yet." />
export function CautionTapeEmpty({
  label = "Nothing here",
  title,
  caption,
  className,
}: {
  /** Text on the front tape strip. */
  label?: string;
  /** Bold line under the tape (e.g. "Inbox zero"). */
  title?: string;
  /** Muted line under the title. */
  caption?: string;
  className?: string;
}) {
  return (
    <div
      className={"flex flex-col items-center px-4 py-12 " + (className ?? "")}
    >
      <div className="relative flex h-32 w-full max-w-[240px] items-center justify-center">
        {[
          { rot: 28, text: "", z: 1 },
          { rot: -28, text: label, z: 2 },
        ].map((band, i) => {
          const stripeAngle = band.rot < 0 ? 45 : -45;
          return (
            <div
              key={i}
              className="absolute left-0 right-0 top-1/2 flex h-7 items-center justify-center shadow-md"
              style={{
                transform: `translateY(-50%) rotate(${band.rot}deg)`,
                zIndex: band.z,
                backgroundColor: "#f6c915",
                backgroundImage: `repeating-linear-gradient(${stripeAngle}deg, rgba(0,0,0,0.88) 0 6px, transparent 6px 15px)`,
                border: "1px solid rgba(0,0,0,0.45)",
              }}
            >
              {band.text && (
                <span
                  className="rounded-sm text-[10px] font-extrabold uppercase leading-none tracking-[0.18em]"
                  style={{
                    backgroundColor: "#f6c915",
                    color: "#161616",
                    padding: "2px 6px",
                  }}
                >
                  {band.text}
                </span>
              )}
            </div>
          );
        })}
      </div>
      {title && (
        <div className="mt-2 text-sm font-medium text-foreground">{title}</div>
      )}
      {caption && (
        <div className="mt-1 text-xs text-muted-foreground">{caption}</div>
      )}
    </div>
  );
}
