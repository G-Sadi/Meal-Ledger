import { describe, expect, it } from "vitest";
import {
  computeMonthLedger,
  distributeProportionally,
  formatCurrency,
  formatSignedCurrency,
  getDaysInMonth,
} from "@/lib/meal-math";
import type {
  BazarEntry,
  DepositEntry,
  MealDaysMap,
  RosterMember,
  UtilityConfig,
} from "@/types/mess";

function makeMember(
  id: string,
  name: string,
  sortOrder: number,
  status: "active" | "archived" = "active",
): RosterMember {
  return {
    id,
    displayName: name,
    avatarColor: "indigo",
    status,
    sortOrder,
    createdAt: 1,
    updatedAt: 1,
  };
}

const emptyUtility: UtilityConfig = {
  gasBill: 0,
  khalaBill: 0,
  otherBill: 0,
  otherBillLabel: "Other",
  splitMode: "equal",
  activeMemberIds: [],
  customShares: {},
};

describe("meal-math financial engine", () => {
  it("handles 28, 29 (leap), 30, and 31-day months accurately", () => {
    expect(getDaysInMonth(2026, 2)).toBe(28);
    expect(getDaysInMonth(2024, 2)).toBe(29);
    expect(getDaysInMonth(2026, 4)).toBe(30);
    expect(getDaysInMonth(2026, 12)).toBe(31);
  });

  it("never produces NaN or Infinity when Day 1 has 0 meals and bazar expenses exist", () => {
    const members = [makeMember("sadi", "Sadi", 0), makeMember("rafiq", "Rafiq", 1)];
    const bazar: BazarEntry[] = [
      {
        id: "b1",
        monthKey: "2026-12",
        day: 1,
        dateIso: "2026-12-01",
        amount: 500,
        items: "rice, oil, dal",
        shopperMemberId: "sadi",
        shopperName: "Sadi",
        createdByUid: "u1",
        createdAt: 1,
        updatedAt: 1,
      },
    ];
    const deposits: DepositEntry[] = [
      {
        id: "d1",
        monthKey: "2026-12",
        memberId: "sadi",
        installmentLabel: "1st Deposit",
        amount: 1000,
        day: 1,
        note: "",
        createdByUid: "u1",
        createdAt: 1,
        updatedAt: 1,
      },
    ];

    const ledger = computeMonthLedger({
      year: 2026,
      month: 12,
      members,
      mealsByMember: {},
      bazarEntries: bazar,
      depositEntries: deposits,
      utilityConfig: emptyUtility,
    });

    expect(ledger.totalMeals).toBe(0);
    expect(ledger.mealRate).toBe(0);
    expect(Number.isFinite(ledger.mealRate)).toBe(true);
    expect(ledger.unallocatedBazarWarning).toBe(true);
    expect(ledger.messCashRemaining).toBe(500);
    expect(ledger.memberRows[0]?.mealCost).toBe(0);
    expect(ledger.memberRows[0]?.remaining).toBe(1000);
  });

  it("supports guest meals (2+ per slot) and guarantees zero floating-point drift on repeating rates", () => {
    const members = [
      makeMember("sadi", "Sadi", 0),
      makeMember("rafiq", "Rafiq", 1),
      makeMember("tanvir", "Tanvir", 2),
    ];

    // Total meals = 10 + 8 + 6 = 24; Total Bazar = 1000 -> 41.6666... per meal
    const mealsByMember: Record<string, MealDaysMap> = {
      sadi: {
        "1": { l: 2, d: 2 }, // guest meals
        "2": { l: 3, d: 3 },
      },
      rafiq: {
        "1": { l: 2, d: 2 },
        "2": { l: 2, d: 2 },
      },
      tanvir: {
        "1": { l: 1, d: 2 },
        "2": { l: 1, d: 2 },
      },
    };

    const bazar: BazarEntry[] = [
      {
        id: "b1",
        monthKey: "2026-12",
        day: 1,
        dateIso: "2026-12-01",
        amount: 550.35,
        items: "biriyani, dim",
        shopperMemberId: "sadi",
        shopperName: "Sadi",
        createdByUid: "u1",
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: "b2",
        monthKey: "2026-12",
        day: 2,
        dateIso: "2026-12-02",
        amount: 449.65,
        items: "fish, veg",
        shopperMemberId: "rafiq",
        shopperName: "Rafiq",
        createdByUid: "u1",
        createdAt: 2,
        updatedAt: 2,
      },
    ];

    const ledger = computeMonthLedger({
      year: 2026,
      month: 12,
      members,
      mealsByMember,
      bazarEntries: bazar,
      depositEntries: [],
      utilityConfig: emptyUtility,
    });

    expect(ledger.totalMeals).toBe(24);
    expect(ledger.totalBazarMinor).toBe(100000);
    expect(ledger.mealRate).toBeCloseTo(1000 / 24, 6);

    const sumMealCostMinor = ledger.memberRows.reduce(
      (sum, row) => sum + row.mealCostMinor,
      0,
    );
    expect(sumMealCostMinor).toBe(ledger.totalBazarMinor);
    expect(ledger.memberRows[0]?.mealCount).toBe(10);
    expect(ledger.memberRows[0]?.remaining).toBeLessThan(0);
  });

  it("allocates equal utility splits with Hamilton remainder and supports custom overrides", () => {
    const members = [
      makeMember("m1", "A", 0),
      makeMember("m2", "B", 1),
      makeMember("m3", "C", 2),
    ];

    const equalLedger = computeMonthLedger({
      year: 2026,
      month: 4,
      members,
      mealsByMember: {},
      bazarEntries: [],
      depositEntries: [],
      utilityConfig: {
        gasBill: 1000,
        khalaBill: 0,
        otherBill: 0,
        otherBillLabel: "Other",
        splitMode: "equal",
        activeMemberIds: ["m1", "m2", "m3"],
        customShares: {},
      },
    });

    const sumUtil = equalLedger.memberRows.reduce(
      (s, r) => s + r.utilityShareMinor,
      0,
    );
    expect(sumUtil).toBe(100000);
    expect(equalLedger.memberRows.map((r) => r.utilityShareMinor)).toEqual([
      33334, 33333, 33333,
    ]);

    const customLedger = computeMonthLedger({
      year: 2026,
      month: 4,
      members,
      mealsByMember: {},
      bazarEntries: [],
      depositEntries: [],
      utilityConfig: {
        gasBill: 1000,
        khalaBill: 500,
        otherBill: 0,
        otherBillLabel: "Other",
        splitMode: "custom",
        activeMemberIds: [],
        customShares: { m1: 700, m2: 500, m3: 0 },
      },
    });

    expect(customLedger.totalUtilityCost).toBe(1200);
    expect(customLedger.memberRows.map((r) => r.utilityShare)).toEqual([
      700, 500, 0,
    ]);
  });

  it("handles distributeProportionally edge cases and currency sign formatting", () => {
    expect(distributeProportionally(0, [1, 2])).toEqual([0, 0]);
    expect(distributeProportionally(100, [0, 0])).toEqual([0, 0]);
    expect(formatCurrency(-135.5, "৳")).toBe("-৳135.50");
    expect(formatSignedCurrency(240, "৳")).toBe("+৳240.00");
    expect(formatSignedCurrency(-240, "৳")).toBe("-৳240.00");
    expect(formatSignedCurrency(0, "৳")).toBe("৳0.00");
  });
});
