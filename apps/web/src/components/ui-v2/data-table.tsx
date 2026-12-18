"use client";

import * as React from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { cn } from "@/lib/utils";

export interface Column<Row> {
  key: string;
  header: React.ReactNode;
  /** Cell content; defaults to row[key]. */
  cell?: (row: Row) => React.ReactNode;
  /** Makes the column sortable by this value. */
  sortValue?: (row: Row) => string | number | null | undefined;
  align?: "left" | "right";
  /** Figures: Geist Mono, tabular. */
  numeric?: boolean;
  className?: string;
}

export interface DataTableProps<Row> {
  columns: ReadonlyArray<Column<Row>>;
  rows: ReadonlyArray<Row>;
  rowKey: (row: Row) => string;
  /** Accessible caption (visually hidden). */
  caption: string;
  initialSort?: { key: string; direction: SortDirection };
  onRowClick?: (row: Row) => void;
  /** Shown in place of the body when there are no rows. */
  empty?: React.ReactNode;
  className?: string;
}

export type SortDirection = "ascending" | "descending";

function compare(a: unknown, b: unknown): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true });
}

/**
 * A plain, sortable table. Click a sortable header to sort ascending, again
 * for descending. Wide tables scroll sideways inside their own box.
 */
export function DataTable<Row>({
  columns,
  rows,
  rowKey,
  caption,
  initialSort,
  onRowClick,
  empty,
  className,
}: DataTableProps<Row>) {
  const [sort, setSort] = React.useState(initialSort ?? null);

  const sorted = React.useMemo(() => {
    const column = sort && columns.find((c) => c.key === sort.key);
    if (!sort || !column?.sortValue) return rows;
    const value = column.sortValue;
    const out = [...rows].sort((a, b) => compare(value(a), value(b)));
    return sort.direction === "descending" ? out.reverse() : out;
  }, [rows, columns, sort]);

  const toggle = (key: string) =>
    setSort((current) =>
      current?.key === key && current.direction === "ascending"
        ? { key, direction: "descending" }
        : { key, direction: "ascending" },
    );

  return (
    <div className={cn("w-full overflow-x-auto", className)} data-table-scroll="">
      <table className="w-full min-w-max border-collapse text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line">
            {columns.map((column) => {
              const active = sort?.key === column.key;
              const right = column.align === "right" || column.numeric;
              const Icon = !active
                ? ArrowUpDown
                : sort.direction === "ascending"
                  ? ArrowUp
                  : ArrowDown;
              return (
                <th
                  key={column.key}
                  scope="col"
                  aria-sort={
                    column.sortValue ? (active ? sort.direction : "none") : undefined
                  }
                  className={cn(
                    "whitespace-nowrap px-4 py-2.5 text-xs font-medium text-ink-muted",
                    right ? "text-right" : "text-left",
                  )}
                >
                  {column.sortValue ? (
                    <button
                      type="button"
                      onClick={() => toggle(column.key)}
                      className={cn(
                        "inline-flex items-center gap-1 rounded hover:text-ink",
                        active && "text-ink",
                      )}
                    >
                      {column.header}
                      <Icon aria-hidden className="h-3 w-3" />
                    </button>
                  ) : (
                    column.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.length === 0 && empty ? (
            <tr>
              <td colSpan={columns.length}>{empty}</td>
            </tr>
          ) : (
            sorted.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={cn(
                  "border-b border-line-2 last:border-0",
                  onRowClick && "cursor-pointer hover:bg-panel",
                )}
              >
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={cn(
                      "whitespace-nowrap px-4 py-3 text-ink",
                      (column.align === "right" || column.numeric) && "text-right",
                      column.numeric && "font-mono tabular-nums",
                      column.className,
                    )}
                  >
                    {column.cell
                      ? column.cell(row)
                      : String((row as Record<string, unknown>)[column.key] ?? "")}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
