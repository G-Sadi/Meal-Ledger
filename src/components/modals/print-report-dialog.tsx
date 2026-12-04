"use client";

import React from "react";
import { Printer } from "lucide-react";
import { Button, DialogModal } from "@/components/ui/primitives";
import {
  formatCurrency,
  formatSignedCurrency,
  getSignedBazarAmount,
} from "@/lib/meal-math";
import type {
  BazarEntry,
  ComputedMonthLedger,
  CurrencySymbol,
  UtilityConfig,
} from "@/types/mess";

export function PrintReportDialog({
  open,
  onOpenChange,
  messName,
  monthLabel,
  monthManagerName,
  currency,
  ledger,
  bazarEntries,
  utilityConfig,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  messName: string;
  monthLabel: string;
  monthManagerName?: string;
  currency: CurrencySymbol;
  ledger: ComputedMonthLedger;
  bazarEntries: BazarEntry[];
  utilityConfig: UtilityConfig;
}) {
  const handlePrint = () => {
    window.print();
  };

  return (
    <DialogModal
      open={open}
      onOpenChange={onOpenChange}
      title="Monthly Mess Statement (PDF / Print)"
      description="Clean financial report ready for PDF export or printing."
      maxWidth="max-w-4xl"
    >
      <div className="space-y-5">
        <div className="no-print flex justify-end gap-2">
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button variant="primary" onClick={handlePrint}>
            <Printer className="h-4 w-4" />
            Print / Save as PDF
          </Button>
        </div>

        {/* Printable Statement Sheet */}
        <div
          id="printable-statement"
          className="rounded-xl border border-slate-200 bg-white p-6 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        >
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
            <div>
              <h2 className="text-xl font-bold">{messName}</h2>
              <p className="text-sm text-slate-500">
                Monthly Meal & Expense Statement — {monthLabel}
              </p>
              {monthManagerName ? (
                <p className="mt-0.5 text-xs font-medium text-slate-600 dark:text-slate-400">
                  Managed by: {monthManagerName}
                </p>
              ) : null}
            </div>
            <div className="text-right text-xs tabular-nums text-slate-500">
              <div>Generated {new Date().toLocaleDateString()}</div>
              <div className="mt-0.5 font-semibold text-slate-800 dark:text-slate-200">
                Live Meal Rate: {formatCurrency(ledger.mealRate, currency)} / meal
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 text-xs tabular-nums sm:grid-cols-4">
            <div className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
              <div className="text-slate-500">Total Bazar</div>
              <div className="mt-0.5 text-base font-bold">
                {formatCurrency(ledger.totalBazarCost, currency)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
              <div className="text-slate-500">Total Meals (L / D)</div>
              <div className="mt-0.5 text-base font-bold">
                {ledger.totalMeals} ({ledger.totalLunch}L + {ledger.totalDinner}D)
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
              <div className="text-slate-500">Utility Bills</div>
              <div className="mt-0.5 text-base font-bold">
                {formatCurrency(ledger.totalUtilityCost, currency)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
              <div className="text-slate-500">Total Deposited</div>
              <div className="mt-0.5 text-base font-bold">
                {formatCurrency(ledger.totalDepositsCollected, currency)}
              </div>
            </div>
          </div>

          <div className="mt-5 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b-2 border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300">
                  <th className="py-2 pr-3">Member</th>
                  <th className="px-2 py-2 text-right">L / D</th>
                  <th className="px-2 py-2 text-right">Meals</th>
                  <th className="px-2 py-2 text-right">Meal Cost</th>
                  <th className="px-2 py-2 text-right">Bills</th>
                  <th className="px-2 py-2 text-right">Total Cost</th>
                  <th className="px-2 py-2 text-right">Deposits</th>
                  <th className="py-2 pl-2 text-right">Remaining</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {ledger.memberRows.map((row) => (
                  <tr key={row.member.id}>
                    <td className="py-2 pr-3 font-semibold">
                      {row.member.displayName}
                    </td>
                    <td className="px-2 py-2 text-right text-slate-500">
                      {row.lunchCount} / {row.dinnerCount}
                    </td>
                    <td className="px-2 py-2 text-right font-semibold">
                      {row.mealCount}
                    </td>
                    <td className="px-2 py-2 text-right">
                      {formatCurrency(row.mealCost, currency)}
                    </td>
                    <td className="px-2 py-2 text-right">
                      {formatCurrency(row.utilityShare, currency)}
                    </td>
                    <td className="px-2 py-2 text-right font-semibold">
                      {formatCurrency(row.totalCost, currency)}
                    </td>
                    <td className="px-2 py-2 text-right">
                      {formatCurrency(row.totalDeposit, currency)}
                    </td>
                    <td
                      className={`py-2 pl-2 text-right font-bold ${
                        row.remainingMinor >= 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {formatSignedCurrency(row.remaining, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-300 font-bold dark:border-slate-700">
                  <td className="py-2 pr-3">Totals</td>
                  <td className="px-2 py-2 text-right">
                    {ledger.totalLunch} / {ledger.totalDinner}
                  </td>
                  <td className="px-2 py-2 text-right">{ledger.totalMeals}</td>
                  <td className="px-2 py-2 text-right">
                    {formatCurrency(ledger.totalBazarCost, currency)}
                  </td>
                  <td className="px-2 py-2 text-right">
                    {formatCurrency(ledger.totalUtilityCost, currency)}
                  </td>
                  <td className="px-2 py-2 text-right">
                    {formatCurrency(ledger.totalMessCost, currency)}
                  </td>
                  <td className="px-2 py-2 text-right">
                    {formatCurrency(ledger.totalDepositsCollected, currency)}
                  </td>
                  <td className="py-2 pl-2 text-right">
                    {formatSignedCurrency(ledger.netBalanceAfterBills, currency)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="mt-4 text-xs text-slate-500">
            Utility Breakdown: Gas {formatCurrency(utilityConfig.gasBill, currency)} •
            Khala {formatCurrency(utilityConfig.khalaBill, currency)} •{" "}
            {utilityConfig.otherBillLabel || "Other"}{" "}
            {formatCurrency(utilityConfig.otherBill, currency)} ({utilityConfig.splitMode} split)
          </div>

          {bazarEntries.length > 0 ? (
            <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                Daily Bazar Log ({bazarEntries.length} entries)
              </h3>
              <div className="grid grid-cols-1 gap-1 text-xs tabular-nums sm:grid-cols-2">
                {[...bazarEntries]
                  .sort((a, b) => a.day - b.day)
                  .map((b) => {
                    const isDeduction = b.kind === "deduction";
                    return (
                      <div
                        key={b.id}
                        className="flex items-center justify-between border-b border-slate-100 py-1 dark:border-slate-900"
                      >
                        <span className="truncate pr-2">
                          <strong>D{b.day}</strong> ({b.shopperName}):{" "}
                          {isDeduction ? "[Deduction] " : ""}
                          {b.items}
                        </span>
                        <span
                          className={`shrink-0 font-semibold ${
                            isDeduction
                              ? "text-rose-600 dark:text-rose-400"
                              : ""
                          }`}
                        >
                          {formatCurrency(getSignedBazarAmount(b), currency)}
                        </span>
                      </div>
                    );
                  })}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </DialogModal>
  );
}
