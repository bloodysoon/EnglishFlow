// The duel mark, as on the mobile app's Duels tab: an A card and a B card leaning apart, a
// lightning bolt between them, and a few spark strokes. Decorative only.
export function DuelArt({ className = "", spark = true }: { className?: string; spark?: boolean }) {
  return (
    <div aria-hidden="true" className={`relative ${className}`}>
      {spark && (
        <svg viewBox="0 0 120 40" className="absolute -top-[18%] left-1/2 w-[70%] -translate-x-1/2 overflow-visible" fill="none" stroke="currentColor" strokeWidth={6} strokeLinecap="round">
          <path d="M22 34 8 18" className="stroke-box-2" />
          <path d="M98 34l14-16" className="stroke-box-2" />
          <path d="M60 28V4" className="stroke-box-2" />
        </svg>
      )}
      <span className="absolute top-[10%] left-[4%] flex h-[66%] w-[46%] -rotate-12 items-center justify-center border-[3px] border-line bg-box-4 text-[clamp(1.5rem,4vw,2.75rem)] font-black text-on-box shadow-brutal-sm">
        A
      </span>
      <span className="absolute top-[8%] right-[4%] flex h-[66%] w-[46%] rotate-12 items-center justify-center border-[3px] border-line bg-box-1 text-[clamp(1.5rem,4vw,2.75rem)] font-black text-on-box shadow-brutal-sm">
        B
      </span>
      <svg viewBox="0 0 24 24" className="absolute top-[52%] left-[36%] h-[40%] w-[28%]" strokeLinejoin="round">
        <path d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z" className="fill-box-2 stroke-line" strokeWidth={2} />
      </svg>
    </div>
  );
}

// A duel state's mark: waiting shows my card (my initial) and a "?" card for the friend who
// hasn't answered; closed shows the two cards torn apart. Decorative only.
export function DuelStateArt({ kind, initial, className = "" }: { kind: "waiting" | "closed"; initial: string; className?: string }) {
  const card = "absolute flex h-[70%] w-[44%] items-center justify-center border-[3px] border-line text-[clamp(1.5rem,3.5vw,2.5rem)] font-black text-on-box shadow-brutal-sm";
  return (
    <div aria-hidden="true" className={`relative ${className}`}>
      <svg viewBox="0 0 120 40" className="absolute -top-[16%] left-1/2 w-[50%] -translate-x-1/2 overflow-visible" fill="none" strokeWidth={6} strokeLinecap="round">
        <path d="M24 34 12 18M96 34l12-16M60 28V6" className="stroke-line" />
      </svg>
      {kind === "waiting" ? (
        <>
          <span className={`${card} top-[18%] left-[4%] -rotate-12 bg-box-4`}>{initial}</span>
          <span className={`${card} top-[12%] right-[4%] rotate-12 bg-box-1`}>?</span>
        </>
      ) : (
        // Torn in two: outlined all round (the torn edge too), each half with its hard shadow.
        <svg viewBox="0 0 200 150" className="absolute inset-0 h-full w-full overflow-visible" strokeLinejoin="round">
          <g transform="rotate(-12 60 85)">
            <polygon points="26,38 98,38 90,62 102,82 88,106 98,136 26,136" transform="translate(6 6)" className="fill-line" />
            <polygon points="26,38 98,38 90,62 102,82 88,106 98,136 26,136" className="fill-box-4 stroke-line" strokeWidth={4} />
          </g>
          <g transform="rotate(12 140 85)">
            <polygon points="108,34 178,34 178,132 106,132 118,106 104,84 116,60" transform="translate(6 6)" className="fill-line" />
            <polygon points="108,34 178,34 178,132 106,132 118,106 104,84 116,60" className="fill-[#f8c9ba] stroke-line" strokeWidth={4} />
          </g>
        </svg>
      )}
    </div>
  );
}
