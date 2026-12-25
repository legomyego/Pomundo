/** The outline of an apple in a 120 x 125 box. */
const APPLE = "M60 34C46 22 12 24 10 62c-1 34 22 60 38 58 6-1 8-3 12-3s6 2 12 3c16 2 39-24 38-58C108 24 74 22 60 34z";
const TOP = 26;
const BOTTOM = 121;

/** An apple that fills up with the calories of the day. `share` = eaten / target. */
export function DayFruit({ share, label }: { share: number; label: string }) {
  const level = BOTTOM - (BOTTOM - TOP) * Math.min(Math.max(share, 0), 1);
  return (
    <svg viewBox="0 0 120 125" className="w-[7.75rem] shrink-0" role="img" aria-label={label}>
      <defs>
        <clipPath id="day-fruit">
          <path d={APPLE} />
        </clipPath>
      </defs>
      <path d={APPLE} className="fill-hero-foreground/15" />
      <g clipPath="url(#day-fruit)">
        <path
          d="M0 0q15-6 30 0t30 0 30 0 30 0V130H0z"
          className="fill-fruit transition-transform duration-500 motion-reduce:transition-none"
          style={{ transform: `translateY(${level}px)` }}
        />
      </g>
      <path
        d="M60 32C59 18 63 9 70 4"
        className="stroke-hero-foreground fill-none"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path d="M66 15c9-13 24-14 35-9-8 13-22 16-35 9z" className="fill-leaf" />
    </svg>
  );
}
