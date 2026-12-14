"use client";

import { useMemo, useState } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export interface SortCol {
  label: string;
  /** Numbers sort high-first on the first click and sit right-aligned. */
  numeric?: boolean;
  /** For the header's tooltip: what the column is. */
  title?: string;
  /** Extra classes for this column's body cells (bold for the key figure). */
  cell?: string;
  /** Not sortable (a rank number, a name list already in order). */
  fixed?: boolean;
}

export interface SortRow {
  id: string;
  /** Rendered cells, one per column (may be server-rendered). */
  cells: React.ReactNode[];
  /** What each column sorts by; null always goes last. */
  values: (number | string | null)[];
}

/** A small stats table whose columns sort on click, in place; the first click on a
 * number puts the highest first. The order it arrives in is the default. */
export function SortTable({ cols, rows, sorted, className }: {
  cols: SortCol[]; rows: SortRow[];
  /** The column the arriving order is already sorted by (marked, not re-sorted). */
  sorted?: { col: number; dir: "asc" | "desc" };
  className?: string;
}) {
  const [by, setBy] = useState<{ col: number; dir: "asc" | "desc" } | null>(null);
  const view = useMemo(() => {
    if (!by) return rows;
    const k = by.dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const x = a.values[by.col], y = b.values[by.col];
      if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
      return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y))) * k;
    });
  }, [rows, by]);
  const shown = by ?? sorted ?? null;
  const click = (i: number) => setBy((cur) =>
    cur?.col === i || (!cur && sorted?.col === i)
      ? { col: i, dir: (cur ?? sorted)!.dir === "desc" ? "asc" : "desc" }
      : { col: i, dir: cols[i].numeric ? "desc" : "asc" });
  return (
    <div className={cn("border-y", className)}>
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {cols.map((c, i) => {
              const on = shown?.col === i;
              return (
                <TableHead key={c.label} title={c.title}
                  aria-sort={on ? (shown!.dir === "asc" ? "ascending" : "descending") : undefined}
                  className={cn("label h-9", c.numeric && "text-right")}>
                  {c.fixed ? c.label : (
                    <button type="button" onClick={() => click(i)}
                      className={cn("inline-flex items-center gap-1 uppercase hover:text-foreground focus-visible:text-foreground",
                        c.numeric && "flex-row-reverse", on && "text-foreground")}>
                      {c.label}
                      <span aria-hidden className={cn("w-2 text-[9px]", !on && "opacity-0")}>{shown?.dir === "asc" ? "▲" : "▼"}</span>
                    </button>
                  )}
                </TableHead>
              );
            })}
          </TableRow>
        </TableHeader>
        <TableBody className="font-mono tnum">
          {view.map((r) => (
            <TableRow key={r.id}>
              {r.cells.map((cell, i) => (
                <TableCell key={i} className={cn(cols[i].numeric && "text-right", cols[i].cell, shown?.col === i && "font-semibold")}>
                  {cell}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
