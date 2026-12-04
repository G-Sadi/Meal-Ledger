"use client";

import React, { useMemo, useState } from "react";
import {
  createColumnHelper,
  flexRender,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import { Lock, Minus, Plus, Search, Sparkles } from "lucide-react";
import { Badge, Card, MemberAvatar } from "@/components/ui/primitives";
import {
  formatCurrency,
  formatSignedCurrency,
  isWeekendDay,
} from "@/lib/meal-math";
import { cn } from "@/lib/utils";
import type {
  ComputedMonthLedger,
  CurrencySymbol,
  MealType,
  MemberComputedRow,
} from "@/types/mess";

interface MatrixTableRow {
  id: string;
  memberRow: MemberComputedRow;
  slot: MealType;
  memberIndex: number;
}

const matrixFeatures = tableFeatures({});
const columnHelper = createColumnHelper<typeof matrixFeatures, MatrixTableRow>();

const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export function MealMatrixTable({
  ledger,
  currency,
  canEdit,
  linkedMemberId,
  onUpdateMealCell,
  onQuickBazarDay,
}: {
  ledger: ComputedMonthLedger;
  currency: CurrencySymbol;
  canEdit: boolean;
  linkedMemberId: string | null;
  onUpdateMealCell: (params: {
    memberId: string;
    memberName: string;
    day: number;
    mealType: MealType;
    newValue: number;
  }) => Promise<void>;
  onQuickBazarDay?: (day: number) => void;
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [editingCell, setEditingCell] = useState<{
    memberId: string;
    day: number;
    slot: MealType;
  } | null>(null);
  const [customDraft, setCustomDraft] = useState("");

  const today = new Date();
  const isCurrentCalendarMonth =
    today.getFullYear() === ledger.year && today.getMonth() + 1 === ledger.month;
  const todayDay = isCurrentCalendarMonth ? today.getDate() : -1;

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return ledger.memberRows;
    return ledger.memberRows.filter((row) =>
      row.member.displayName.toLowerCase().includes(q),
    );
  }, [ledger.memberRows, searchQuery]);

  const tableData = useMemo<MatrixTableRow[]>(() => {
    const rows: MatrixTableRow[] = [];
    filteredMembers.forEach((memberRow, idx) => {
      rows.push({
        id: `${memberRow.member.id}-l`,
        memberRow,
        slot: "l",
        memberIndex: idx,
      });
      rows.push({
        id: `${memberRow.member.id}-d`,
        memberRow,
        slot: "d",
        memberIndex: idx,
      });
    });
    return rows;
  }, [filteredMembers]);

  const dayNumbers = useMemo(
    () => Array.from({ length: ledger.daysInMonth }, (_, i) => i + 1),
    [ledger.daysInMonth],
  );

  const columns = useMemo(() => {
    const dayCols = dayNumbers.map((day) => {
      const dow = new Date(ledger.year, ledger.month - 1, day).getDay();
      const weekday = WEEKDAY_SHORT[dow] ?? "";
      const weekend = isWeekendDay(ledger.year, ledger.month, day);
      const isToday = day === todayDay;

      return columnHelper.display({
        id: `day-${day}`,
        header: () => (
          <div className="flex flex-col items-center justify-center leading-tight">
            {isToday ? (
              <span className="mb-0.5 rounded bg-indigo-600 px-1 py-px text-[9px] font-bold uppercase tracking-wider text-white">
                Today
              </span>
            ) : null}
            <span
              className={cn(
                "text-xs font-semibold tabular-nums",
                isToday
                  ? "text-indigo-600 dark:text-indigo-400"
                  : weekend
                    ? "text-amber-700 dark:text-amber-400"
                    : "text-slate-700 dark:text-slate-200",
              )}
            >
              {day}
            </span>
            <span className="text-[10px] font-normal text-slate-400 dark:text-slate-500">
              {weekday}
            </span>
          </div>
        ),
        cell: (info) => {
          const row = info.row.original;
          const value = row.memberRow.days[String(day)]?.[row.slot] ?? 0;
            const isEditing =
              canEdit &&
              editingCell?.memberId === row.memberRow.member.id &&
              editingCell?.day === day &&
              editingCell?.slot === row.slot;

            const commitValue = (nextVal: number) => {
              setEditingCell(null);
              void onUpdateMealCell({
                memberId: row.memberRow.member.id,
                memberName: row.memberRow.member.displayName,
                day,
                mealType: row.slot,
                newValue: nextVal,
              });
            };

            return (
              <div className="relative flex items-center justify-center">
                <button
                  type="button"
                  disabled={!canEdit}
                  aria-label={`${row.memberRow.member.displayName} Day ${day} ${
                    row.slot === "l" ? "Lunch" : "Dinner"
                  }: ${value}`}
                  onClick={() => {
                    if (!canEdit) return;
                    if (isEditing) {
                      setEditingCell(null);
                    } else {
                      setCustomDraft(String(value));
                      setEditingCell({
                        memberId: row.memberRow.member.id,
                        day,
                        slot: row.slot,
                      });
                    }
                  }}
                  onKeyDown={(e) => {
                    if (!canEdit) return;
                    if (/^[0-9]$/.test(e.key)) {
                      e.preventDefault();
                      commitValue(Number(e.key));
                    }
                  }}
                  className={cn(
                    "flex h-7 w-8 items-center justify-center rounded-md text-xs font-semibold tabular-nums transition",
                    value === 0 &&
                      "text-slate-300 dark:text-slate-600",
                    value === 1 &&
                      (row.slot === "l"
                        ? "bg-emerald-500/12 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                        : "bg-indigo-500/12 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"),
                    value >= 2 &&
                      "bg-amber-500/20 text-amber-800 ring-1 ring-amber-500/35 dark:text-amber-300",
                    canEdit
                      ? "cursor-pointer hover:ring-2 hover:ring-indigo-500/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                      : "cursor-default",
                    isEditing && "ring-2 ring-indigo-600",
                  )}
                >
                  {value}
                </button>

                {isEditing ? (
                  <div
                    role="dialog"
                    aria-label={`Edit Day ${day} ${row.slot === "l" ? "Lunch" : "Dinner"}`}
                    className="absolute top-9 left-1/2 z-40 w-44 -translate-x-1/2 rounded-xl border border-slate-200 bg-white p-2.5 shadow-xl dark:border-slate-700 dark:bg-slate-900"
                  >
                    <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      <span>
                        {row.memberRow.member.displayName} • D{day}{" "}
                        {row.slot.toUpperCase()}
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditingCell(null)}
                        className="text-slate-400 hover:text-slate-600"
                      >
                        ✕
                      </button>
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {[0, 1, 2, 3].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => commitValue(preset)}
                          className={cn(
                            "rounded-md border py-1 text-xs font-semibold tabular-nums transition",
                            value === preset
                              ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
                              : "border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800",
                          )}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                    <form
                      className="mt-2 flex items-center gap-1"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const parsed = Number(customDraft);
                        if (Number.isFinite(parsed)) {
                          commitValue(Math.max(0, Math.min(50, Math.floor(parsed))));
                        }
                      }}
                    >
                      <button
                        type="button"
                        aria-label="Decrease meal"
                        onClick={() => commitValue(Math.max(0, value - 1))}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <input
                        type="number"
                        min={0}
                        max={50}
                        value={customDraft}
                        onChange={(e) => setCustomDraft(e.target.value)}
                        aria-label="Custom meal count"
                        className="h-7 w-full rounded-md border border-slate-200 bg-transparent px-1.5 text-center text-xs font-semibold tabular-nums focus:border-indigo-500 focus:outline-none dark:border-slate-700"
                      />
                      <button
                        type="button"
                        aria-label="Increase meal"
                        onClick={() => commitValue(Math.min(50, value + 1))}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </form>
                  </div>
                ) : null}
              </div>
            );
          },
      });
    });

    return [
      columnHelper.display({
        id: "person",
        header: () => (
          <span className="text-left text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Person
          </span>
        ),
        cell: (info) => {
          const row = info.row.original;
          const isLinked =
            linkedMemberId !== null &&
            row.memberRow.member.id === linkedMemberId;
          if (row.slot === "d") {
            return (
              <div className="flex items-center pl-9 text-[11px] text-slate-400 dark:text-slate-500">
                Dinner row
              </div>
            );
          }
          return (
            <div className="flex items-center gap-2.5">
              <MemberAvatar
                name={row.memberRow.member.displayName}
                color={row.memberRow.member.avatarColor}
                size="sm"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {row.memberRow.member.displayName}
                  </span>
                  {isLinked ? (
                    <Badge tone="indigo" className="px-1.5 py-0 text-[10px]">
                      You
                    </Badge>
                  ) : null}
                </div>
                {row.memberRow.member.status === "archived" ? (
                  <span className="text-[10px] text-slate-400">Archived</span>
                ) : null}
              </div>
            </div>
          );
        },
      }),
      columnHelper.display({
        id: "slot",
        header: () => (
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            L/D
          </span>
        ),
        cell: (info) => {
          const slot = info.row.original.slot;
          return (
            <span
              className={cn(
                "inline-flex h-6 w-6 items-center justify-center rounded-md text-[11px] font-bold uppercase",
                slot === "l"
                  ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                  : "bg-indigo-500/12 text-indigo-700 dark:text-indigo-300",
              )}
            >
              {slot}
            </span>
          );
        },
      }),
      ...dayCols,
      columnHelper.display({
        id: "mealCount",
        header: () => <span>Meals</span>,
        cell: (info) => {
          const { memberRow, slot } = info.row.original;
          if (slot === "l") {
            return (
              <div className="text-right tabular-nums">
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  {memberRow.mealCount}
                </div>
                <div className="text-[10px] text-slate-400">
                  L: {memberRow.lunchCount}
                </div>
              </div>
            );
          }
          return (
            <div className="text-right text-[10px] tabular-nums text-slate-400">
              D: {memberRow.dinnerCount}
            </div>
          );
        },
      }),
      columnHelper.display({
        id: "mealCost",
        header: () => <span>Meal Cost</span>,
        cell: (info) => {
          const { memberRow, slot } = info.row.original;
          if (slot === "d") return null;
          return (
            <span className="text-xs font-medium tabular-nums text-slate-700 dark:text-slate-300">
              {formatCurrency(memberRow.mealCost, currency)}
            </span>
          );
        },
      }),
      columnHelper.display({
        id: "bills",
        header: () => <span>Bills</span>,
        cell: (info) => {
          const { memberRow, slot } = info.row.original;
          if (slot === "d") return null;
          return (
            <span className="text-xs tabular-nums text-slate-600 dark:text-slate-400">
              {formatCurrency(memberRow.utilityShare, currency)}
            </span>
          );
        },
      }),
      columnHelper.display({
        id: "totalCost",
        header: () => <span>Total Cost</span>,
        cell: (info) => {
          const { memberRow, slot } = info.row.original;
          if (slot === "d") return null;
          return (
            <span className="text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {formatCurrency(memberRow.totalCost, currency)}
            </span>
          );
        },
      }),
      columnHelper.display({
        id: "deposits",
        header: () => <span>Deposits</span>,
        cell: (info) => {
          const { memberRow, slot } = info.row.original;
          if (slot === "d") {
            return memberRow.deposits.length > 0 ? (
              <span className="text-[10px] tabular-nums text-slate-400">
                {memberRow.deposits.length} inst.
              </span>
            ) : null;
          }
          return (
            <span className="text-xs font-medium tabular-nums text-slate-700 dark:text-slate-300">
              {formatCurrency(memberRow.totalDeposit, currency)}
            </span>
          );
        },
      }),
      columnHelper.display({
        id: "remaining",
        header: () => <span>Remaining</span>,
        cell: (info) => {
          const { memberRow, slot } = info.row.original;
          if (slot === "d") return null;
          const positive = memberRow.remainingMinor >= 0;
          return (
            <span
              className={cn(
                "inline-flex items-center rounded-md px-2 py-0.5 text-xs font-bold tabular-nums",
                positive
                  ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                  : "bg-rose-500/12 text-rose-700 dark:text-rose-300",
              )}
            >
              {formatSignedCurrency(memberRow.remaining, currency)}
            </span>
          );
        },
      }),
    ];
  }, [
    canEdit,
    currency,
    dayNumbers,
    editingCell,
    ledger.month,
    ledger.year,
    linkedMemberId,
    onUpdateMealCell,
    todayDay,
    customDraft,
  ]);

  const table = useTable({
    features: matrixFeatures,
    data: tableData,
    columns,
  });

  // Sticky column offsets (left & right pinned layout)
  const getStickyStyles = (colId: string, isHeader = false, zebra = false) => {
    const bgSurface = isHeader
      ? "bg-slate-50 dark:bg-slate-900"
      : zebra
        ? "bg-slate-50/95 dark:bg-slate-900/95"
        : "bg-white dark:bg-slate-950";

    switch (colId) {
      case "person":
        return {
          className: cn(
            "sticky left-0 min-w-[168px] max-w-[180px] border-r border-slate-200 dark:border-slate-800 text-left",
            bgSurface,
            isHeader ? "z-30" : "z-20",
          ),
        };
      case "slot":
        return {
          className: cn(
            "sticky left-[168px] w-[46px] min-w-[46px] border-r-2 border-slate-200 dark:border-slate-700 text-center",
            bgSurface,
            isHeader ? "z-30" : "z-20",
          ),
        };
      case "mealCount":
        return {
          className: cn(
            "sticky right-[450px] w-[72px] min-w-[72px] border-l-2 border-slate-200 dark:border-slate-700 text-right",
            bgSurface,
            isHeader ? "z-30" : "z-20",
          ),
        };
      case "mealCost":
        return {
          className: cn(
            "sticky right-[360px] w-[90px] min-w-[90px] border-l border-slate-200/70 dark:border-slate-800 text-right",
            bgSurface,
            isHeader ? "z-30" : "z-20",
          ),
        };
      case "bills":
        return {
          className: cn(
            "sticky right-[282px] w-[78px] min-w-[78px] border-l border-slate-200/70 dark:border-slate-800 text-right",
            bgSurface,
            isHeader ? "z-30" : "z-20",
          ),
        };
      case "totalCost":
        return {
          className: cn(
            "sticky right-[192px] w-[90px] min-w-[90px] border-l border-slate-200/70 dark:border-slate-800 text-right",
            bgSurface,
            isHeader ? "z-30" : "z-20",
          ),
        };
      case "deposits":
        return {
          className: cn(
            "sticky right-[102px] w-[90px] min-w-[90px] border-l border-slate-200/70 dark:border-slate-800 text-right",
            bgSurface,
            isHeader ? "z-30" : "z-20",
          ),
        };
      case "remaining":
        return {
          className: cn(
            "sticky right-0 w-[102px] min-w-[102px] border-l border-slate-200 dark:border-slate-800 text-right",
            bgSurface,
            isHeader ? "z-30" : "z-20",
          ),
        };
      default:
        return { className: "" };
    }
  };

  return (
    <Card className="overflow-hidden">
      {/* Matrix Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2
            id="meal-matrix-heading"
            className="text-sm font-semibold text-slate-900 dark:text-slate-100"
          >
            {ledger.daysInMonth}-Day Meal Matrix
          </h2>
          {canEdit ? (
            <Badge tone="indigo" className="gap-1">
              <Sparkles className="h-3 w-3" />
              Click any cell or press 0–9 to edit
            </Badge>
          ) : (
            <Badge tone="neutral" className="gap-1">
              <Lock className="h-3 w-3" />
              Read-Only Transparency View
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter member..."
              aria-label="Filter members in matrix"
              className="h-8 w-44 rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <div className="hidden items-center gap-2 text-[11px] text-slate-500 lg:flex">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500/30" />1 L
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-xs bg-indigo-500/30" />1 D
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-xs bg-amber-500/40" />
              2+ Guest
            </span>
          </div>
        </div>
      </div>

      {/* Scrollable Matrix Region */}
      {ledger.memberRows.length === 0 ? (
        <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          No members in this mess yet. Add members or import a CSV spreadsheet to
          populate the meal matrix.
        </div>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-labelledby="meal-matrix-heading"
          className="matrix-scroll relative max-h-[68vh] w-full overflow-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          <table className="w-max min-w-full border-separate border-spacing-0 text-sm">
            <thead className="sticky top-0 z-30">
              {table.getHeaderGroups().map((headerGroup) => (
                <tr key={headerGroup.id}>
                  {headerGroup.headers.map((header) => {
                    const colId = header.column.id;
                    const sticky = getStickyStyles(colId, true);
                    const dayNum = colId.startsWith("day-")
                      ? Number(colId.replace("day-", ""))
                      : -1;
                    const isWeekend =
                      dayNum > 0 && isWeekendDay(ledger.year, ledger.month, dayNum);
                    const isToday = dayNum === todayDay;

                    return (
                      <th
                        key={header.id}
                        scope="col"
                        className={cn(
                          "border-b border-slate-200 px-2 py-2.5 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:text-slate-300",
                          !sticky.className &&
                            (isToday
                              ? "min-w-[44px] bg-indigo-50 dark:bg-indigo-950/60"
                              : isWeekend
                                ? "min-w-[42px] bg-amber-50/70 dark:bg-amber-950/20"
                                : "min-w-[42px] bg-slate-50 dark:bg-slate-900"),
                          sticky.className,
                        )}
                      >
                        {flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )}
                      </th>
                    );
                  })}
                </tr>
              ))}
            </thead>

            <tbody>
              {table.getRowModel().rows.map((row) => {
                const { slot, memberIndex, memberRow } = row.original;
                const zebra = memberIndex % 2 === 1;
                const isLinked =
                  linkedMemberId !== null &&
                  memberRow.member.id === linkedMemberId;
                const isDinner = slot === "d";

                return (
                  <tr
                    key={row.id}
                    className={cn(
                      "transition-colors",
                      zebra
                        ? "bg-slate-50/70 dark:bg-slate-900/40"
                        : "bg-white dark:bg-slate-950",
                      isLinked &&
                        "bg-indigo-50/40 dark:bg-indigo-950/20",
                    )}
                  >
                    {row.getAllCells().map((cell) => {
                      const colId = cell.column.id;
                      const sticky = getStickyStyles(colId, false, zebra);
                      const dayNum = colId.startsWith("day-")
                        ? Number(colId.replace("day-", ""))
                        : -1;
                      const isWeekend =
                        dayNum > 0 &&
                        isWeekendDay(ledger.year, ledger.month, dayNum);
                      const isToday = dayNum === todayDay;

                      return (
                        <td
                          key={cell.id}
                          className={cn(
                            "px-2 py-1.5",
                            isDinner
                              ? "border-b-2 border-slate-200/90 dark:border-slate-800"
                              : "border-b border-dashed border-slate-200/70 dark:border-slate-800/70",
                            !sticky.className &&
                              isToday &&
                              "bg-indigo-50/60 dark:bg-indigo-950/25",
                            !sticky.className &&
                              !isToday &&
                              isWeekend &&
                              "bg-amber-50/35 dark:bg-amber-950/10",
                            sticky.className,
                            isLinked &&
                              sticky.className &&
                              "bg-indigo-50/90 dark:bg-indigo-950/80",
                          )}
                        >
                          {flexRender(
                            cell.column.columnDef.cell,
                            cell.getContext(),
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>

            {/* Sticky / Aligned Summary Footer */}
            <tfoot className="sticky bottom-0 z-20 text-xs tabular-nums">
              {/* Total Lunch */}
              <tr className="bg-slate-50 font-medium text-slate-600 dark:bg-slate-900 dark:text-slate-300">
                <td
                  colSpan={2}
                  className="sticky left-0 z-30 border-t-2 border-b border-r-2 border-slate-200 bg-slate-50 px-3 py-2 text-left font-semibold dark:border-slate-700 dark:bg-slate-900"
                >
                  Total Lunch
                </td>
                {ledger.dailyAggregates.map((agg) => (
                  <td
                    key={`tl-${agg.day}`}
                    className="border-t-2 border-b border-slate-200 px-2 py-2 text-center dark:border-slate-700"
                  >
                    {agg.lunchTotal}
                  </td>
                ))}
                <td className="sticky right-[450px] z-30 border-t-2 border-b border-l-2 border-slate-200 bg-slate-50 px-2 py-2 text-right font-bold dark:border-slate-700 dark:bg-slate-900">
                  {ledger.totalLunch}
                </td>
                <td
                  colSpan={5}
                  className="sticky right-0 z-30 border-t-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-right text-[11px] text-slate-400 dark:border-slate-700 dark:bg-slate-900"
                >
                  Lunch Meals
                </td>
              </tr>

              {/* Total Dinner */}
              <tr className="bg-slate-50 font-medium text-slate-600 dark:bg-slate-900 dark:text-slate-300">
                <td
                  colSpan={2}
                  className="sticky left-0 z-30 border-b border-r-2 border-slate-200 bg-slate-50 px-3 py-2 text-left font-semibold dark:border-slate-700 dark:bg-slate-900"
                >
                  Total Dinner
                </td>
                {ledger.dailyAggregates.map((agg) => (
                  <td
                    key={`td-${agg.day}`}
                    className="border-b border-slate-200 px-2 py-2 text-center dark:border-slate-700"
                  >
                    {agg.dinnerTotal}
                  </td>
                ))}
                <td className="sticky right-[450px] z-30 border-b border-l-2 border-slate-200 bg-slate-50 px-2 py-2 text-right font-bold dark:border-slate-700 dark:bg-slate-900">
                  {ledger.totalDinner}
                </td>
                <td
                  colSpan={5}
                  className="sticky right-0 z-30 border-b border-slate-200 bg-slate-50 px-3 py-2 text-right text-[11px] text-slate-400 dark:border-slate-700 dark:bg-slate-900"
                >
                  Dinner Meals
                </td>
              </tr>

              {/* Total Meal */}
              <tr className="bg-slate-100/95 font-semibold text-slate-900 dark:bg-slate-800/95 dark:text-slate-100">
                <td
                  colSpan={2}
                  className="sticky left-0 z-30 border-b border-r-2 border-slate-200 bg-slate-100 px-3 py-2 text-left dark:border-slate-700 dark:bg-slate-800"
                >
                  Total Meal (L + D)
                </td>
                {ledger.dailyAggregates.map((agg) => (
                  <td
                    key={`tm-${agg.day}`}
                    className="border-b border-slate-200 px-2 py-2 text-center dark:border-slate-700"
                  >
                    {agg.mealTotal}
                  </td>
                ))}
                <td className="sticky right-[450px] z-30 border-b border-l-2 border-slate-200 bg-slate-100 px-2 py-2 text-right font-bold text-indigo-700 dark:border-slate-700 dark:bg-slate-800 dark:text-indigo-300">
                  {ledger.totalMeals}
                </td>
                <td
                  colSpan={5}
                  className="sticky right-0 z-30 border-b border-slate-200 bg-slate-100 px-3 py-2 text-right text-[11px] text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                >
                  Rate: {formatCurrency(ledger.mealRate, currency)}/meal
                </td>
              </tr>

              {/* Total Daily Bazar */}
              <tr className="bg-amber-50/90 font-semibold text-slate-900 dark:bg-slate-900 dark:text-amber-300">
                <td
                  colSpan={2}
                  className="sticky left-0 z-30 border-r-2 border-slate-200 bg-amber-50 px-3 py-2 text-left text-amber-900 dark:border-slate-700 dark:bg-slate-900 dark:text-amber-300"
                >
                  Total Daily Bazar
                </td>
                {ledger.dailyAggregates.map((agg) => (
                  <td
                    key={`tb-${agg.day}`}
                    className="px-1.5 py-2 text-center"
                  >
                    {canEdit && onQuickBazarDay ? (
                      <button
                        type="button"
                        onClick={() => onQuickBazarDay(agg.day)}
                        title={`Log or view bazar for Day ${agg.day}`}
                        className="rounded px-1 py-0.5 text-[11px] font-semibold hover:bg-amber-200/60 dark:hover:bg-amber-900/40"
                      >
                        {agg.bazarMinor !== 0
                          ? formatCurrency(agg.bazarCost, currency, 0)
                          : "—"}
                      </button>
                    ) : agg.bazarMinor !== 0 ? (
                      <span
                        className={cn(
                          "text-[11px]",
                          agg.bazarMinor < 0 && "text-rose-600 dark:text-rose-400",
                        )}
                      >
                        {formatCurrency(agg.bazarCost, currency, 0)}
                      </span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                ))}
                <td className="sticky right-[450px] z-30 border-l-2 border-slate-200 bg-amber-50 px-2 py-2 text-right dark:border-slate-700 dark:bg-slate-900">
                  —
                </td>
                <td className="sticky right-[360px] z-30 border-l border-slate-200/70 bg-amber-50 px-2 py-2 text-right font-bold dark:border-slate-800 dark:bg-slate-900">
                  {formatCurrency(ledger.totalBazarCost, currency)}
                </td>
                <td className="sticky right-[282px] z-30 border-l border-slate-200/70 bg-amber-50 px-2 py-2 text-right dark:border-slate-800 dark:bg-slate-900">
                  {formatCurrency(ledger.totalUtilityCost, currency)}
                </td>
                <td className="sticky right-[192px] z-30 border-l border-slate-200/70 bg-amber-50 px-2 py-2 text-right font-bold dark:border-slate-800 dark:bg-slate-900">
                  {formatCurrency(ledger.totalMessCost, currency)}
                </td>
                <td className="sticky right-[102px] z-30 border-l border-slate-200/70 bg-amber-50 px-2 py-2 text-right font-bold dark:border-slate-800 dark:bg-slate-900">
                  {formatCurrency(ledger.totalDepositsCollected, currency)}
                </td>
                <td
                  className={cn(
                    "sticky right-0 z-30 border-l border-slate-200 bg-amber-50 px-2 py-2 text-right font-bold dark:border-slate-800 dark:bg-slate-900",
                    ledger.netBalanceAfterBillsMinor >= 0
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-rose-700 dark:text-rose-400",
                  )}
                >
                  {formatSignedCurrency(ledger.netBalanceAfterBills, currency)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </Card>
  );
}
