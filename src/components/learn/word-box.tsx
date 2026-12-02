import type { ReactNode } from "react";

import { boxCards } from "@/features/leitner/box-fill";

type Props = {
  box: number;
  count: number;
  // Words in the learner's fullest box: the scale for how full this one looks.
  fullest: number;
  children: ReactNode;
};

// Loose cards from front to back, each one higher: x, y, width, tilt in degrees.
const CARDS = [
  [72, 80, 190, 1],
  [104, 68, 168, 4],
  [66, 64, 196, -1],
  [96, 52, 178, 2],
  [82, 48, 160, -2],
  [118, 34, 160, 3],
  [78, 32, 176, -1],
  [110, 18, 166, 2],
  [92, 16, 150, -2],
  [122, 0, 140, 2],
];

// A Leitner box as an open, inked box seen from the front. The more words it
// holds, the higher its pile of cards.
export function WordBox({ box, count, fullest, children }: Props) {
  const fill = `var(--box-${box})`;
  const cards = CARDS.slice(0, boxCards(count, fullest, CARDS.length));

  return (
    <div className="@container relative aspect-[360/310]">
      <svg
        viewBox="0 0 360 310"
        aria-hidden="true"
        className="absolute inset-0 h-full w-full overflow-visible stroke-line"
        strokeWidth={6}
        strokeLinejoin="round"
      >
        <path d="M20 280V304H304L354 264V250H330Z" className="fill-line" stroke="none" />
        {/* Inside: back wall in shade, left wall lighter */}
        <path d="M55 60H334L290 100H55Z" fill={fill} />
        <path d="M55 60H334L290 100H55Z" className="fill-line/30" />
        <path d="M8 100 55 60V100Z" fill={fill} />
        <g fill="#fffdf8" strokeWidth={4}>
          {cards
            .map(([x, y, width, tilt]) => (
              <rect key={`${x}-${y}`} x={x} y={y} width={width} height={60} transform={`rotate(${tilt} ${x} ${y})`} />
            ))
            .reverse()}
        </g>
        {count === 0 && <path d="M212 8 222 32M250 4 246 30M286 22 270 40" fill="none" className="stroke-fg" strokeWidth={5} />}
        {/* Right wall and front */}
        <path d="M290 100 334 60V250L290 288Z" fill={fill} />
        <path d="M290 100 334 60V250L290 288Z" className="fill-line/30" />
        <path d="M8 100H290V288H8Z" fill={fill} />
      </svg>
      <div
        className="absolute top-[33%] left-[3%] flex h-[59%] w-[77%] flex-col items-center justify-center gap-[1cqw] text-center"
        style={{ color: box === 5 ? "var(--on-box-5)" : box === 3 ? "var(--on-box-3)" : "var(--on-box)" }}
      >
        {children}
      </div>
    </div>
  );
}
