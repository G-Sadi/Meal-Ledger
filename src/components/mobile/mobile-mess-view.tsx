"use client";

import React, { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Minus,
  Pencil,
  Plus,
  ShoppingBag,
  Trash2,
  UserCheck,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  DialogModal,
  MemberAvatar,
} from "@/components/ui/primitives";
import {
  formatCurrency,
  formatSignedCurrency,
  getSignedBazarAmount,
} from "@/lib/meal-math";
import { cn } from "@/lib/utils";
import type {
  BazarEntry,
  ComputedMonthLedger,
  CurrencySymbol,
  MealType,
} from "@/types/mess";

export function MobileMessView({
  ledger,
  currency,
  bazarEntries,
  canEdit,
  linkedMemberId,
  onLinkSelfMember,
  onUpdateMealCell,
  onOpenAddBazar,
  onOpenDeductBazar,
  onOpenEditBazar,
  onDeleteBazar,
}: {
  ledger: ComputedMonthLedger;
  currency: CurrencySymbol;
  bazarEntries: BazarEntry[];
  canEdit: boolean;
  linkedMemberId: string | null;
  onLinkSelfMember: (memberId: string) => Promise<void>;
  onUpdateMealCell: (params: {
    memberId: string;
    memberName: string;
    day: number;
    mealType: MealType;
    newValue: number;
  }) => Promise<void>;
  onOpenAddBazar: (day?: number) => void;
  onOpenDeductBazar?: (day?: number) => void;
  onOpenEditBazar?: (entry: BazarEntry) => void;
  onDeleteBazar?: (entry: BazarEntry) => Promise<void>;
}) {
  const today = new Date();
  const isCurrentMonth =
    today.getFullYear() === ledger.year && today.getMonth() + 1 === ledger.month;
  const defaultDay = isCurrentMonth
    ? Math.min(today.getDate(), ledger.daysInMonth)
    : 1;

  const [selectedDay, setSelectedDay] = useState(defaultDay);
  const [expandedMemberId, setExpandedMemberId] = useState<string | null>(null);
  const [confirmDeleteBazar, setConfirmDeleteBazar] =
    useState<BazarEntry | null>(null);

  const clampedDay = Math.max(1, Math.min(selectedDay, ledger.daysInMonth));

  const myRow = useMemo(() => {
    if (linkedMemberId) {
      const found = ledger.memberRows.find(
        (r) => r.member.id === linkedMemberId,
      );
      if (found) return found;
    }
    return ledger.memberRows[0] ?? null;
  }, [ledger.memberRows, linkedMemberId]);

  const dayBazar = useMemo(
    () => bazarEntries.filter((b) => b.day === clampedDay),
    [bazarEntries, clampedDay],
  );

  return (
    <div className="space-y-4">
      {/* 1. My Personal Summary Card */}
      {myRow ? (
        <Card className="overflow-hidden border-indigo-200/80 bg-gradient-to-br from-white via-white to-indigo-50/40 p-4 dark:border-indigo-900/50 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950/30">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <MemberAvatar
                name={myRow.member.displayName}
                color={myRow.member.avatarColor}
                size="md"
              />
              <div>
                <div className="flex items-center gap-1.5">
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {myRow.member.displayName}
                  </h2>
                  <Badge tone="indigo">My Summary</Badge>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {linkedMemberId
                    ? "Linked personal balance"
                    : "Select your profile below to pin"}
                </p>
              </div>
            </div>

            <div className="text-right">
              <div
                className={cn(
                  "text-xl font-bold tabular-nums",
                  myRow.remainingMinor >= 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400",
                )}
              >
                {formatSignedCurrency(myRow.remaining, currency)}
              </div>
              <div className="text-[11px] text-slate-500">
                {myRow.remainingMinor >= 0 ? "Surplus Credit" : "Payable Due"}
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-4 gap-2 rounded-xl border border-slate-200/80 bg-white/80 p-2.5 text-center tabular-nums dark:border-slate-800 dark:bg-slate-950/60">
            <div>
              <div className="text-[10px] uppercase text-slate-400">Meals</div>
              <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {myRow.mealCount}
              </div>
              <div className="text-[10px] text-slate-500">
                {myRow.lunchCount}L / {myRow.dinnerCount}D
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-slate-400">
                Meal Cost
              </div>
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {formatCurrency(myRow.mealCost, currency, 0)}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-slate-400">Bills</div>
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {formatCurrency(myRow.utilityShare, currency, 0)}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-slate-400">
                Deposited
              </div>
              <div className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                {formatCurrency(myRow.totalDeposit, currency, 0)}
              </div>
            </div>
          </div>

          {!linkedMemberId && ledger.memberRows.length > 1 ? (
            <div className="mt-3 flex items-center gap-2">
              <UserCheck className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
              <select
                aria-label="Claim your member profile"
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) {
                    void onLinkSelfMember(e.target.value);
                  }
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200"
              >
                <option value="" disabled>
                  Link this account to your mess name...
                </option>
                {ledger.memberRows.map((row) => (
                  <option key={row.member.id} value={row.member.id}>
                    {row.member.displayName}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </Card>
      ) : null}

      {/* 2. Today's Meal Checklist */}
      <Card className="p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {clampedDay === defaultDay && isCurrentMonth
                ? "Today's Meal Checklist"
                : `Day ${clampedDay} Meal Checklist`}
            </h3>
            <p className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
              Day {clampedDay} of {ledger.daysInMonth} •{" "}
              {ledger.dailyAggregates[clampedDay - 1]?.mealTotal ?? 0} total meals
            </p>
          </div>
          <div className="flex items-center gap-1">
            <Button
              variant="secondary"
              size="icon"
              aria-label="Previous day"
              disabled={clampedDay <= 1}
              onClick={() => setSelectedDay((d) => Math.max(1, d - 1))}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="min-w-[52px] text-center text-xs font-bold tabular-nums text-slate-700 dark:text-slate-200">
              Day {clampedDay}
            </span>
            <Button
              variant="secondary"
              size="icon"
              aria-label="Next day"
              disabled={clampedDay >= ledger.daysInMonth}
              onClick={() =>
                setSelectedDay((d) => Math.min(ledger.daysInMonth, d + 1))
              }
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800/80">
          {ledger.memberRows.map((row) => {
            const slot = row.days[String(clampedDay)] ?? { l: 0, d: 0 };
            return (
              <div
                key={row.member.id}
                className="flex items-center justify-between gap-2 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <MemberAvatar
                    name={row.member.displayName}
                    color={row.member.avatarColor}
                  />
                  <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                    {row.member.displayName}
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  {(["l", "d"] as const).map((mealType) => {
                    const count = slot[mealType];
                    return (
                      <div
                        key={mealType}
                        className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50/70 px-1.5 py-1 dark:border-slate-800 dark:bg-slate-950/60"
                      >
                        <span className="text-[10px] font-bold uppercase text-slate-400">
                          {mealType}
                        </span>
                        {canEdit ? (
                          <>
                            <button
                              type="button"
                              aria-label={`Decrease ${row.member.displayName} ${mealType}`}
                              onClick={() =>
                                void onUpdateMealCell({
                                  memberId: row.member.id,
                                  memberName: row.member.displayName,
                                  day: clampedDay,
                                  mealType,
                                  newValue: Math.max(0, count - 1),
                                })
                              }
                              className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="min-w-[16px] text-center text-xs font-bold tabular-nums">
                              {count}
                            </span>
                            <button
                              type="button"
                              aria-label={`Increase ${row.member.displayName} ${mealType}`}
                              onClick={() =>
                                void onUpdateMealCell({
                                  memberId: row.member.id,
                                  memberName: row.member.displayName,
                                  day: clampedDay,
                                  mealType,
                                  newValue: Math.min(50, count + 1),
                                })
                              }
                              className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </>
                        ) : (
                          <span
                            className={cn(
                              "min-w-[20px] text-center text-xs font-bold tabular-nums",
                              count >= 2
                                ? "text-amber-600 dark:text-amber-400"
                                : count === 1
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : "text-slate-400",
                            )}
                          >
                            {count}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* 3. Daily Bazar Feed */}
      <Card className="p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-4 w-4 text-amber-500" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Day {clampedDay} Bazar Feed
            </h3>
          </div>
          {canEdit ? (
            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onOpenAddBazar(clampedDay)}
              >
                <Plus className="h-3 w-3" />
                Log Bazar
              </Button>
              {onOpenDeductBazar ? (
                <Button
                  size="sm"
                  variant="outlineDanger"
                  onClick={() => onOpenDeductBazar(clampedDay)}
                >
                  <Minus className="h-3 w-3" />
                  Deduct
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="mt-3 space-y-2">
          {dayBazar.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              No bazar logged on Day {clampedDay}.
            </p>
          ) : (
            dayBazar.map((entry) => {
              const isDeduction = entry.kind === "deduction";
              return (
                <div
                  key={entry.id}
                  className={cn(
                    "flex items-start justify-between gap-2 rounded-xl border p-3",
                    isDeduction
                      ? "border-rose-200/80 bg-rose-50/50 dark:border-rose-900/50 dark:bg-rose-950/25"
                      : "border-slate-200/80 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/60",
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isDeduction ? (
                        <Badge tone="rose" className="px-1.5 py-0 text-[10px]">
                          Deduction
                        </Badge>
                      ) : null}
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {entry.items}
                      </p>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Shopper: {entry.shopperName} • {entry.dateIso}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <span
                      className={cn(
                        "text-sm font-bold tabular-nums",
                        isDeduction
                          ? "text-rose-600 dark:text-rose-400"
                          : "text-amber-700 dark:text-amber-400",
                      )}
                    >
                      {formatCurrency(getSignedBazarAmount(entry), currency)}
                    </span>

                    {canEdit && (onOpenEditBazar || onDeleteBazar) ? (
                      <div className="flex items-center gap-0.5">
                        {onOpenEditBazar ? (
                          <button
                            type="button"
                            aria-label={`Edit Day ${entry.day} bazar`}
                            onClick={() => onOpenEditBazar(entry)}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-white hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                        {onDeleteBazar ? (
                          <button
                            type="button"
                            aria-label={`Delete Day ${entry.day} bazar`}
                            onClick={() => setConfirmDeleteBazar(entry)}
                            className="rounded-md p-1.5 text-rose-500 hover:bg-rose-100/70 hover:text-rose-700 dark:hover:bg-rose-950/50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </Card>

      {/* 4. All Members Balance Breakdown */}
      <Card className="p-4">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          All Member Balances
        </h3>
        <div className="mt-2.5 space-y-2">
          {ledger.memberRows.map((row) => {
            const expanded = expandedMemberId === row.member.id;
            const positive = row.remainingMinor >= 0;
            return (
              <div
                key={row.member.id}
                className="rounded-xl border border-slate-200/80 dark:border-slate-800"
              >
                <button
                  type="button"
                  onClick={() =>
                    setExpandedMemberId(expanded ? null : row.member.id)
                  }
                  className="flex w-full items-center justify-between gap-2 p-3 text-left"
                >
                  <div className="flex items-center gap-2.5">
                    <MemberAvatar
                      name={row.member.displayName}
                      color={row.member.avatarColor}
                    />
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {row.member.displayName}
                      </div>
                      <div className="text-xs tabular-nums text-slate-500">
                        {row.mealCount} meals • Deposited{" "}
                        {formatCurrency(row.totalDeposit, currency, 0)}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        "text-sm font-bold tabular-nums",
                        positive
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-rose-600 dark:text-rose-400",
                      )}
                    >
                      {formatSignedCurrency(row.remaining, currency)}
                    </span>
                    {expanded ? (
                      <ChevronUp className="h-4 w-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-slate-400" />
                    )}
                  </div>
                </button>
                {expanded ? (
                  <div className="grid grid-cols-3 gap-2 border-t border-slate-100 px-3 py-2.5 text-xs tabular-nums dark:border-slate-800">
                    <div>
                      <div className="text-slate-400">Meal Cost</div>
                      <div className="font-semibold">
                        {formatCurrency(row.mealCost, currency)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">Utility Bills</div>
                      <div className="font-semibold">
                        {formatCurrency(row.utilityShare, currency)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">Total Cost</div>
                      <div className="font-semibold">
                        {formatCurrency(row.totalCost, currency)}
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </Card>

      <DialogModal
        open={confirmDeleteBazar !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmDeleteBazar(null);
        }}
        title="Delete Bazar Entry?"
        description="This removes the entry and recalculates your live meal rate immediately."
        maxWidth="max-w-sm"
      >
        {confirmDeleteBazar ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-800 dark:bg-slate-950">
              <p className="font-semibold text-slate-900 dark:text-slate-100">
                Day {confirmDeleteBazar.day} •{" "}
                {formatCurrency(
                  getSignedBazarAmount(confirmDeleteBazar),
                  currency,
                )}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                {confirmDeleteBazar.items} ({confirmDeleteBazar.shopperName})
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => setConfirmDeleteBazar(null)}
              >
                Keep
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  const target = confirmDeleteBazar;
                  setConfirmDeleteBazar(null);
                  if (onDeleteBazar) void onDeleteBazar(target);
                }}
              >
                Delete
              </Button>
            </div>
          </div>
        ) : null}
      </DialogModal>
    </div>
  );
}
