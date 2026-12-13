import React from "react";
import { cn } from "@/lib/utils";

export interface EditorialTableColumn<T> {
  key: string;
  header: string;
  widthClass?: string;
  cellClassName?: string;
  render: (row: T) => React.ReactNode;
}

export interface EditorialTableProps<T> {
  columns: EditorialTableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  className?: string;
}

/**
 * Borderless horizontal-rule specification table on desktop that restacks
 * cleanly into labelled definition blocks on mobile so columns never clip.
 */
export function EditorialTable<T>({
  columns,
  rows,
  rowKey,
  className,
}: EditorialTableProps<T>) {
  return (
    <div className={cn("w-full", className)}>
      {/* Desktop Table */}
      <div className="hidden md:block w-full">
        <table className="w-full text-left border-collapse table-fixed">
          <thead>
            <tr className="border-b border-[var(--border-default)]">
              {columns.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  className={cn(
                    "py-3 pr-5 last:pr-0 text-[13px] font-medium text-[var(--ink-primary)] align-bottom",
                    col.widthClass
                  )}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {rows.map((row) => (
              <tr
                key={rowKey(row)}
                className="transition-colors duration-150 hover:bg-[var(--surface-subtle)]/70"
              >
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={cn(
                      "py-4 pr-5 last:pr-0 text-[14px] leading-[1.55] text-[var(--ink-secondary)] align-top break-words",
                      col.cellClassName
                    )}
                  >
                    {col.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile Stacked Rows (zero horizontal overflow) */}
      <div className="md:hidden border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
        {rows.map((row) => (
          <dl key={rowKey(row)} className="py-4 space-y-2.5">
            {columns.map((col, idx) => (
              <div key={col.key} className="grid grid-cols-1 gap-0.5">
                <dt className="text-[12px] font-medium text-[var(--ink-muted)]">
                  {col.header}
                </dt>
                <dd
                  className={cn(
                    "text-[14px] leading-[1.55]",
                    idx === 0
                      ? "font-semibold text-[var(--ink-primary)]"
                      : "text-[var(--ink-secondary)]",
                    col.cellClassName
                  )}
                >
                  {col.render(row)}
                </dd>
              </div>
            ))}
          </dl>
        ))}
      </div>
    </div>
  );
}
