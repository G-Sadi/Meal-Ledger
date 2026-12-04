"use client";

import React, { useState } from "react";
import { Minus, Pencil, Plus, Receipt, Trash2, WalletCards } from "lucide-react";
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
  formatSignedCurrency,
  fromMinorUnits,
  getSignedDepositAmount,
  getSignedDepositMinor,
  toMinorUnits,
} from "@/lib/meal-math";
import { depositEntryInputSchema, utilityConfigSchema } from "@/lib/schemas";
import { cn } from "@/lib/utils";
import type {
  ComputedMonthLedger,
  CurrencySymbol,
  DepositEntry,
  DepositEntryKind,
  RosterMember,
  UtilityConfig,
} from "@/types/mess";

export function DepositFormDialog({
  open,
  onOpenChange,
  ledger,
  currency,
  initialEntry,
  defaultMemberId,
  defaultKind = "deposit",
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ledger: ComputedMonthLedger;
  currency: CurrencySymbol;
  initialEntry: DepositEntry | null;
  defaultMemberId?: string;
  defaultKind?: DepositEntryKind;
  onSubmit: (params: {
    depositId?: string;
    memberId: string;
    installmentLabel: string;
    amount: number;
    kind: DepositEntryKind;
    day: number;
    note: string;
  }) => Promise<void>;
}) {
  const effectiveKind: DepositEntryKind = initialEntry?.kind ?? defaultKind;
  return (
    <DialogModal
      open={open}
      onOpenChange={onOpenChange}
      title={
        initialEntry
          ? "Edit Deposit / Refund Entry"
          : effectiveKind === "refund"
            ? "Refund / Deduct Member Deposit"
            : "Record Member Deposit"
      }
      description="Collect deposits or refund/deduct member installments with automatic balance guardrails."
    >
      {open ? (
        <DepositFormBody
          key={`${initialEntry?.id ?? "new"}-${defaultMemberId ?? ""}-${effectiveKind}`}
          ledger={ledger}
          currency={currency}
          initialEntry={initialEntry}
          defaultMemberId={defaultMemberId}
          defaultKind={effectiveKind}
          onClose={() => onOpenChange(false)}
          onSubmit={onSubmit}
        />
      ) : null}
    </DialogModal>
  );
}

function DepositFormBody({
  ledger,
  currency,
  initialEntry,
  defaultMemberId,
  defaultKind,
  onClose,
  onSubmit,
}: {
  ledger: ComputedMonthLedger;
  currency: CurrencySymbol;
  initialEntry: DepositEntry | null;
  defaultMemberId?: string;
  defaultKind: DepositEntryKind;
  onClose: () => void;
  onSubmit: (params: {
    depositId?: string;
    memberId: string;
    installmentLabel: string;
    amount: number;
    kind: DepositEntryKind;
    day: number;
    note: string;
  }) => Promise<void>;
}) {
  const firstMember = ledger.memberRows[0];
  const resolvedDefaultMemberId =
    initialEntry?.memberId ?? defaultMemberId ?? firstMember?.member.id ?? "";

  const computeDefaultLabel = (targetMemberId: string, targetKind: DepositEntryKind) => {
    if (targetKind === "refund") return "Refund / Adjustment";
    const row = ledger.memberRows.find((r) => r.member.id === targetMemberId);
    const nextIdx = (row?.deposits.filter((d) => d.kind !== "refund").length ?? 0) + 1;
    const ordinal =
      nextIdx === 1
        ? "1st"
        : nextIdx === 2
          ? "2nd"
          : nextIdx === 3
            ? "3rd"
            : `${nextIdx}th`;
    return `${ordinal} Deposit`;
  };

  const [kind, setKind] = useState<DepositEntryKind>(defaultKind);
  const [depMemberId, setDepMemberId] = useState(resolvedDefaultMemberId);
  const [depLabel, setDepLabel] = useState(
    initialEntry?.installmentLabel ??
      computeDefaultLabel(resolvedDefaultMemberId, defaultKind),
  );
  const [depAmount, setDepAmount] = useState(
    initialEntry ? String(initialEntry.amount) : "",
  );
  const [depDay, setDepDay] = useState(
    String(
      initialEntry?.day ?? Math.min(new Date().getDate(), ledger.daysInMonth),
    ),
  );
  const [depNote, setDepNote] = useState(initialEntry?.note ?? "");
  const [depError, setDepError] = useState<string | null>(null);
  const [depSaving, setDepSaving] = useState(false);

  const selectedRow = ledger.memberRows.find(
    (r) => r.member.id === depMemberId,
  );
  const otherMemberDepositMinor = selectedRow
    ? selectedRow.totalDepositMinor -
      (initialEntry && initialEntry.memberId === depMemberId
        ? getSignedDepositMinor(initialEntry)
        : 0)
    : 0;
  const maxRefundableMinor = Math.max(0, otherMemberDepositMinor);
  const maxRefundable = fromMinorUnits(maxRefundableMinor);

  const handleModeSwitch = (nextKind: DepositEntryKind) => {
    setDepError(null);
    setKind(nextKind);
    if (!initialEntry) {
      setDepLabel(computeDefaultLabel(depMemberId, nextKind));
    }
  };

  const handleMemberChange = (nextMemberId: string) => {
    setDepMemberId(nextMemberId);
    setDepError(null);
    if (!initialEntry) {
      setDepLabel(computeDefaultLabel(nextMemberId, kind));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = depositEntryInputSchema.safeParse({
      memberId: depMemberId,
      installmentLabel: depLabel,
      amount: Number(depAmount),
      kind,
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

    const inputMinor = toMinorUnits(parsed.data.amount);
    if (parsed.data.kind === "refund" && inputMinor > maxRefundableMinor) {
      setDepError(
        `Refund exceeds ${selectedRow?.member.displayName ?? "member"}'s available deposit (max ${formatCurrency(maxRefundable, currency)}).`,
      );
      return;
    }

    if (
      parsed.data.kind === "deposit" &&
      otherMemberDepositMinor + inputMinor < 0
    ) {
      setDepError(
        "Cannot lower this deposit below existing refunds issued to this member.",
      );
      return;
    }

    setDepSaving(true);
    setDepError(null);
    try {
      await onSubmit({
        depositId: initialEntry?.id,
        ...parsed.data,
      });
      onClose();
    } catch (err) {
      setDepError(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setDepSaving(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-950">
        <button
          type="button"
          onClick={() => handleModeSwitch("deposit")}
          className={cn(
            "flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition cursor-pointer",
            kind === "deposit"
              ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100"
              : "text-slate-500",
          )}
        >
          <Plus className="h-3.5 w-3.5 text-emerald-600" />
          Collect Deposit
        </button>
        <button
          type="button"
          onClick={() => handleModeSwitch("refund")}
          className={cn(
            "flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition cursor-pointer",
            kind === "refund"
              ? "bg-rose-600 text-white shadow-xs dark:bg-rose-500"
              : "text-slate-500",
          )}
        >
          <Minus className="h-3.5 w-3.5" />
          Refund / Deduct
        </button>
      </div>

      {kind === "refund" ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-2 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200">
          Subtract or refund from{" "}
          <strong>{selectedRow?.member.displayName ?? "member"}</strong>&apos;s
          collected deposits (max refundable:{" "}
          <strong className="tabular-nums">
            {formatCurrency(maxRefundable, currency)}
          </strong>
          ).
        </div>
      ) : null}

      <div>
        <Label htmlFor="dep-member">Member</Label>
        <select
          id="dep-member"
          value={depMemberId}
          onChange={(e) => handleMemberChange(e.target.value)}
          className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
        >
          {ledger.memberRows.map((row) => (
            <option key={row.member.id} value={row.member.id}>
              {row.member.displayName} (Collected:{" "}
              {formatCurrency(row.totalDeposit, currency, 0)})
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="dep-label">
            {kind === "refund" ? "Reason / Label" : "Installment"}
          </Label>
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
          <Label htmlFor="dep-amount">
            {kind === "refund"
              ? `Refund Amount (${currency})`
              : `Amount (${currency})`}
          </Label>
          <Input
            id="dep-amount"
            type="number"
            step="0.01"
            min="0.01"
            placeholder={kind === "refund" ? "200" : "1000"}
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
          <Label htmlFor="dep-note">
            {kind === "refund" ? "Refund Note" : "Note (Optional)"}
          </Label>
          <Input
            id="dep-note"
            type="text"
            placeholder={
              kind === "refund" ? "Mistake correction / Returned cash" : "bKash / Cash / Nagad"
            }
            value={depNote}
            onChange={(e) => setDepNote(e.target.value)}
            className="mt-1"
          />
        </div>
      </div>

      {depError ? (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
          {depError}
        </p>
      ) : null}

      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="submit"
          variant={kind === "refund" ? "danger" : "emerald"}
          disabled={depSaving}
        >
          {depSaving
            ? "Saving..."
            : initialEntry
              ? "Save Changes"
              : kind === "refund"
                ? "Record Refund"
                : "Record Deposit"}
        </Button>
      </div>
    </form>
  );
}

export function DepositsBillsTab({
  ledger,
  members,
  utilityConfig,
  currency,
  canEdit,
  onOpenAddDeposit,
  onOpenDeductDeposit,
  onOpenEditDeposit,
  onDeleteDeposit,
  onSaveUtilityConfig,
}: {
  ledger: ComputedMonthLedger;
  members: RosterMember[];
  utilityConfig: UtilityConfig;
  currency: CurrencySymbol;
  canEdit: boolean;
  onOpenAddDeposit: (memberId?: string) => void;
  onOpenDeductDeposit: (memberId?: string) => void;
  onOpenEditDeposit: (entry: DepositEntry) => void;
  onDeleteDeposit: (entry: DepositEntry) => Promise<void>;
  onSaveUtilityConfig: (config: UtilityConfig) => Promise<void>;
}) {
  const [confirmDeleteDep, setConfirmDeleteDep] =
    useState<DepositEntry | null>(null);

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
            <div className="flex items-center gap-1.5">
              <Button
                variant="primary"
                size="sm"
                onClick={() => onOpenAddDeposit(ledger.memberRows[0]?.member.id)}
              >
                <Plus className="h-3.5 w-3.5" />
                Record Deposit
              </Button>
              <Button
                variant="outlineDanger"
                size="sm"
                onClick={() =>
                  onOpenDeductDeposit(ledger.memberRows[0]?.member.id)
                }
              >
                <Minus className="h-3.5 w-3.5" />
                Refund / Deduct
              </Button>
            </div>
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
                      <div className="flex items-center gap-1">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => onOpenAddDeposit(row.member.id)}
                        >
                          + Add
                        </Button>
                        {row.totalDepositMinor > 0 ? (
                          <Button
                            variant="outlineDanger"
                            size="sm"
                            onClick={() => onOpenDeductDeposit(row.member.id)}
                          >
                            − Deduct
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </div>

                {row.deposits.length > 0 ? (
                  <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-slate-100 pt-2.5 dark:border-slate-800/80">
                    {row.deposits.map((dep) => {
                      const isRefund = dep.kind === "refund";
                      return (
                        <div
                          key={dep.id}
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs tabular-nums",
                            isRefund
                              ? "border-rose-200 bg-rose-50/70 dark:border-rose-900/60 dark:bg-rose-950/30"
                              : "border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950",
                          )}
                        >
                          {isRefund ? (
                            <Badge
                              tone="rose"
                              className="px-1.5 py-0 text-[10px]"
                            >
                              Refund
                            </Badge>
                          ) : null}
                          <span className="font-medium text-slate-600 dark:text-slate-300">
                            {dep.installmentLabel}:
                          </span>
                          <span
                            className={cn(
                              "font-bold",
                              isRefund
                                ? "text-rose-600 dark:text-rose-400"
                                : "text-emerald-700 dark:text-emerald-400",
                            )}
                          >
                            {formatCurrency(
                              getSignedDepositAmount(dep),
                              currency,
                            )}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            (D{dep.day}
                            {dep.note ? ` • ${dep.note}` : ""})
                          </span>
                          {canEdit ? (
                            <div className="ml-0.5 flex items-center gap-0.5">
                              <button
                                type="button"
                                aria-label={`Edit ${dep.installmentLabel} for ${row.member.displayName}`}
                                onClick={() => onOpenEditDeposit(dep)}
                                className="rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete ${dep.installmentLabel} for ${row.member.displayName}`}
                                onClick={() => setConfirmDeleteDep(dep)}
                                className="rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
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

      {/* Delete Deposit Confirmation Modal */}
      <DialogModal
        open={confirmDeleteDep !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmDeleteDep(null);
        }}
        title={
          confirmDeleteDep?.kind === "refund"
            ? "Delete Refund Entry?"
            : "Delete Deposit Entry?"
        }
        description="This removes the installment and immediately updates member balance & Mess Cash."
        maxWidth="max-w-md"
      >
        {confirmDeleteDep ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-800 dark:bg-slate-950">
              <p className="font-semibold text-slate-900 dark:text-slate-100">
                {confirmDeleteDep.installmentLabel} •{" "}
                {formatCurrency(
                  getSignedDepositAmount(confirmDeleteDep),
                  currency,
                )}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                Day {confirmDeleteDep.day}
                {confirmDeleteDep.note ? ` • ${confirmDeleteDep.note}` : ""}
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                autoFocus
                onClick={() => setConfirmDeleteDep(null)}
              >
                Keep Entry
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  const target = confirmDeleteDep;
                  setConfirmDeleteDep(null);
                  void onDeleteDeposit(target);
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
