// One-shot completion seal: draws the check on mount via @starting-style.
export function CompletionSeal() {
  return (
    <div className="relative flex size-12 shrink-0 items-center justify-center">
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 scale-125 rounded-full border border-leaf/30 opacity-0 transition-[opacity,scale] duration-700 ease-(--ease-snappy) motion-safe:starting:scale-95 motion-safe:starting:opacity-70"
      />
      <span className="flex size-full items-center justify-center rounded-full bg-leaf/15 text-leaf-ink ring-1 ring-leaf/25 transition-[opacity,scale] duration-300 ease-(--ease-snappy) starting:opacity-0 motion-safe:starting:scale-90">
        <svg aria-hidden viewBox="0 0 24 24" fill="none" className="size-6">
          <path
            d="M5.5 12.5l4.2 4.2L18.5 7.5"
            stroke="currentColor"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={28}
            strokeDashoffset={0}
            className="motion-safe:transition-[stroke-dashoffset] motion-safe:delay-100 motion-safe:duration-500 motion-safe:ease-(--ease-snappy) motion-safe:starting:[stroke-dashoffset:28]"
          />
        </svg>
      </span>
    </div>
  );
}
