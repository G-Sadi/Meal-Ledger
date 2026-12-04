"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowUpRight,
  Minus,
  Pencil,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  DialogModal,
  Input,
  Label,
  MemberAvatar,
} from "@/components/ui/primitives";
import {
  formatCurrency,
  fromMinorUnits,
  getSignedBazarAmount,
  getSignedBazarMinor,
  toMinorUnits,
} from "@/lib/meal-math";
import { bazarEntryInputSchema } from "@/lib/schemas";
import { cn } from "@/lib/utils";
import type {
  BazarEntry,
  BazarEntryKind,
  CurrencySymbol,
  RosterMember,
} from "@/types/mess";

export function BazarFormDialog({
  open,
  onOpenChange,
  daysInMonth,
  members,
  currency,
  initialEntry,
  defaultDay,
  defaultKind = "expense",
  totalBazarCost,
  onManageEntries,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  daysInMonth: number;
  members: RosterMember[];
  currency: CurrencySymbol;
  initialEntry: BazarEntry | null;
  defaultDay: number;
  defaultKind?: BazarEntryKind;
  totalBazarCost: number;
  onManageEntries?: () => void;
  onSubmit: (params: {
    entryId?: string;
    day: number;
    amount: number;
    kind: BazarEntryKind;
    items: string;
    shopperMemberId: string | null;
    shopperName: string;
  }) => Promise<void>;
}) {
  const effectiveDefaultKind: BazarEntryKind =
    initialEntry?.kind ?? defaultKind;
  return (
    <DialogModal
      open={open}
      onOpenChange={onOpenChange}
      title={
        initialEntry
          ? "Edit Bazar Entry"
          : effectiveDefaultKind === "deduction"
            ? "Deduct from Total Bazar"
            : "Log Daily Bazar"
      }
      description="Record expenses or subtract corrections/returns with full audit-log visibility."
    >
      {open ? (
        <BazarFormBody
          key={`${initialEntry?.id ?? "new"}-${defaultDay}-${effectiveDefaultKind}`}
          daysInMonth={daysInMonth}
          members={members}
          currency={currency}
          initialEntry={initialEntry}
          defaultDay={defaultDay}
          defaultKind={effectiveDefaultKind}
          totalBazarCost={totalBazarCost}
          onManageEntries={onManageEntries}
          onClose={() => onOpenChange(false)}
          onSubmit={onSubmit}
        />
      ) : null}
    </DialogModal>
  );
}

function BazarFormBody({
  daysInMonth,
  members,
  currency,
  initialEntry,
  defaultDay,
  defaultKind,
  totalBazarCost,
  onManageEntries,
  onClose,
  onSubmit,
}: {
  daysInMonth: number;
  members: RosterMember[];
  currency: CurrencySymbol;
  initialEntry: BazarEntry | null;
  defaultDay: number;
  defaultKind: BazarEntryKind;
  totalBazarCost: number;
  onManageEntries?: () => void;
  onClose: () => void;
  onSubmit: (params: {
    entryId?: string;
    day: number;
    amount: number;
    kind: BazarEntryKind;
    items: string;
    shopperMemberId: string | null;
    shopperName: string;
  }) => Promise<void>;
}) {
  const activeMembers = members.filter((m) => m.status === "active");

  const [kind, setKind] = useState<BazarEntryKind>(defaultKind);
  const [day, setDay] = useState(String(initialEntry?.day ?? defaultDay));
  const [amount, setAmount] = useState(
    initialEntry ? String(initialEntry.amount) : "",
  );
  const [items, setItems] = useState(initialEntry?.items ?? "");
  const [shopperId, setShopperId] = useState<string>(
    initialEntry?.shopperMemberId ?? activeMembers[0]?.id ?? "custom",
  );
  const [customShopper, setCustomShopper] = useState(
    initialEntry && !initialEntry.shopperMemberId
      ? initialEntry.shopperName
      : "",
  );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Exclude the edited entry itself when computing available balance to deduct
  const maxDeductibleMinor = Math.max(
    0,
    toMinorUnits(totalBazarCost) -
      (initialEntry ? getSignedBazarMinor(initialEntry) : 0),
  );
  const maxDeductible = fromMinorUnits(maxDeductibleMinor);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const selectedMember = activeMembers.find((m) => m.id === shopperId);
    const shopperName =
      selectedMember?.displayName ?? customShopper.trim() ?? "";

    const parsed = bazarEntryInputSchema.safeParse({
      day: Number(day),
      amount: Number(amount),
      kind,
      items,
      shopperMemberId: selectedMember ? selectedMember.id : null,
      shopperName,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid bazar entry");
      return;
    }

    if (parsed.data.day > daysInMonth) {
      setError(`Day must be between 1 and ${daysInMonth} for this month.`);
      return;
    }

    if (
      parsed.data.kind === "deduction" &&
      toMinorUnits(parsed.data.amount) > maxDeductibleMinor
    ) {
      setError(
        `Deduction exceeds current Total Bazar Cost (max ${formatCurrency(maxDeductible, currency)}).`,
      );
      return;
    }

    if (
      initialEntry &&
      parsed.data.kind === "expense" &&
      maxDeductibleMinor + toMinorUnits(parsed.data.amount) < 0
    ) {
      setError(
        "Expense amount cannot be lowered below existing bazar deductions.",
      );
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({
        entryId: initialEntry?.id,
        ...parsed.data,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save entry");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-950">
        <button
          type="button"
          onClick={() => {
            setError(null);
            setKind("expense");
          }}
          className={cn(
            "flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition cursor-pointer",
            kind === "expense"
              ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100"
              : "text-slate-500",
          )}
        >
          <Plus className="h-3.5 w-3.5 text-emerald-600" />
          Add Expense
        </button>
        <button
          type="button"
          onClick={() => {
            setError(null);
            setKind("deduction");
          }}
          className={cn(
            "flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition cursor-pointer",
            kind === "deduction"
              ? "bg-rose-600 text-white shadow-xs dark:bg-rose-500"
              : "text-slate-500",
          )}
        >
          <Minus className="h-3.5 w-3.5" />
          Deduct / Subtract
        </button>
      </div>

      {kind === "deduction" ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-2 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200">
          Enter a positive number to subtract from Total Bazar Cost (max
          deductible:{" "}
          <strong className="tabular-nums">
            {formatCurrency(maxDeductible, currency)}
          </strong>
          ).
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="bazar-day">Day of Month (1–{daysInMonth})</Label>
          <Input
            id="bazar-day"
            type="number"
            min={1}
            max={daysInMonth}
            value={day}
            onChange={(e) => setDay(e.target.value)}
            className="mt-1 tabular-nums"
            required
          />
        </div>
        <div>
          <Label htmlFor="bazar-amount">
            {kind === "deduction"
              ? `Amount to Deduct (${currency})`
              : `Amount (${currency})`}
          </Label>
          <Input
            id="bazar-amount"
            type="number"
            step="0.01"
            min="0.01"
            placeholder={kind === "deduction" ? "e.g. 500" : "e.g. 465"}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="mt-1 tabular-nums"
            autoFocus
            required
          />
        </div>
      </div>

      <div>
        <Label htmlFor="bazar-items">
          {kind === "deduction" ? "Deduction Reason / Note" : "Items / Notes"}
        </Label>
        <Input
          id="bazar-items"
          type="text"
          placeholder={
            kind === "deduction"
              ? "e.g. Mistake correction / Returned item"
              : "e.g. biriyani, dim, green chili"
          }
          value={items}
          onChange={(e) => setItems(e.target.value)}
          className="mt-1"
          required
        />
      </div>

      <div>
        <Label htmlFor="bazar-shopper">
          {kind === "deduction" ? "Adjusted By / Shopper" : "Shopper"}
        </Label>
        <select
          id="bazar-shopper"
          value={shopperId}
          onChange={(e) => setShopperId(e.target.value)}
          className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
        >
          {activeMembers.map((m) => (
            <option key={m.id} value={m.id}>
              {m.displayName}
            </option>
          ))}
          <option value="custom">Other / Custom person</option>
        </select>
      </div>

      {shopperId === "custom" ? (
        <div>
          <Label htmlFor="bazar-custom-shopper">Custom Name</Label>
          <Input
            id="bazar-custom-shopper"
            type="text"
            placeholder="Enter name"
            value={customShopper}
            onChange={(e) => setCustomShopper(e.target.value)}
            className="mt-1"
            required
          />
        </div>
      ) : null}

      {error ? (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
        {!initialEntry && onManageEntries ? (
          <button
            type="button"
            onClick={() => {
              onClose();
              onManageEntries();
            }}
            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400 cursor-pointer"
          >
            Manage / Edit Existing Entries
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        ) : (
          <span />
        )}

        <div className="flex items-center gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant={kind === "deduction" ? "danger" : "primary"}
            disabled={submitting}
          >
            {submitting
              ? "Saving..."
              : initialEntry
                ? "Save Changes"
                : kind === "deduction"
                  ? "Record Deduction"
                  : "Add Bazar"}
          </Button>
        </div>
      </div>
    </form>
  );
}

export function BazarLedgerTab({
  bazarEntries,
  members,
  currency,
  daysInMonth,
  totalBazarCost,
  canEdit,
  onOpenAdd,
  onOpenDeduct,
  onOpenEdit,
  onDelete,
}: {
  bazarEntries: BazarEntry[];
  members: RosterMember[];
  currency: CurrencySymbol;
  daysInMonth: number;
  totalBazarCost: number;
  canEdit: boolean;
  onOpenAdd: (day?: number) => void;
  onOpenDeduct: (day?: number) => void;
  onOpenEdit: (entry: BazarEntry) => void;
  onDelete: (entry: BazarEntry) => Promise<void>;
}) {
  const [search, setSearch] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<BazarEntry | null>(null);

  const memberColorMap = useMemo(
    () => new Map(members.map((m) => [m.id, m.avatarColor])),
    [members],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return bazarEntries;
    return bazarEntries.filter(
      (b) =>
        b.items.toLowerCase().includes(q) ||
        b.shopperName.toLowerCase().includes(q) ||
        `day ${b.day}`.includes(q),
    );
  }, [bazarEntries, search]);

  return (
    <div className="space-y-4">
      <Card className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Daily Bazar & Expense Ledger
            </h2>
            <p className="mt-0.5 text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {bazarEntries.length} logged trips across {daysInMonth} days •
              Total: {formatCurrency(totalBazarCost, currency)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search items or shopper..."
                aria-label="Search bazar entries"
                className="h-9 w-56 rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            {canEdit ? (
              <div className="flex items-center gap-1.5">
                <Button variant="primary" size="sm" onClick={() => onOpenAdd()}>
                  <Plus className="h-3.5 w-3.5" />
                  Log Bazar
                </Button>
                <Button
                  variant="outlineDanger"
                  size="sm"
                  onClick={() => onOpenDeduct()}
                >
                  <Minus className="h-3.5 w-3.5" />
                  Deduct
                </Button>
              </div>
            ) : null}
          </div>
        </div>

        <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800/80">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <ShoppingBag className="h-8 w-8 text-slate-300 dark:text-slate-700" />
              <p className="mt-2 text-sm font-medium text-slate-600 dark:text-slate-300">
                {search
                  ? "No bazar entries match your search."
                  : "No daily bazar expenses recorded for this month yet."}
              </p>
              {canEdit && !search ? (
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-3"
                  onClick={() => onOpenAdd()}
                >
                  Log First Bazar Entry
                </Button>
              ) : null}
            </div>
          ) : (
            filtered.map((entry) => {
              const isDeduction = entry.kind === "deduction";
              return (
                <div
                  key={entry.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <div className="flex shrink-0 flex-col gap-1">
                      <Badge
                        tone={isDeduction ? "rose" : "amber"}
                        className="mt-0.5 font-mono"
                      >
                        Day {String(entry.day).padStart(2, "0")}
                      </Badge>
                      {isDeduction ? (
                        <Badge tone="rose" className="justify-center text-[10px]">
                          Deduction
                        </Badge>
                      ) : null}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {entry.items}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1.5">
                          <MemberAvatar
                            name={entry.shopperName}
                            color={
                              entry.shopperMemberId
                                ? memberColorMap.get(entry.shopperMemberId)
                                : "amber"
                            }
                            size="sm"
                          />
                          {entry.shopperName}
                        </span>
                        <span>•</span>
                        <span className="tabular-nums">{entry.dateIso}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <span
                      className={cn(
                        "text-base font-bold tabular-nums",
                        isDeduction
                          ? "text-rose-600 dark:text-rose-400"
                          : "text-slate-900 dark:text-slate-100",
                      )}
                    >
                      {formatCurrency(getSignedBazarAmount(entry), currency)}
                    </span>

                    {canEdit ? (
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Edit Day ${entry.day} bazar`}
                          onClick={() => onOpenEdit(entry)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Delete Day ${entry.day} bazar`}
                          onClick={() => setConfirmDelete(entry)}
                          className="text-rose-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </Card>

      <DialogModal
        open={confirmDelete !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmDelete(null);
        }}
        title="Delete Bazar Entry?"
        description="This will remove the expense and immediately recalculate the live meal rate."
        maxWidth="max-w-md"
      >
        {confirmDelete ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-800 dark:bg-slate-950">
              <p className="font-semibold text-slate-900 dark:text-slate-100">
                Day {confirmDelete.day} •{" "}
                {formatCurrency(getSignedBazarAmount(confirmDelete), currency)}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                {confirmDelete.items} ({confirmDelete.shopperName})
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                autoFocus
                onClick={() => setConfirmDelete(null)}
              >
                Keep Entry
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  const target = confirmDelete;
                  setConfirmDelete(null);
                  void onDelete(target);
                }}
              >
                Delete Entry
              </Button>
            </div>
          </div>
        ) : null}
      </DialogModal>
    </div>
  );
}
