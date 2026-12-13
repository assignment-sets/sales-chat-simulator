"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown, Search, X } from "lucide-react";
import type { DashboardMemberSummary as Member } from "@/app/api/dashboard/route";
import { Button } from "@/components/ui/shadcn/button";
import { CollapsibleTrigger } from "@/components/ui/shadcn/collapsible";
import { Empty, EmptyDescription, EmptyTitle } from "@/components/ui/shadcn/empty";
import { Input } from "@/components/ui/shadcn/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/shadcn/table";
import { cn } from "@/lib/utils";
import { CompactScore, DashboardCard, MemberAvatar, PanelTitle } from "./DashboardUI";
import { DashboardDisclosure } from "./DashboardDisclosure";

interface TeamMembersProps {
  members: Member[];
  onSelectMember: (member: Member) => void;
}

export function filterMembers(members: Member[], query: string) {
  const term = query.trim().toLowerCase();
  if (!term) return members;
  return members.filter(({ fullName, email, role }) =>
    [fullName, email, role].some((value) => value?.toLowerCase().includes(term))
  );
}

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

function lastActive({ lastActiveAt }: Member) {
  if (!lastActiveAt) return "No activity yet";
  const timestamp = Date.parse(lastActiveAt);
  return Number.isNaN(timestamp) ? "—" : dateFormat.format(timestamp);
}

interface MemberColumn {
  label: string;
  width: string;
  cellClass?: string;
  value: (m: Member) => ReactNode;
}

const results: MemberColumn[] = [
  {
    label: "Sessions",
    width: "w-20",
    value: (m: Member) => m.simulationsCount.toLocaleString(),
  },
  {
    label: "Win rate",
    width: "w-22",
    value: (m: Member) =>
      m.winRate === null ? (
        <span className="text-muted-foreground">—</span>
      ) : (
        <span
          className={cn(
            "font-medium",
            m.winRate >= 50 ? "text-(--dashboard-won-text)" : "text-(--dashboard-lost-text)"
          )}
        >
          {m.winRate}%
        </span>
      ),
  },
  {
    label: "Score",
    width: "w-20",
    value: (m: Member) =>
      m.avgScore === null ? (
        <span className="text-muted-foreground">—</span>
      ) : (
        <CompactScore score={m.avgScore} />
      ),
  },
];

const usage: MemberColumn[] = [
  {
    label: "Messages",
    width: "w-22",
    value: (m: Member) => m.messagesCount.toLocaleString(),
  },
  {
    label: "Tokens",
    width: "w-28",
    value: (m: Member) => m.tokensUsed.toLocaleString(),
  },
  {
    label: "Last active",
    width: "w-30",
    cellClass: "text-muted-foreground",
    value: lastActive,
  },
];

const columns: MemberColumn[] = [...results, ...usage];

function Identity({ member }: { member: Member }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <MemberAvatar member={member} />
      <div className="min-w-0 wrap-anywhere">
        <div className="font-medium text-[var(--ink-primary)]">{member.fullName || member.email}</div>
        {member.fullName && member.email !== member.fullName && (
          <div className="text-[0.8125rem] text-muted-foreground">{member.email}</div>
        )}
      </div>
    </div>
  );
}

function Inspect({ member, onSelectMember }: Pick<TeamMembersProps, "onSelectMember"> & { member: Member }) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="h-11 rounded-lg border-[var(--border-default)] bg-[var(--surface-canvas)] shadow-(--shadow-pill) hover:bg-[var(--surface-subtle)] @min-[59rem]:h-8 @min-[59rem]:px-3"
      aria-label={`Inspect ${member.fullName || member.email}`}
      disabled={member.simulationsCount === 0}
      onClick={() => onSelectMember(member)}
    >
      Inspect
    </Button>
  );
}

function MemberTable({ members, onSelectMember }: TeamMembersProps) {
  return (
    <div className="hidden @min-[59rem]:block">
      <Table aria-label="Team members" className="table-fixed tabular-nums [&_tr]:border-[var(--border-subtle)]">
        <TableHeader className="bg-[var(--surface-subtle)]/75 [&_th]:h-10 [&_th]:text-xs [&_th]:font-medium [&_th]:text-muted-foreground [&_th]:whitespace-normal">
          <TableRow className="hover:bg-transparent">
            <TableHead className="min-w-[14rem] ps-6 text-start">Member</TableHead>
            <TableHead className="w-20 text-start">Role</TableHead>
            {columns.map(({ label, width }) => (
              <TableHead key={label} className={`${width} text-end`}>{label}</TableHead>
            ))}
            <TableHead className="w-24 pe-6"><span className="sr-only">Actions</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody className="[&_td]:py-3.5 [&_td]:whitespace-normal [&_td]:wrap-anywhere">
          {members.map((member) => (
            <TableRow key={member.userId} className="hover:bg-[var(--surface-subtle)]/60">
              <TableCell className="ps-6"><Identity member={member} /></TableCell>
              <TableCell className="text-muted-foreground capitalize">{member.role}</TableCell>
              {columns.map(({ label, cellClass, value }) => (
                <TableCell key={label} className={cn("text-end", cellClass)}>
                  <bdi>{value(member)}</bdi>
                </TableCell>
              ))}
              <TableCell className="pe-6 text-end">
                <Inspect member={member} onSelectMember={onSelectMember} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function MemberSummaries({ members, onSelectMember }: TeamMembersProps) {
  return (
    <ul className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)] text-sm tabular-nums @min-[59rem]:hidden">
      {members.map((member) => (
        <li key={member.userId} className="p-4 @sm:px-6">
          <DashboardDisclosure content={
            <dl className="grid gap-2.5 pt-4 text-[0.8125rem] @sm:grid-cols-3">
              {usage.map(({ label, value }) => (
                <div key={label} className="flex justify-between gap-2 @sm:block">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="font-medium text-[var(--ink-primary)] wrap-anywhere">{value(member)}</dd>
                </div>
              ))}
            </dl>
          }>
            <div className="grid grid-cols-1 items-center gap-4 @2xl:grid-cols-[minmax(0,1fr)_15rem_auto]">
              <div className="flex items-center justify-between gap-3">
                <Identity member={member} />
                <span className="shrink-0 text-[0.8125rem] text-muted-foreground capitalize">
                  {member.role}
                </span>
              </div>
              <dl className="grid grid-cols-3 gap-2">
                {results.map(({ label, value }) => (
                  <div key={label} className="text-center first:text-start last:text-end @2xl:text-center">
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd className="mt-0.5 wrap-anywhere font-medium"><bdi>{value(member)}</bdi></dd>
                  </div>
                ))}
              </dl>
              <div className="flex items-center justify-between gap-3">
                <CollapsibleTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="t-acc-head h-11 px-2 text-muted-foreground hover:bg-[var(--surface-subtle)] hover:text-[var(--ink-primary)]"
                    aria-label={`Details for ${member.fullName || member.email}`}
                  >
                    Details
                    <ChevronDown className="t-acc-chevron" aria-hidden />
                  </Button>
                </CollapsibleTrigger>
                <Inspect member={member} onSelectMember={onSelectMember} />
              </div>
            </div>
          </DashboardDisclosure>
        </li>
      ))}
    </ul>
  );
}

export function TeamMembers({ members, onSelectMember }: TeamMembersProps) {
  const [query, setQuery] = useState("");
  const filtered = filterMembers(members, query);

  return (
    <DashboardCard className="gap-4 overflow-hidden p-0 pt-5 sm:p-0 sm:pt-6">
      <div className="flex flex-col gap-3 px-5 sm:px-6 @xl:flex-row @xl:items-center @xl:justify-between">
        <div>
          <PanelTitle>Team members</PanelTitle>
          <p className="mt-0.5 text-[0.8125rem] text-muted-foreground">
            {members.length.toLocaleString()} {members.length === 1 ? "member" : "members"} in workspace
          </p>
        </div>
        <div className="relative @xl:w-64">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            placeholder="Search members"
            aria-label="Search members"
            className="h-9 rounded-lg border-[var(--border-default)] bg-[var(--surface-canvas)] ps-9 pe-8 text-base sm:text-sm focus-visible:border-[var(--border-strong)] [&::-webkit-search-cancel-button]:appearance-none"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape" && query.length > 0) {
                event.preventDefault();
                setQuery("");
              }
            }}
          />
          {query.length > 0 && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="t-fade-in absolute end-1.5 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors duration-(--duration-quick) hover:bg-[var(--surface-subtle)] hover:text-foreground"
            >
              <X size={14} strokeWidth={1.75} aria-hidden />
            </button>
          )}
        </div>
      </div>
      <span className="sr-only" role="status">
        {filtered.length} {filtered.length === 1 ? "member" : "members"} found
      </span>
      {filtered.length > 0 ? (
        <>
          <MemberTable members={filtered} onSelectMember={onSelectMember} />
          <MemberSummaries members={filtered} onSelectMember={onSelectMember} />
        </>
      ) : (
        <Empty className="gap-1 py-10">
          <EmptyTitle>{members.length ? "No matching members" : "No team members yet"}</EmptyTitle>
          {members.length > 0 && <EmptyDescription>Try another name, email or role.</EmptyDescription>}
        </Empty>
      )}
    </DashboardCard>
  );
}
