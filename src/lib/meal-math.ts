import type {
  BazarEntry,
  ComputedMonthLedger,
  CurrencySymbol,
  DailyAggregate,
  DepositEntry,
  MealDaysMap,
  MemberComputedRow,
  RosterMember,
  UtilityConfig,
} from "@/types/mess";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export function toMinorUnits(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round((amount + Number.EPSILON) * 100);
}

export function fromMinorUnits(minor: number): number {
  if (!Number.isFinite(minor)) return 0;
  return Number((minor / 100).toFixed(2));
}

export function getSignedBazarMinor(
  entry: Pick<BazarEntry, "amount" | "kind">,
): number {
  const positiveMinor = toMinorUnits(Math.max(0, entry.amount));
  return entry.kind === "deduction" ? -positiveMinor : positiveMinor;
}

export function getSignedBazarAmount(
  entry: Pick<BazarEntry, "amount" | "kind">,
): number {
  return fromMinorUnits(getSignedBazarMinor(entry));
}

export function getSignedDepositMinor(
  entry: Pick<DepositEntry, "amount" | "kind">,
): number {
  const positiveMinor = toMinorUnits(Math.max(0, entry.amount));
  return entry.kind === "refund" ? -positiveMinor : positiveMinor;
}

export function getSignedDepositAmount(
  entry: Pick<DepositEntry, "amount" | "kind">,
): number {
  return fromMinorUnits(getSignedDepositMinor(entry));
}

export function sanitizeMealCount(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  return Math.min(50, Math.floor(value));
}

export function getDaysInMonth(year: number, month: number): number {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return 30;
  }
  return new Date(year, month, 0).getDate();
}

export function formatMonthKey(year: number, month: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`;
}

export function parseMonthKey(monthKey: string): { year: number; month: number } {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  }
  return { year, month };
}

export function formatMonthLabel(year: number, month: number): string {
  const name = MONTH_NAMES[month - 1] ?? "Month";
  return `${name} ${year}`;
}

export function formatDateIso(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function isWeekendDay(year: number, month: number, day: number): boolean {
  const dow = new Date(year, month - 1, day).getDay();
  // Friday (5) and Saturday (6) in Bangladesh, plus Sunday (0) handled via helper if needed;
  // highlight Friday & Saturday as typical BD weekend, or check standard Sat/Sun?
  // Highlighting Fri/Sat as Mess weekend in BD, or keeping clean subtle weekend helper:
  return dow === 5 || dow === 6;
}

/**
 * Distributes an integer minor-unit total proportionally across positive weights
 * using Hamilton largest-remainder allocation so the sum of parts ALWAYS equals totalMinor.
 */
export function distributeProportionally(
  totalMinor: number,
  weights: number[],
): number[] {
  const result = weights.map(() => 0);
  if (weights.length === 0 || totalMinor === 0) {
    return result;
  }

  const cleanWeights = weights.map((w) =>
    Number.isFinite(w) && w > 0 ? w : 0,
  );
  const weightSum = cleanWeights.reduce((acc, w) => acc + w, 0);
  if (weightSum <= 0) {
    return result;
  }

  const sign = totalMinor < 0 ? -1 : 1;
  const absTotal = Math.abs(Math.round(totalMinor));

  const shares = cleanWeights.map((weight, index) => {
    const exact = (absTotal * weight) / weightSum;
    const floorVal = Math.floor(exact);
    return {
      index,
      floorVal,
      remainder: exact - floorVal,
    };
  });

  let distributed = shares.reduce((sum, item) => sum + item.floorVal, 0);
  let remaining = absTotal - distributed;

  const sortedByRemainder = [...shares].sort((a, b) => {
    if (b.remainder !== a.remainder) return b.remainder - a.remainder;
    return a.index - b.index;
  });

  for (let i = 0; i < sortedByRemainder.length && remaining > 0; i += 1) {
    const target = sortedByRemainder[i];
    if (!target) continue;
    target.floorVal += 1;
    remaining -= 1;
    distributed += 1;
  }

  for (const item of shares) {
    result[item.index] = item.floorVal * sign;
  }

  return result;
}

export interface ComputeLedgerInput {
  year: number;
  month: number;
  members: RosterMember[];
  mealsByMember: Record<string, MealDaysMap>;
  bazarEntries: BazarEntry[];
  depositEntries: DepositEntry[];
  utilityConfig: UtilityConfig;
}

export function computeMonthLedger(
  input: ComputeLedgerInput,
): ComputedMonthLedger {
  const { year, month, members, mealsByMember, bazarEntries, depositEntries, utilityConfig } =
    input;
  const daysInMonth = getDaysInMonth(year, month);
  const monthKey = formatMonthKey(year, month);

  const depositsByMember = new Map<string, DepositEntry[]>();
  for (const entry of depositEntries) {
    const list = depositsByMember.get(entry.memberId) ?? [];
    list.push(entry);
    depositsByMember.set(entry.memberId, list);
  }
  for (const [, list] of depositsByMember) {
    list.sort((a, b) => a.day - b.day || a.createdAt - b.createdAt);
  }

  // Include active members + any archived member who has recorded meals, deposits, or custom bills this month
  const includedMembers = members
    .filter((member) => {
      if (member.status === "active") return true;
      const memberDays = mealsByMember[member.id];
      const hasMeals = memberDays
        ? Object.values(memberDays).some(
            (slot) => sanitizeMealCount(slot.l) > 0 || sanitizeMealCount(slot.d) > 0,
          )
        : false;
      const hasDeposits = (depositsByMember.get(member.id)?.length ?? 0) > 0;
      const hasCustomBill = toMinorUnits(utilityConfig.customShares[member.id] ?? 0) > 0;
      return hasMeals || hasDeposits || hasCustomBill;
    })
    .sort((a, b) => a.sortOrder - b.sortOrder || a.displayName.localeCompare(b.displayName));

  // Pre-compute member meal totals & per-day aggregates
  const dayLunchTotals = Array.from({ length: daysInMonth }, () => 0);
  const dayDinnerTotals = Array.from({ length: daysInMonth }, () => 0);
  const dayBazarMinors = Array.from({ length: daysInMonth }, () => 0);
  const dayBazarCounts = Array.from({ length: daysInMonth }, () => 0);

  for (const entry of bazarEntries) {
    if (entry.day >= 1 && entry.day <= daysInMonth) {
      const idx = entry.day - 1;
      dayBazarMinors[idx] =
        (dayBazarMinors[idx] ?? 0) + getSignedBazarMinor(entry);
      dayBazarCounts[idx] = (dayBazarCounts[idx] ?? 0) + 1;
    }
  }

  const memberMealStats = includedMembers.map((member) => {
    const rawDays = mealsByMember[member.id] ?? {};
    const normalizedDays: MealDaysMap = {};
    let lunchCount = 0;
    let dinnerCount = 0;

    for (let day = 1; day <= daysInMonth; day += 1) {
      const key = String(day);
      const slot = rawDays[key];
      const l = sanitizeMealCount(slot?.l ?? 0);
      const d = sanitizeMealCount(slot?.d ?? 0);
      normalizedDays[key] = { l, d };
      lunchCount += l;
      dinnerCount += d;
      const idx = day - 1;
      dayLunchTotals[idx] = (dayLunchTotals[idx] ?? 0) + l;
      dayDinnerTotals[idx] = (dayDinnerTotals[idx] ?? 0) + d;
    }

    return {
      member,
      days: normalizedDays,
      lunchCount,
      dinnerCount,
      mealCount: lunchCount + dinnerCount,
    };
  });

  const totalLunch = dayLunchTotals.reduce((a, b) => a + b, 0);
  const totalDinner = dayDinnerTotals.reduce((a, b) => a + b, 0);
  const totalMeals = totalLunch + totalDinner;
  const rawTotalBazarMinor = dayBazarMinors.reduce((a, b) => a + b, 0);
  const totalBazarMinor = Math.max(0, rawTotalBazarMinor);
  const totalBazarCost = fromMinorUnits(totalBazarMinor);

  const mealRate =
    totalMeals > 0 && totalBazarMinor > 0 ? totalBazarCost / totalMeals : 0;

  // Daily aggregates including cumulative live meal rate trajectory
  const dailyAggregates: DailyAggregate[] = [];
  let cumulativeMeals = 0;
  let cumulativeBazarMinor = 0;

  for (let day = 1; day <= daysInMonth; day += 1) {
    const idx = day - 1;
    const lunchTotal = dayLunchTotals[idx] ?? 0;
    const dinnerTotal = dayDinnerTotals[idx] ?? 0;
    const mealTotal = lunchTotal + dinnerTotal;
    const bazarMinor = dayBazarMinors[idx] ?? 0;
    const bazarCount = dayBazarCounts[idx] ?? 0;

    cumulativeMeals += mealTotal;
    cumulativeBazarMinor += bazarMinor;

    const clampedCumBazarMinor = Math.max(0, cumulativeBazarMinor);
    const cumulativeBazarCost = fromMinorUnits(clampedCumBazarMinor);
    const cumulativeMealRate =
      cumulativeMeals > 0 && clampedCumBazarMinor > 0
        ? cumulativeBazarCost / cumulativeMeals
        : 0;

    dailyAggregates.push({
      day,
      dateIso: formatDateIso(year, month, day),
      lunchTotal,
      dinnerTotal,
      mealTotal,
      bazarCost: fromMinorUnits(bazarMinor),
      bazarMinor,
      bazarCount,
      cumulativeMeals,
      cumulativeBazarCost,
      cumulativeMealRate,
    });
  }

  // Proportional Hamilton allocation of totalBazarMinor across member meal counts
  // Guarantees sum(member.mealCostMinor) === totalBazarMinor when totalMeals > 0
  const allocatedMealCostMinors =
    totalMeals > 0
      ? distributeProportionally(
          totalBazarMinor,
          memberMealStats.map((m) => m.mealCount),
        )
      : memberMealStats.map(() => 0);

  // Utility bill allocation
  let allocatedUtilityMinors: number[] = memberMealStats.map(() => 0);
  let totalUtilityMinor = 0;

  if (utilityConfig.splitMode === "custom") {
    allocatedUtilityMinors = memberMealStats.map((item) =>
      toMinorUnits(Math.max(0, utilityConfig.customShares[item.member.id] ?? 0)),
    );
    totalUtilityMinor = allocatedUtilityMinors.reduce((a, b) => a + b, 0);
  } else {
    totalUtilityMinor =
      toMinorUnits(Math.max(0, utilityConfig.gasBill)) +
      toMinorUnits(Math.max(0, utilityConfig.khalaBill)) +
      toMinorUnits(Math.max(0, utilityConfig.otherBill));

    const configuredActiveSet = new Set(utilityConfig.activeMemberIds);
    const eligibleFlags = memberMealStats.map((item) =>
      configuredActiveSet.size > 0
        ? configuredActiveSet.has(item.member.id)
        : item.member.status === "active",
    );

    const anyEligible = eligibleFlags.some(Boolean);
    const weights = eligibleFlags.map((flag) => (flag ? 1 : 0));
    if (anyEligible) {
      allocatedUtilityMinors = distributeProportionally(totalUtilityMinor, weights);
    } else if (memberMealStats.length > 0) {
      allocatedUtilityMinors = distributeProportionally(
        totalUtilityMinor,
        memberMealStats.map(() => 1),
      );
    }
  }

  let totalDepositsMinor = 0;

  const memberRows: MemberComputedRow[] = memberMealStats.map((item, idx) => {
    const mealCostMinor = allocatedMealCostMinors[idx] ?? 0;
    const utilityShareMinor = allocatedUtilityMinors[idx] ?? 0;
    const totalCostMinor = mealCostMinor + utilityShareMinor;

    const deposits = depositsByMember.get(item.member.id) ?? [];
    const rawDepositMinor = deposits.reduce(
      (sum, dep) => sum + getSignedDepositMinor(dep),
      0,
    );
    const totalDepositMinor = Math.max(0, rawDepositMinor);
    totalDepositsMinor += totalDepositMinor;

    const remainingMinor = totalDepositMinor - totalCostMinor;

    return {
      member: item.member,
      days: item.days,
      lunchCount: item.lunchCount,
      dinnerCount: item.dinnerCount,
      mealCount: item.mealCount,
      mealCost: fromMinorUnits(mealCostMinor),
      mealCostMinor,
      utilityShare: fromMinorUnits(utilityShareMinor),
      utilityShareMinor,
      totalCost: fromMinorUnits(totalCostMinor),
      totalCostMinor,
      deposits,
      totalDeposit: fromMinorUnits(totalDepositMinor),
      totalDepositMinor,
      remaining: fromMinorUnits(remainingMinor),
      remainingMinor,
    };
  });

  const totalMessCostMinor =
    (totalMeals > 0 ? totalBazarMinor : 0) + totalUtilityMinor;
  const messCashRemainingMinor = totalDepositsMinor - totalBazarMinor;
  const netBalanceAfterBillsMinor = totalDepositsMinor - (totalBazarMinor + totalUtilityMinor);

  return {
    year,
    month,
    monthKey,
    daysInMonth,
    totalLunch,
    totalDinner,
    totalMeals,
    totalBazarCost,
    totalBazarMinor,
    mealRate: Number.isFinite(mealRate) ? mealRate : 0,
    totalUtilityCost: fromMinorUnits(totalUtilityMinor),
    totalUtilityMinor,
    totalMessCost: fromMinorUnits(totalMessCostMinor),
    totalMessCostMinor,
    totalDepositsCollected: fromMinorUnits(totalDepositsMinor),
    totalDepositsMinor,
    messCashRemaining: fromMinorUnits(messCashRemainingMinor),
    messCashRemainingMinor,
    netBalanceAfterBills: fromMinorUnits(netBalanceAfterBillsMinor),
    netBalanceAfterBillsMinor,
    unallocatedBazarWarning: totalBazarMinor > 0 && totalMeals === 0,
    dailyAggregates,
    memberRows,
  };
}

export function formatCurrency(
  amount: number,
  currency: CurrencySymbol = "৳",
  decimals = 2,
): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const absFormatted = Math.abs(safe).toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return safe < 0 ? `-${currency}${absFormatted}` : `${currency}${absFormatted}`;
}

export function formatSignedCurrency(
  amount: number,
  currency: CurrencySymbol = "৳",
  decimals = 2,
): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const absFormatted = Math.abs(safe).toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  if (safe > 0.0001) return `+${currency}${absFormatted}`;
  if (safe < -0.0001) return `-${currency}${absFormatted}`;
  return `${currency}${absFormatted}`;
}
