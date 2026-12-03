"use client";

import React, { useState } from "react";
import { Plus, Receipt, Trash2, WalletCards } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  DialogModal,
  Input,
  Label,
  MemberAvatar,
} from "@/components/ui/primitives";
import { formatCurrency, formatSignedCurrency } from "@/lib/meal-math";
import { depositEntryInputSchema, utilityConfigSchema } from "@/lib/schemas";
import { cn } from "@/lib/utils";
import type {
  ComputedMonthLedger,
  CurrencySymbol,
  DepositEntry,
  RosterMember,
  UtilityConfig,
} from "@/types/mess";

export function DepositsBillsTab({
  ledger,
  members,
  utilityConfig,
  currency,
  canEdit,
  onAddDeposit,
  onDeleteDeposit,
  onSaveUtilityConfig,
}: {
  ledger: ComputedMonthLedger;
  members: RosterMember[];
  utilityConfig: UtilityConfig;
  currency: CurrencySymbol;
  canEdit: boolean;
  onAddDeposit: (params: {
    memberId: string;
    installmentLabel: string;
    amount: number;
    day: number;
    note: string;
  }) => Promise<void>;
  onDeleteDeposit: (entry: DepositEntry) => Promise<void>;
  onSaveUtilityConfig: (config: UtilityConfig) => Promise<void>;
}) {
  const [depositOpen, setDepositOpen] = useState(false);
  const [depMemberId, setDepMemberId] = useState(
    ledger.memberRows[0]?.member.id ?? "",
  );
  const [depLabel, setDepLabel] = useState("1st Deposit");
  const [depAmount, setDepAmount] = useState("");
  const [depDay, setDepDay] = useState("1");
  const [depNote, setDepNote] = useState("");
  const [depError, setDepError] = useState<string | null>(null);
  const [depSaving, setDepSaving] = useState(false);

  const openDepositForMember = (memberId: string, existingCount: number) => {
    const nextIdx = existingCount + 1;
    const ordinal =
      nextIdx === 1
        ? "1st"
        : nextIdx === 2
          ? "2nd"
          : nextIdx === 3
            ? "3rd"
            : `${nextIdx}th`;
    setDepMemberId(memberId);
    setDepLabel(`${ordinal} Deposit`);
    setDepAmount("");
    setDepDay(String(Math.min(new Date().getDate(), ledger.daysInMonth)));
    setDepNote("");
    setDepError(null);
    setDepositOpen(true);
  };

  const handleDepositSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = depositEntryInputSchema.safeParse({
      memberId: depMemberId,
      installmentLabel: depLabel,
      amount: Number(depAmount),
      day: Number(depDay),
      note: depNote,
    });

    if (!parsed.success) {
      setDepError(parsed.error.issues[0]?.message ?? "Invalid deposit entry");
      return;
    }

    if (parsed.data.day > ledger.daysInMonth) {
      setDepError(`Day must be 1–${ledger.daysInMonth}.`);
      return;
    }

    setDepSaving(true);
    setDepError(null);
    try {
      await onAddDeposit(parsed.data);
      setDepositOpen(false);
    } catch (err) {
      setDepError(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setDepSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      {/* Left: Member Deposits & Installment Ledger */}
      <Card className="p-4 sm:p-5 xl:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <WalletCards className="h-4 w-4 text-emerald-500" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Member Deposits & Balances
              </h2>
            </div>
            <p className="mt-0.5 text-xs tabular-nums text-slate-500 dark:text-slate-400">
              Total Collected:{" "}
              {formatCurrency(ledger.totalDepositsCollected, currency)} • Net
              Balance:{" "}
              {formatSignedCurrency(ledger.netBalanceAfterBills, currency)}
            </p>
          </div>
          {canEdit && ledger.memberRows.length > 0 ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                const first = ledger.memberRows[0];
                if (first) {
                  openDepositForMember(first.member.id, first.deposits.length);
                }
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              Record Deposit
            </Button>
          ) : null}
        </div>

        <div className="mt-4 space-y-3">
          {ledger.memberRows.map((row) => {
            const positive = row.remainingMinor >= 0;
            return (
              <div
                key={row.member.id}
                className="rounded-xl border border-slate-200/80 p-3.5 dark:border-slate-800"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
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
                        Cost {formatCurrency(row.totalCost, currency)} (Meals{" "}
                        {formatCurrency(row.mealCost, currency, 0)} + Bills{" "}
                        {formatCurrency(row.utilityShare, currency, 0)})
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <div className="text-right tabular-nums">
                      <div className="text-xs text-slate-400">
                        Deposited {formatCurrency(row.totalDeposit, currency)}
                      </div>
                      <div
                        className={cn(
                          "text-sm font-bold",
                          positive
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-rose-600 dark:text-rose-400",
                        )}
                      >
                        {formatSignedCurrency(row.remaining, currency)}{" "}
                        <span className="text-[11px] font-medium">
                          {positive ? "credit" : "due"}
                        </span>
                      </div>
                    </div>

                    {canEdit ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          openDepositForMember(
                            row.member.id,
                            row.deposits.length,
                          )
                        }
                      >
                        + Add
                      </Button>
                    ) : null}
                  </div>
                </div>

                {row.deposits.length > 0 ? (
                  <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-slate-100 pt-2.5 dark:border-slate-800/80">
                    {row.deposits.map((dep) => (
                      <div
                        key={dep.id}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs tabular-nums dark:border-slate-800 dark:bg-slate-950"
                      >
                        <span className="font-medium text-slate-600 dark:text-slate-300">
                          {dep.installmentLabel}:
                        </span>
                        <span className="font-bold text-emerald-700 dark:text-emerald-400">
                          {formatCurrency(dep.amount, currency)}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          (D{dep.day}
                          {dep.note ? ` • ${dep.note}` : ""})
                        </span>
                        {canEdit ? (
                          <button
                            type="button"
                            aria-label={`Delete ${dep.installmentLabel} for ${row.member.displayName}`}
                            onClick={() => void onDeleteDeposit(dep)}
                            className="ml-0.5 rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-slate-400">
                    No installments recorded this month.
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      {/* Right: Shared Utility & Fixed Bills */}
      <Card className="p-4 sm:p-5 xl:col-span-5">
        <div className="flex items-center gap-2">
          <Receipt className="h-4 w-4 text-indigo-500" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Fixed & Utility Bills
          </h2>
        </div>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Gas, Khala (Cook), and shared utilities for the month.
        </p>

        {canEdit ? (
          <UtilityConfigForm
            key={`${ledger.monthKey}-${utilityConfig.gasBill}-${utilityConfig.khalaBill}-${utilityConfig.otherBill}-${utilityConfig.splitMode}-${utilityConfig.activeMemberIds.join(",")}`}
            ledger={ledger}
            members={members}
            utilityConfig={utilityConfig}
            currency={currency}
            onSaveUtilityConfig={onSaveUtilityConfig}
          />
        ) : (
          <div className="mt-4 space-y-3">
            <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
              <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                <div className="text-[11px] text-slate-400">Gas</div>
                <div className="mt-1 text-sm font-bold">
                  {formatCurrency(utilityConfig.gasBill, currency)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                <div className="text-[11px] text-slate-400">Khala</div>
                <div className="mt-1 text-sm font-bold">
                  {formatCurrency(utilityConfig.khalaBill, currency)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                <div className="text-[11px] text-slate-400">
                  {utilityConfig.otherBillLabel || "Other"}
                </div>
                <div className="mt-1 text-sm font-bold">
                  {formatCurrency(utilityConfig.otherBill, currency)}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200/80 p-3 dark:border-slate-800">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Per-Member Share ({utilityConfig.splitMode})
                </span>
                <Badge tone="neutral">
                  Total {formatCurrency(ledger.totalUtilityCost, currency)}
                </Badge>
              </div>
              <div className="space-y-1.5 text-xs tabular-nums">
                {ledger.memberRows.map((row) => (
                  <div
                    key={row.member.id}
                    className="flex items-center justify-between"
                  >
                    <span className="text-slate-600 dark:text-slate-300">
                      {row.member.displayName}
                    </span>
                    <span className="font-semibold">
                      {formatCurrency(row.utilityShare, currency)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Card>

      {/* Record Deposit Modal */}
      <DialogModal
        open={depositOpen}
        onOpenChange={setDepositOpen}
        title="Record Member Deposit"
        description="Log a deposit installment (1st, 2nd, 3rd, or extra top-up)."
      >
        <form onSubmit={(e) => void handleDepositSubmit(e)} className="space-y-4">
          <div>
            <Label htmlFor="dep-member">Member</Label>
            <select
              id="dep-member"
              value={depMemberId}
              onChange={(e) => setDepMemberId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
            >
              {ledger.memberRows.map((row) => (
                <option key={row.member.id} value={row.member.id}>
                  {row.member.displayName}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="dep-label">Installment</Label>
              <Input
                id="dep-label"
                type="text"
                value={depLabel}
                onChange={(e) => setDepLabel(e.target.value)}
                className="mt-1"
                required
              />
            </div>
            <div>
              <Label htmlFor="dep-amount">Amount ({currency})</Label>
              <Input
                id="dep-amount"
                type="number"
                step="0.01"
                min="0.01"
                placeholder="1000"
                value={depAmount}
                onChange={(e) => setDepAmount(e.target.value)}
                className="mt-1 tabular-nums"
                autoFocus
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="dep-day">Day (1–{ledger.daysInMonth})</Label>
              <Input
                id="dep-day"
                type="number"
                min={1}
                max={ledger.daysInMonth}
                value={depDay}
                onChange={(e) => setDepDay(e.target.value)}
                className="mt-1 tabular-nums"
                required
              />
            </div>
            <div>
              <Label htmlFor="dep-note">Note (Optional)</Label>
              <Input
                id="dep-note"
                type="text"
                placeholder="bKash / Cash / Nagad"
                value={depNote}
                onChange={(e) => setDepNote(e.target.value)}
                className="mt-1"
              />
            </div>
          </div>

          {depError ? (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {depError}
            </p>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDepositOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="emerald" disabled={depSaving}>
              {depSaving ? "Saving..." : "Record Deposit"}
            </Button>
          </div>
        </form>
      </DialogModal>
    </div>
  );
}

function UtilityConfigForm({
  ledger,
  members,
  utilityConfig,
  currency,
  onSaveUtilityConfig,
}: {
  ledger: ComputedMonthLedger;
  members: RosterMember[];
  utilityConfig: UtilityConfig;
  currency: CurrencySymbol;
  onSaveUtilityConfig: (config: UtilityConfig) => Promise<void>;
}) {
  const [gasBill, setGasBill] = useState(String(utilityConfig.gasBill));
  const [khalaBill, setKhalaBill] = useState(String(utilityConfig.khalaBill));
  const [otherBill, setOtherBill] = useState(String(utilityConfig.otherBill));
  const [otherBillLabel, setOtherBillLabel] = useState(
    utilityConfig.otherBillLabel || "Other Bills",
  );
  const [splitMode, setSplitMode] = useState<"equal" | "custom">(
    utilityConfig.splitMode,
  );
  const [activeMemberIds, setActiveMemberIds] = useState<string[]>(
    utilityConfig.activeMemberIds.length > 0
      ? utilityConfig.activeMemberIds
      : members.filter((m) => m.status === "active").map((m) => m.id),
  );
  const [customShares, setCustomShares] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      ledger.memberRows.map((r) => [
        r.member.id,
        String(utilityConfig.customShares[r.member.id] ?? r.utilityShare),
      ]),
    ),
  );
  const [utilError, setUtilError] = useState<string | null>(null);
  const [utilSaving, setUtilSaving] = useState(false);

  const handleUtilitySave = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericCustom: Record<string, number> = {};
    for (const row of ledger.memberRows) {
      numericCustom[row.member.id] = Number(customShares[row.member.id] ?? 0);
    }

    const parsed = utilityConfigSchema.safeParse({
      gasBill: Number(gasBill || 0),
      khalaBill: Number(khalaBill || 0),
      otherBill: Number(otherBill || 0),
      otherBillLabel: otherBillLabel || "Other Bills",
      splitMode,
      activeMemberIds,
      customShares: numericCustom,
    });

    if (!parsed.success) {
      setUtilError(parsed.error.issues[0]?.message ?? "Invalid utility values");
      return;
    }

    setUtilSaving(true);
    setUtilError(null);
    try {
      await onSaveUtilityConfig(parsed.data);
    } catch (err) {
      setUtilError(
        err instanceof Error ? err.message : "Failed to update bills",
      );
    } finally {
      setUtilSaving(false);
    }
  };

  const toggleActiveBillMember = (memberId: string) => {
    setActiveMemberIds((prev) =>
      prev.includes(memberId)
        ? prev.filter((id) => id !== memberId)
        : [...prev, memberId],
    );
  };

  return (
    <form
      onSubmit={(e) => void handleUtilitySave(e)}
      className="mt-4 space-y-4"
    >
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="gas-bill">Gas Bill ({currency})</Label>
          <Input
            id="gas-bill"
            type="number"
            step="0.01"
            min="0"
            value={gasBill}
            onChange={(e) => setGasBill(e.target.value)}
            className="mt-1 tabular-nums"
          />
        </div>
        <div>
          <Label htmlFor="khala-bill">Khala / Cook ({currency})</Label>
          <Input
            id="khala-bill"
            type="number"
            step="0.01"
            min="0"
            value={khalaBill}
            onChange={(e) => setKhalaBill(e.target.value)}
            className="mt-1 tabular-nums"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="other-label">Other Label</Label>
          <Input
            id="other-label"
            type="text"
            value={otherBillLabel}
            onChange={(e) => setOtherBillLabel(e.target.value)}
            className="mt-1"
          />
        </div>
        <div>
          <Label htmlFor="other-bill">Other Amount ({currency})</Label>
          <Input
            id="other-bill"
            type="number"
            step="0.01"
            min="0"
            value={otherBill}
            onChange={(e) => setOtherBill(e.target.value)}
            className="mt-1 tabular-nums"
          />
        </div>
      </div>

      <div>
        <Label>Split Strategy</Label>
        <div className="mt-1.5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setSplitMode("equal")}
            className={cn(
              "rounded-lg border px-3 py-2 text-xs font-semibold transition",
              splitMode === "equal"
                ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
                : "border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-400",
            )}
          >
            Equal Split (Active)
          </button>
          <button
            type="button"
            onClick={() => setSplitMode("custom")}
            className={cn(
              "rounded-lg border px-3 py-2 text-xs font-semibold transition",
              splitMode === "custom"
                ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
                : "border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-400",
            )}
          >
            Custom Per-Member
          </button>
        </div>
      </div>

      {splitMode === "equal" ? (
        <div>
          <Label>Include Members in Equal Split</Label>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {ledger.memberRows.map((row) => {
              const included = activeMemberIds.includes(row.member.id);
              return (
                <button
                  key={row.member.id}
                  type="button"
                  onClick={() => toggleActiveBillMember(row.member.id)}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-xs font-medium transition",
                    included
                      ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300"
                      : "border-slate-200 bg-slate-50 text-slate-400 dark:border-slate-800 dark:bg-slate-950",
                  )}
                >
                  {row.member.displayName}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <Label>Custom Utility Share per Member</Label>
          {ledger.memberRows.map((row) => (
            <div
              key={row.member.id}
              className="flex items-center justify-between gap-2"
            >
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {row.member.displayName}
              </span>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={customShares[row.member.id] ?? "0"}
                onChange={(e) =>
                  setCustomShares((prev) => ({
                    ...prev,
                    [row.member.id]: e.target.value,
                  }))
                }
                className="h-8 w-28 text-right tabular-nums"
              />
            </div>
          ))}
        </div>
      )}

      {utilError ? (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {utilError}
        </p>
      ) : null}

      <Button
        type="submit"
        variant="primary"
        className="w-full"
        disabled={utilSaving}
      >
        {utilSaving ? "Saving Bills..." : "Save Utility Configuration"}
      </Button>
    </form>
  );
}
