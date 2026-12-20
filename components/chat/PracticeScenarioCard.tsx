import { ArrowRight } from "lucide-react";
import ScenarioIllustration from "./ScenarioIllustration";

interface PracticeScenarioCardProps {
  index: number;
  title: string;
  objection: string;
  onSelect: () => void;
}

export function PracticeScenarioCard({
  index,
  title,
  objection,
  onSelect,
}: PracticeScenarioCardProps) {
  const shortcut = String(index + 1);

  return (
    <button
      type="button"
      aria-keyshortcuts={shortcut}
      onClick={onSelect}
      className="group app-focus tap-highlight-none surface-card-interactive flex items-center gap-2 rounded-2xl bg-white p-3 text-start cursor-pointer @sm:gap-5 @sm:p-5 @min-[42rem]:flex-col @min-[42rem]:items-stretch @min-[42rem]:gap-3 @min-[54rem]:p-6 motion-reduce:transition-none"
    >
      <span
        aria-hidden="true"
        className="w-[29%] max-w-36 shrink-0 @min-[42rem]:w-full @min-[42rem]:max-w-44 @min-[42rem]:self-center motion-safe:transition-transform motion-safe:duration-(--duration-fast) motion-safe:ease-(--ease-smooth-out) motion-safe:group-hover:-translate-y-1 motion-safe:group-hover:rotate-[-2deg]"
      >
        <ScenarioIllustration index={index} />
      </span>
      <span className="flex flex-1 flex-col">
        <span className="text-[17px] leading-tight font-semibold tracking-tight @sm:text-xl">
          {title}
        </span>
        <span className="mt-1 mb-3 flex-1 text-[13px] leading-relaxed text-[var(--ink-secondary)] @sm:text-sm @min-[42rem]:mt-2 @min-[42rem]:mb-6 @min-[54rem]:text-[15px]">
          “{objection}”
        </span>
        <span className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--accent-text)]">
          Practice scenario
          <ArrowRight size={15} aria-hidden="true" className="rtl:rotate-180" />
          <kbd
            aria-hidden="true"
            className="ms-auto hidden size-5 place-items-center rounded border border-[var(--border-default)] font-mono text-[11px] font-normal text-[var(--ink-secondary)] sm:pointer-fine:grid"
          >
            {shortcut}
          </kbd>
        </span>
      </span>
    </button>
  );
}
