import type { Outcome } from "@/lib/team-stats";
import { cx } from "@/components/ui";

const OUTCOME_STYLE: Record<Outcome, string> = {
  W: "bg-accent/20 text-accent",
  D: "bg-pitch-700 text-muted",
  L: "bg-red-400/20 text-red-300",
};
export const OUTCOME_LETTER: Record<Outcome, string> = { W: "G", D: "B", L: "M" };
export const OUTCOME_WORD: Record<Outcome, string> = { W: "galibiyet", D: "beraberlik", L: "mağlubiyet" };

/** G / B / M kutusu */
export function OutcomeBox({ outcome, className }: { outcome: Outcome; className?: string }) {
  return (
    <span
      title={OUTCOME_WORD[outcome]}
      className={cx("flex h-6 w-6 shrink-0 items-center justify-center rounded text-xs font-bold", OUTCOME_STYLE[outcome], className)}
    >
      {OUTCOME_LETTER[outcome]}
    </span>
  );
}
