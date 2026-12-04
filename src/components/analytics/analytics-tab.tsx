"use client";

import React, { useMemo } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card } from "@/components/ui/primitives";
import { formatCurrency } from "@/lib/meal-math";
import type { ComputedMonthLedger, CurrencySymbol } from "@/types/mess";

export function AnalyticsTab({
  ledger,
  currency,
}: {
  ledger: ComputedMonthLedger;
  currency: CurrencySymbol;
}) {
  const dailyChartData = useMemo(() => {
    // Show days that have meals or bazar so active early-month charts aren't mostly empty,
    // or all days when > 10 days are active
    const activeDays = ledger.dailyAggregates.filter(
      (d) => d.mealTotal > 0 || d.bazarMinor !== 0,
    );
    const source =
      activeDays.length > 0 && activeDays.length < 10
        ? ledger.dailyAggregates.slice(
            0,
            Math.max(activeDays[activeDays.length - 1]?.day ?? 7, 7),
          )
        : ledger.dailyAggregates;

    return source.map((d) => ({
      day: `D${d.day}`,
      bazar: d.bazarCost,
      mealRate: Number(d.cumulativeMealRate.toFixed(2)),
      lunch: d.lunchTotal,
      dinner: d.dinnerTotal,
    }));
  }, [ledger.dailyAggregates]);

  const memberChartData = useMemo(
    () =>
      ledger.memberRows.map((row) => ({
        name: row.member.displayName,
        deposited: row.totalDeposit,
        totalCost: row.totalCost,
        mealCost: row.mealCost,
      })),
    [ledger.memberRows],
  );

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Chart 1: Daily Bazar Spend vs. Cumulative Meal Rate */}
      <Card className="p-4 sm:p-5 lg:col-span-2">
        <div className="mb-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Daily Bazar Spend vs. Live Meal Rate Trend
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Tracks daily bazar spikes against how the cumulative meal rate
            stabilizes over the month.
          </p>
        </div>

        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={dailyChartData}>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="rgba(148,163,184,0.22)"
              />
              <XAxis
                dataKey="day"
                tick={{ fontSize: 11, fill: "#94a3b8" }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                yAxisId="left"
                tick={{ fontSize: 11, fill: "#94a3b8" }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => `${currency}${v}`}
              />
              <YAxis
                yAxisId="right"
                orientation="right"
                tick={{ fontSize: 11, fill: "#6366f1" }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => `${currency}${v}`}
              />
              <Tooltip
                contentStyle={{
                  borderRadius: "12px",
                  border: "1px solid rgba(148,163,184,0.25)",
                  backgroundColor: "rgba(15, 23, 42, 0.94)",
                  color: "#f8fafc",
                  fontSize: "12px",
                }}
                formatter={(value, name) => [
                  formatCurrency(Number(value ?? 0), currency),
                  name === "bazar" ? "Daily Bazar" : "Cumulative Meal Rate",
                ]}
              />
              <Legend wrapperStyle={{ fontSize: "12px" }} />
              <Bar
                yAxisId="left"
                dataKey="bazar"
                name="Daily Bazar"
                fill="#f59e0b"
                radius={[6, 6, 0, 0]}
                maxBarSize={28}
              />
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="mealRate"
                name="Cumulative Meal Rate"
                stroke="#6366f1"
                strokeWidth={2.5}
                dot={{ r: 3 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </Card>

      {/* Chart 2: Member Deposits vs. Total Cost */}
      <Card className="p-4 sm:p-5">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Member Deposits vs. Total Cost
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Compare collected deposits against total meal + utility obligations.
          </p>
        </div>

        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={memberChartData}>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="rgba(148,163,184,0.22)"
              />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 11, fill: "#94a3b8" }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: "#94a3b8" }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => `${currency}${v}`}
              />
              <Tooltip
                contentStyle={{
                  borderRadius: "12px",
                  border: "1px solid rgba(148,163,184,0.25)",
                  backgroundColor: "rgba(15, 23, 42, 0.94)",
                  color: "#f8fafc",
                  fontSize: "12px",
                }}
                formatter={(value, name) => [
                  formatCurrency(Number(value ?? 0), currency),
                  name === "deposited" ? "Total Deposit" : "Total Cost",
                ]}
              />
              <Legend wrapperStyle={{ fontSize: "12px" }} />
              <Bar
                dataKey="deposited"
                name="Total Deposit"
                fill="#10b981"
                radius={[5, 5, 0, 0]}
              />
              <Bar
                dataKey="totalCost"
                name="Total Cost"
                fill="#f43f5e"
                radius={[5, 5, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      {/* Chart 3: Lunch vs. Dinner Volume */}
      <Card className="p-4 sm:p-5">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Daily Lunch vs. Dinner Consumption
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Track daily kitchen volume across lunch and dinner shifts.
          </p>
        </div>

        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={dailyChartData}>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="rgba(148,163,184,0.22)"
              />
              <XAxis
                dataKey="day"
                tick={{ fontSize: 11, fill: "#94a3b8" }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 11, fill: "#94a3b8" }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  borderRadius: "12px",
                  border: "1px solid rgba(148,163,184,0.25)",
                  backgroundColor: "rgba(15, 23, 42, 0.94)",
                  color: "#f8fafc",
                  fontSize: "12px",
                }}
              />
              <Legend wrapperStyle={{ fontSize: "12px" }} />
              <Area
                type="monotone"
                dataKey="lunch"
                name="Lunch"
                stroke="#10b981"
                fill="#10b981"
                fillOpacity={0.22}
              />
              <Area
                type="monotone"
                dataKey="dinner"
                name="Dinner"
                stroke="#6366f1"
                fill="#6366f1"
                fillOpacity={0.22}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </Card>
    </div>
  );
}
