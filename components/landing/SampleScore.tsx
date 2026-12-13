import { ScoreRing, SubtleNumber } from "@/components/public/transitions";

export function SampleScore({
  score,
  compact = false,
  ringClassName = "text-[var(--accent-indicator)]",
}: {
  score: number;
  compact?: boolean;
  ringClassName?: string;
}) {
  return (
    <ScoreRing
      score={score}
      size={compact ? 56 : 64}
      strokeWidth={4}
      className={`${ringClassName} motion-reduce:[&_circle]:transition-none!`}
      trackClassName="text-[var(--ink-muted)]"
    >
      <span dir="ltr" className="font-semibold tabular-nums text-[var(--ink-primary)]">
        <span className="sr-only">Evaluation score </span>
        <SubtleNumber value={score} className={compact ? "text-lg" : "text-2xl"} />
        <span className="ms-0.5 text-sm font-normal text-[var(--ink-muted)]">/5</span>
      </span>
    </ScoreRing>
  );
}
