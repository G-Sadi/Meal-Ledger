import { describe, expect, it } from "vitest";
import {
  computeMonthLedger,
  distributeProportionally,
  formatCurrency,
  formatSignedCurrency,
  getDaysInMonth,
  getSignedBazarAmount,
  getSignedDepositAmount,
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

  it("handles bazar deductions accurately without floating-point drift and clamps negative over-deductions safely", () => {
    const members = [makeMember("sadi", "Sadi", 0), makeMember("rafiq", "Rafiq", 1)];
    const mealsByMember: Record<string, MealDaysMap> = {
      sadi: { "1": { l: 1, d: 1 }, "2": { l: 1, d: 1 } }, // 4 meals
      rafiq: { "1": { l: 2, d: 1 }, "2": { l: 2, d: 1 } }, // 6 meals
    };
    const bazar: BazarEntry[] = [
      {
        id: "b1",
        monthKey: "2026-12",
        day: 1,
        dateIso: "2026-12-01",
        amount: 600.45,
        kind: "expense",
        items: "chicken, rice",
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
        amount: 400.3,
        kind: "expense",
        items: "fish, veg",
        shopperMemberId: "rafiq",
        shopperName: "Rafiq",
        createdByUid: "u1",
        createdAt: 2,
        updatedAt: 2,
      },
      {
        id: "b3",
        monthKey: "2026-12",
        day: 2,
        dateIso: "2026-12-02",
        amount: 200.75,
        kind: "deduction",
        items: "Returned excess oil & correction",
        shopperMemberId: "sadi",
        shopperName: "Sadi",
        createdByUid: "u1",
        createdAt: 3,
        updatedAt: 3,
      },
    ];
    const deposits: DepositEntry[] = [
      {
        id: "d1",
        monthKey: "2026-12",
        memberId: "sadi",
        installmentLabel: "1st Deposit",
        amount: 500,
        day: 1,
        note: "Cash",
        createdByUid: "u1",
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: "d2",
        monthKey: "2026-12",
        memberId: "rafiq",
        installmentLabel: "1st Deposit",
        amount: 500,
        day: 1,
        note: "bKash",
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
      depositEntries: deposits,
      utilityConfig: emptyUtility,
    });

    // 600.45 + 400.30 - 200.75 = 800.00 exact without floating-point drift
    expect(getSignedBazarAmount(bazar[2]!)).toBe(-200.75);
    expect(ledger.totalBazarMinor).toBe(80000);
    expect(ledger.totalBazarCost).toBe(800);
    expect(ledger.totalMeals).toBe(10);
    expect(ledger.mealRate).toBe(80);
    // Cash Remaining = 1000 - 800 = +200
    expect(ledger.messCashRemainingMinor).toBe(20000);
    expect(ledger.messCashRemaining).toBe(200);
    expect(ledger.memberRows[0]?.mealCost).toBe(320); // 4 * 80
    expect(ledger.memberRows[1]?.mealCost).toBe(480); // 6 * 80

    // Extreme over-deduction edge case clamps totalBazarCost and mealRate to >= 0 cleanly
    const clamped = computeMonthLedger({
      year: 2026,
      month: 12,
      members,
      mealsByMember,
      bazarEntries: [
        { ...bazar[0]!, amount: 100 },
        { ...bazar[2]!, amount: 300 },
      ],
      depositEntries: deposits,
      utilityConfig: emptyUtility,
    });
    expect(clamped.totalBazarMinor).toBe(0);
    expect(clamped.totalBazarCost).toBe(0);
    expect(clamped.mealRate).toBe(0);
    expect(clamped.memberRows[0]?.mealCostMinor).toBe(0);
    expect(clamped.memberRows[1]?.mealCostMinor).toBe(0);
  });

  it("handles member deposit refunds and updates remaining balances & totalCollected cleanly", () => {
    const members = [makeMember("sadi", "Sadi", 0), makeMember("rafiq", "Rafiq", 1)];
    const mealsByMember: Record<string, MealDaysMap> = {
      sadi: { "1": { l: 2, d: 3 } }, // 5 meals
      rafiq: { "1": { l: 2, d: 3 } }, // 5 meals
    };
    const bazar: BazarEntry[] = [
      {
        id: "b1",
        monthKey: "2026-12",
        day: 1,
        dateIso: "2026-12-01",
        amount: 600,
        items: "meat, rice",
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
        amount: 500.5,
        kind: "deposit",
        day: 1,
        note: "Cash",
        createdByUid: "u1",
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: "d2",
        monthKey: "2026-12",
        memberId: "sadi",
        installmentLabel: "Refund Adjustment",
        amount: 100.25,
        kind: "refund",
        day: 2,
        note: "Overpayment refund",
        createdByUid: "u1",
        createdAt: 2,
        updatedAt: 2,
      },
      {
        id: "d3",
        monthKey: "2026-12",
        memberId: "rafiq",
        installmentLabel: "1st Deposit",
        amount: 300,
        kind: "deposit",
        day: 1,
        note: "Nagad",
        createdByUid: "u1",
        createdAt: 3,
        updatedAt: 3,
      },
    ];

    const ledger = computeMonthLedger({
      year: 2026,
      month: 12,
      members,
      mealsByMember,
      bazarEntries: bazar,
      depositEntries: deposits,
      utilityConfig: emptyUtility,
    });

    expect(getSignedDepositAmount(deposits[1]!)).toBe(-100.25);
    // Sadi collected: 500.50 - 100.25 = 400.25; Rafiq: 300.00 -> Total Collected: 700.25
    expect(ledger.memberRows[0]?.totalDeposit).toBe(400.25);
    expect(ledger.memberRows[1]?.totalDeposit).toBe(300);
    expect(ledger.totalDepositsCollected).toBe(700.25);
    // Each member has 5/10 * 600 = 300.00 meal cost
    expect(ledger.memberRows[0]?.remaining).toBe(100.25); // 400.25 - 300.00
    expect(ledger.memberRows[1]?.remaining).toBe(0); // 300.00 - 300.00
    // Mess Cash Remaining = 700.25 - 600.00 = 100.25
    expect(ledger.messCashRemaining).toBe(100.25);
  });
});
