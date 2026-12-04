"use client";

import React from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowUpRight,
  Calculator,
  HelpCircle,
  Minus,
  Plus,
  ShoppingBasket,
  Utensils,
  Wallet,
  WalletCards,
} from "lucide-react";
import { Card, InfoTooltip } from "@/components/ui/primitives";
import { formatCurrency, formatSignedCurrency } from "@/lib/meal-math";
import { cn } from "@/lib/utils";
import type { ComputedMonthLedger, CurrencySymbol } from "@/types/mess";

export function KpiBentoGrid({
  ledger,
  currency,
  bazarCount,
  depositCount,
  onAddBazarClick,
  onDeductBazarClick,
  onManageBazarEntries,
  onAddDepositClick,
  onDeductDepositClick,
  canEdit,
}: {
  ledger: ComputedMonthLedger;
  currency: CurrencySymbol;
  bazarCount: number;
  depositCount: number;
  onAddBazarClick?: () => void;
  onDeductBazarClick?: () => void;
  onManageBazarEntries?: () => void;
  onAddDepositClick?: () => void;
  onDeductDepositClick?: () => void;
  canEdit: boolean;
}) {
  const prefersReducedMotion = useReducedMotion();

  const daysWithBazar = ledger.dailyAggregates.filter(
    (d) => d.bazarMinor > 0,
  ).length;
  const avgDailyBazar =
    daysWithBazar > 0 ? ledger.totalBazarCost / daysWithBazar : 0;

  const cashPositive = ledger.messCashRemainingMinor >= 0;

  const animProps = (idx: number) =>
    prefersReducedMotion
      ? {}
      : {
          initial: { opacity: 0, y: 10 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.22, delay: idx * 0.04 },
        };

  return (
    <section
      aria-label="Key monthly financial indicators"
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
    >
      {/* 1. Live Meal Rate */}
      <motion.div {...animProps(0)}>
        <Card className="relative flex h-full flex-col justify-between p-4 sm:p-5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                <Calculator className="h-4 w-4" />
              </span>
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Live Meal Rate
              </span>
            </div>
            <InfoTooltip
              content={
                <div className="space-y-1.5">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    Live Meal Rate Formula
                  </p>
                  <p className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                    Total Bazar ÷ Total Meals
                  </p>
                  <p className="tabular-nums font-medium text-indigo-600 dark:text-indigo-400">
                    {formatCurrency(ledger.totalBazarCost, currency)} ÷{" "}
                    {ledger.totalMeals} meals ={" "}
                    {formatCurrency(ledger.mealRate, currency)}/meal
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Member meal costs use exact proportional allocation so zero
                    currency discrepancy occurs.
                  </p>
                </div>
              }
            >
              <button
                type="button"
                aria-label="How Live Meal Rate is calculated"
                className="rounded-full p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <HelpCircle className="h-4 w-4" />
              </button>
            </InfoTooltip>
          </div>

          <div className="mt-3">
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-50 sm:text-[26px]">
                {formatCurrency(ledger.mealRate, currency)}
              </span>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                / meal
              </span>
            </div>
            <p className="mt-1.5 text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {ledger.unallocatedBazarWarning ? (
                <span className="text-amber-600 dark:text-amber-400">
                  Bazar logged — awaiting Day 1 meals
                </span>
              ) : ledger.totalMeals === 0 ? (
                "Starts updating from the 1st meal"
              ) : (
                <>
                  {formatCurrency(ledger.totalBazarCost, currency)} ÷{" "}
                  {ledger.totalMeals} meals
                </>
              )}
            </p>
          </div>
        </Card>
      </motion.div>

      {/* 2. Total Collected (Deposits) */}
      <motion.div {...animProps(1)}>
        <Card className="flex h-full flex-col justify-between p-4 sm:p-5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <WalletCards className="h-4 w-4" />
              </span>
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Total Collected
              </span>
            </div>
            {canEdit && (onAddDepositClick || onDeductDepositClick) ? (
              <div className="flex items-center gap-1">
                {onAddDepositClick ? (
                  <button
                    type="button"
                    onClick={onAddDepositClick}
                    className="inline-flex items-center gap-0.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-900/60 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    Add
                  </button>
                ) : null}
                {onDeductDepositClick ? (
                  <button
                    type="button"
                    onClick={onDeductDepositClick}
                    className="inline-flex items-center gap-0.5 rounded-lg border border-rose-200 bg-rose-50/70 px-2 py-0.5 text-[11px] font-semibold text-rose-700 transition hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-900/60 cursor-pointer"
                  >
                    <Minus className="h-3 w-3" />
                    Deduct
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="mt-3">
            <div className="text-2xl font-bold tracking-tight tabular-nums text-emerald-700 dark:text-emerald-400 sm:text-[26px]">
              {formatCurrency(ledger.totalDepositsCollected, currency)}
            </div>
            <p className="mt-1.5 flex items-center justify-between gap-2 text-xs tabular-nums text-slate-500 dark:text-slate-400">
              <span>
                {depositCount} {depositCount === 1 ? "transaction" : "transactions"}
              </span>
              <span className="font-medium text-slate-600 dark:text-slate-300">
                Deposits pool
              </span>
            </p>
          </div>
        </Card>
      </motion.div>

      {/* 3. Total Bazar Cost */}
      <motion.div {...animProps(2)}>
        <Card className="flex h-full flex-col justify-between p-4 sm:p-5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
                <ShoppingBasket className="h-4 w-4" />
              </span>
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Total Bazar Cost
              </span>
            </div>
            {canEdit && (onAddBazarClick || onDeductBazarClick) ? (
              <div className="flex items-center gap-1">
                {onAddBazarClick ? (
                  <button
                    type="button"
                    onClick={onAddBazarClick}
                    className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-800 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    Add
                  </button>
                ) : null}
                {onDeductBazarClick ? (
                  <button
                    type="button"
                    onClick={onDeductBazarClick}
                    className="inline-flex items-center gap-0.5 rounded-lg border border-rose-200 bg-rose-50/70 px-2 py-0.5 text-[11px] font-semibold text-rose-700 transition hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-900/60 cursor-pointer"
                  >
                    <Minus className="h-3 w-3" />
                    Deduct
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="mt-3">
            <div className="text-2xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-50 sm:text-[26px]">
              {formatCurrency(ledger.totalBazarCost, currency)}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1.5 text-xs tabular-nums text-slate-500 dark:text-slate-400">
              <span>
                {bazarCount} {bazarCount === 1 ? "entry" : "entries"} • avg{" "}
                {formatCurrency(avgDailyBazar, currency, 0)}/d
              </span>
              <div className="flex items-center gap-1.5">
                {ledger.totalUtilityCost > 0 ? (
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    +{formatCurrency(ledger.totalUtilityCost, currency, 0)} bills
                  </span>
                ) : null}
                {onManageBazarEntries ? (
                  <button
                    type="button"
                    onClick={onManageBazarEntries}
                    className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-indigo-600 hover:underline dark:text-indigo-400 cursor-pointer"
                  >
                    View / Edit Entries
                    <ArrowUpRight className="h-3 w-3" />
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        </Card>
      </motion.div>

      {/* 4. Total Meals */}
      <motion.div {...animProps(3)}>
        <Card className="flex h-full flex-col justify-between p-4 sm:p-5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400">
                <Utensils className="h-4 w-4" />
              </span>
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Total Meals
              </span>
            </div>
            <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-600 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-300">
              {ledger.memberRows.length} members
            </span>
          </div>

          <div className="mt-3">
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-50 sm:text-[26px]">
                {ledger.totalMeals.toLocaleString("en-US")}
              </span>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                meals logged
              </span>
            </div>
            <div className="mt-1.5 flex items-center gap-2 text-xs tabular-nums">
              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-1.5 py-0.5 font-medium text-emerald-700 dark:text-emerald-300">
                Lunch: {ledger.totalLunch}
              </span>
              <span className="inline-flex items-center gap-1 rounded-md bg-indigo-500/10 px-1.5 py-0.5 font-medium text-indigo-700 dark:text-indigo-300">
                Dinner: {ledger.totalDinner}
              </span>
            </div>
          </div>
        </Card>
      </motion.div>

      {/* 5. Mess Cash Remaining */}
      <motion.div {...animProps(4)}>
        <Card className="flex h-full flex-col justify-between p-4 sm:p-5 sm:col-span-2 lg:col-span-1">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  "inline-flex h-8 w-8 items-center justify-center rounded-xl",
                  cashPositive
                    ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                    : "bg-rose-500/10 text-rose-600 dark:text-rose-400",
                )}
              >
                <Wallet className="h-4 w-4" />
              </span>
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Mess Cash Remaining
              </span>
            </div>
            <InfoTooltip
              content={
                <div className="space-y-1">
                  <p className="font-semibold">Cash Position Breakdown</p>
                  <p className="tabular-nums">
                    Total Collected:{" "}
                    {formatCurrency(ledger.totalDepositsCollected, currency)}
                  </p>
                  <p className="tabular-nums">
                    Total Bazar Cost:{" "}
                    {formatCurrency(ledger.totalBazarCost, currency)}
                  </p>
                  <p className="tabular-nums">
                    Utility Bills:{" "}
                    {formatCurrency(ledger.totalUtilityCost, currency)}
                  </p>
                  <p className="border-t border-slate-200 pt-1 font-medium tabular-nums dark:border-slate-700">
                    Net After Bills:{" "}
                    {formatSignedCurrency(ledger.netBalanceAfterBills, currency)}
                  </p>
                </div>
              }
            >
              <button
                type="button"
                aria-label="Mess Cash formula details"
                className="rounded-full p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <HelpCircle className="h-4 w-4" />
              </button>
            </InfoTooltip>
          </div>

          <div className="mt-3">
            <div
              className={cn(
                "text-2xl font-bold tracking-tight tabular-nums sm:text-[26px]",
                cashPositive
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-rose-600 dark:text-rose-400",
              )}
            >
              {formatSignedCurrency(ledger.messCashRemaining, currency)}
            </div>
            <p className="mt-1.5 text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {formatCurrency(ledger.totalDepositsCollected, currency, 0)} −{" "}
              {formatCurrency(ledger.totalBazarCost, currency, 0)} spent
            </p>
          </div>
        </Card>
      </motion.div>
    </section>
  );
}
