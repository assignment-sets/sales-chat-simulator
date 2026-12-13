import type { ComponentProps, ReactNode } from "react";
import { Star } from "lucide-react";
import type { DashboardMemberSummary } from "@/app/api/dashboard/route";
import { Avatar, AvatarFallback } from "@/components/ui/shadcn/avatar";
import { Card } from "@/components/ui/shadcn/card";
import { Empty, EmptyDescription } from "@/components/ui/shadcn/empty";
import { Progress } from "@/components/ui/shadcn/progress";
import { TabsList, TabsTrigger } from "@/components/ui/shadcn/tabs";
import { cn } from "@/lib/utils";

export function DashboardCard({ className, ...props }: ComponentProps<typeof Card>) {
  return (
    <Card
      className={cn(
        "@container min-w-0 gap-5 rounded-2xl bg-[var(--surface-canvas)] surface-card p-5 sm:p-6",
        className
      )}
      {...props}
    />
  );
}

export function PanelTitle({ className, ...props }: ComponentProps<"h2">) {
  return (
    <h2
      className={cn(
        "text-[1rem] sm:text-[1.0625rem] font-semibold tracking-[-0.015em] leading-[1.25] text-[var(--ink-primary)]",
        className
      )}
      {...props}
    />
  );
}

export function MemberAvatar({ member, className }: {
  member: DashboardMemberSummary;
  className?: string;
}) {
  const parts = (member.fullName.trim() || member.email).split(/\s+/);
  const initials = parts
    .filter((_, index) => index === 0 || index === parts.length - 1)
    .map((part) => Array.from(part)[0]).join("").toUpperCase();
  return (
    <Avatar className={className} aria-hidden="true">
      <AvatarFallback className="bg-[var(--surface-subtle)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--ink-secondary)]">
        <bdi>{initials}</bdi>
      </AvatarFallback>
    </Avatar>
  );
}

export function ChartEmpty({ children }: { children: ReactNode }) {
  return (
    <Empty className="p-4 md:p-6">
      <EmptyDescription>{children}</EmptyDescription>
    </Empty>
  );
}

export function scoreBand(score: number): "low" | "fair" | "high" {
  if (score >= 4) return "high";
  if (score < 3) return "low";
  return "fair";
}

const scoreColors = {
  high: "text-(--dashboard-won)",
  fair: "text-(--dashboard-mid)",
  low: "text-(--dashboard-lost)",
};

export function RatingStars({ score }: { score: number }) {
  return (
    <span aria-hidden className={cn("inline-flex gap-0.5", scoreColors[scoreBand(score)])}>
      {[0, 1, 2, 3, 4].map((index) => (
        <span key={index} className="relative size-3 @min-[19rem]:size-3.5">
          <Star className="size-full text-(--border-default)" strokeWidth={1.5} />
          <Star fill="currentColor"
            className="absolute inset-0 size-full rtl:-scale-x-100 motion-safe:transition-[clip-path] motion-safe:duration-(--duration-fast)"
            style={{ clipPath: `inset(0 ${Math.round(Math.min(1, Math.max(0, index + 1 - score)) * 100)}% 0 0)` }} />
        </span>
      ))}
    </span>
  );
}

export function CompactScore({ score }: { score: number }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className="sr-only">{score} / 5</span>
      <span aria-hidden>{score}</span>
      <Star aria-hidden size={13} fill="currentColor" className={scoreColors[scoreBand(score)]} />
    </span>
  );
}

// Values are also printed alongside the bars in the reading order.
export function ComparisonBar({ percent, winRate = false }: {
  percent: number;
  winRate?: boolean;
}) {
  return (
    <Progress
      aria-hidden="true"
      value={percent}
      className={cn("h-2", winRate
        ? "bg-[color-mix(in_oklch,var(--dashboard-lost)_78%,var(--surface-muted))] *:data-[slot=progress-indicator]:bg-(--dashboard-won)"
        : "bg-[var(--surface-muted)] *:data-[slot=progress-indicator]:bg-[var(--surface-ink)]"
      )}
    />
  );
}

export function ChartTabs({ label, options }: {
  label: string;
  options: [string, string][];
}) {
  return (
    <TabsList aria-label={label} className="dashboard-tabs t-tabs">
      <span aria-hidden="true" className="t-tabs-pill" />
      {options.map(([value, title]) => (
        <TabsTrigger key={value} value={value} className="t-tab">
          {title}
        </TabsTrigger>
      ))}
    </TabsList>
  );
}
