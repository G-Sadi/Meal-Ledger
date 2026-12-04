import { getSignedBazarAmount, getSignedDepositAmount } from "@/lib/meal-math";
import type {
  BazarEntry,
  ComputedMonthLedger,
  CurrencySymbol,
  UtilityConfig,
} from "@/types/mess";

function csvCell(value: string | number): string {
  const str = String(value ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportMonthToCsv(params: {
  messName: string;
  monthLabel: string;
  monthManagerName?: string;
  currency: CurrencySymbol;
  ledger: ComputedMonthLedger;
  bazarEntries: BazarEntry[];
  utilityConfig: UtilityConfig;
}): string {
  const {
    messName,
    monthLabel,
    monthManagerName,
    currency,
    ledger,
    bazarEntries,
    utilityConfig,
  } = params;

  const days = Array.from({ length: ledger.daysInMonth }, (_, i) => i + 1);
  const maxDeposits = Math.max(
    3,
    ...ledger.memberRows.map((row) => row.deposits.length),
  );

  const depositHeaders = Array.from({ length: maxDeposits }, (_, idx) => {
    const ordinal =
      idx === 0
        ? "1st"
        : idx === 1
          ? "2nd"
          : idx === 2
            ? "3rd"
            : `${idx + 1}th`;
    return `${ordinal} Deposit (${currency})`;
  });

  const header = [
    "Person",
    "L/D",
    ...days.map(String),
    "Meal Count",
    `Meal Cost (${currency})`,
    `Utility Share (${currency})`,
    `Total Cost (${currency})`,
    ...depositHeaders,
    `Total Deposit (${currency})`,
    `Remaining (${currency})`,
  ];

  const lines: string[] = [
    [
      messName,
      monthLabel,
      ...(monthManagerName ? [`Managed by: ${monthManagerName}`] : []),
      `Live Meal Rate: ${currency}${ledger.mealRate.toFixed(2)}`,
    ]
      .map(csvCell)
      .join(","),
    header.map(csvCell).join(","),
  ];

  for (const row of ledger.memberRows) {
    const lunchCells = days.map((d) => row.days[String(d)]?.l ?? 0);
    const dinnerCells = days.map((d) => row.days[String(d)]?.d ?? 0);
    const depCells = Array.from({ length: maxDeposits }, (_, idx) => {
      const dep = row.deposits[idx];
      return dep ? getSignedDepositAmount(dep).toFixed(2) : "";
    });

    lines.push(
      [
        row.member.displayName,
        "L",
        ...lunchCells,
        row.mealCount,
        row.mealCost.toFixed(2),
        row.utilityShare.toFixed(2),
        row.totalCost.toFixed(2),
        ...depCells,
        row.totalDeposit.toFixed(2),
        row.remaining.toFixed(2),
      ]
        .map(csvCell)
        .join(","),
    );

    lines.push(
      [
        "",
        "D",
        ...dinnerCells,
        "",
        "",
        "",
        "",
        ...Array.from({ length: maxDeposits }, () => ""),
        "",
        "",
      ]
        .map(csvCell)
        .join(","),
    );
  }

  lines.push(
    [
      "Total Lunch",
      "",
      ...ledger.dailyAggregates.map((d) => d.lunchTotal),
      ledger.totalLunch,
    ]
      .map(csvCell)
      .join(","),
  );

  lines.push(
    [
      "Total Dinner",
      "",
      ...ledger.dailyAggregates.map((d) => d.dinnerTotal),
      ledger.totalDinner,
    ]
      .map(csvCell)
      .join(","),
  );

  lines.push(
    [
      "Total Meal",
      "",
      ...ledger.dailyAggregates.map((d) => d.mealTotal),
      ledger.totalMeals,
    ]
      .map(csvCell)
      .join(","),
  );

  lines.push(
    [
      "Total Daily Cost",
      "",
      ...ledger.dailyAggregates.map((d) => d.bazarCost.toFixed(2)),
      "",
      ledger.totalBazarCost.toFixed(2),
      ledger.totalUtilityCost.toFixed(2),
      ledger.totalMessCost.toFixed(2),
      ...Array.from({ length: maxDeposits }, () => ""),
      ledger.totalDepositsCollected.toFixed(2),
      ledger.netBalanceAfterBills.toFixed(2),
    ]
      .map(csvCell)
      .join(","),
  );

  lines.push("");
  lines.push(
    [
      "Utility Breakdown",
      `Gas: ${utilityConfig.gasBill.toFixed(2)}`,
      `Khala: ${utilityConfig.khalaBill.toFixed(2)}`,
      `${utilityConfig.otherBillLabel || "Other"}: ${utilityConfig.otherBill.toFixed(2)}`,
      `Split Mode: ${utilityConfig.splitMode}`,
    ]
      .map(csvCell)
      .join(","),
  );

  lines.push("");
  lines.push(
    [
      "Daily Bazar Ledger",
      "Date",
      "Shopper",
      "Type",
      "Items / Notes",
      `Amount (${currency})`,
    ]
      .map(csvCell)
      .join(","),
  );

  const sortedBazar = [...bazarEntries].sort(
    (a, b) => a.day - b.day || a.createdAt - b.createdAt,
  );
  for (const bazar of sortedBazar) {
    lines.push(
      [
        `Day ${bazar.day}`,
        bazar.dateIso,
        bazar.shopperName,
        bazar.kind === "deduction" ? "Deduction" : "Expense",
        bazar.items,
        getSignedBazarAmount(bazar).toFixed(2),
      ]
        .map(csvCell)
        .join(","),
    );
  }

  return lines.join("\n");
}
