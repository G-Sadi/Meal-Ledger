"use client";

import React, { useMemo, useState } from "react";
import {
  FileSpreadsheet,
  History,
  LogOut,
  Receipt,
  Settings,
  ShoppingBasket,
  UserMinus,
  UserPlus,
  Utensils,
  Wallet,
} from "lucide-react";
import { Badge, Card } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import type { AuditActionType, AuditLogEntry } from "@/types/mess";

type LogFilter = "all" | "meals" | "bazar" | "deposits" | "bills" | "admin";

function matchesFilter(action: AuditActionType, filter: LogFilter): boolean {
  if (filter === "all") return true;
  if (filter === "meals") return action === "meal_updated";
  if (filter === "bazar") return action.startsWith("bazar_");
  if (filter === "deposits") return action.startsWith("deposit_");
  if (filter === "bills") return action === "bills_updated";
  return (
    action === "member_added" ||
    action === "member_updated" ||
    action === "member_removed" ||
    action === "member_left" ||
    action === "csv_imported" ||
    action === "month_created" ||
    action === "settings_updated" ||
    action.startsWith("manager_")
  );
}

function getActionIcon(action: AuditActionType) {
  if (action === "meal_updated")
    return <Utensils className="h-3.5 w-3.5 text-indigo-500" />;
  if (action.startsWith("bazar_"))
    return <ShoppingBasket className="h-3.5 w-3.5 text-amber-500" />;
  if (action.startsWith("deposit_"))
    return <Wallet className="h-3.5 w-3.5 text-emerald-500" />;
  if (action === "bills_updated")
    return <Receipt className="h-3.5 w-3.5 text-sky-500" />;
  if (action === "csv_imported")
    return <FileSpreadsheet className="h-3.5 w-3.5 text-violet-500" />;
  if (action === "member_removed")
    return <UserMinus className="h-3.5 w-3.5 text-rose-500" />;
  if (action === "member_left")
    return <LogOut className="h-3.5 w-3.5 text-amber-500" />;
  if (action.startsWith("member_"))
    return <UserPlus className="h-3.5 w-3.5 text-indigo-500" />;
  return <Settings className="h-3.5 w-3.5 text-slate-500" />;
}

export function AuditLogTab({ logs }: { logs: AuditLogEntry[] }) {
  const [filter, setFilter] = useState<LogFilter>("all");

  const filteredLogs = useMemo(
    () => logs.filter((item) => matchesFilter(item.action, filter)),
    [filter, logs],
  );

  const filters: Array<{ key: LogFilter; label: string }> = [
    { key: "all", label: "All Events" },
    { key: "meals", label: "Meals" },
    { key: "bazar", label: "Bazar" },
    { key: "deposits", label: "Deposits" },
    { key: "bills", label: "Utility Bills" },
    { key: "admin", label: "Members & Imports" },
  ];

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-indigo-500" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Immutable Audit Log
            </h2>
            <Badge tone="neutral">{filteredLogs.length} events</Badge>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Append-only log enforcing full transparency — entries cannot be
            edited or deleted.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {filters.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              className={cn(
                "rounded-lg border px-2.5 py-1 text-xs font-medium transition",
                filter === f.key
                  ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
                  : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800/80">
        {filteredLogs.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No audit events recorded under this filter yet.
          </p>
        ) : (
          filteredLogs.map((log) => (
            <div
              key={log.id}
              className="flex flex-wrap items-start justify-between gap-2 py-3"
            >
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950">
                  {getActionIcon(log.action)}
                </span>
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {log.summary}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    By {log.actorName}
                  </p>
                </div>
              </div>
              <time
                dateTime={new Date(log.createdAt).toISOString()}
                className="shrink-0 text-xs tabular-nums text-slate-400"
              >
                {new Date(log.createdAt).toLocaleString("en-US", {
                  month: "short",
                  day: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </time>
            </div>
          ))
        )}
      </div>
    </Card>
  );
}
