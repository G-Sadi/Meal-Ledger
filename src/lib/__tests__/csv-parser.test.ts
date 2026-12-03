import { describe, expect, it } from "vitest";
import { generateSampleMessCsv, parseMessCsv } from "@/lib/csv-parser";

describe("csv-parser", () => {
  it("parses paired L/D rows, quoted bazar notes, deposits, and utility columns", () => {
    const csv = [
      'Person,L/D,1,2,3,Meal Count,Gas Bill,Khala Bill,1st Deposit,2nd Deposit,Total Deposit',
      'Sadi,L,1,0,2,5,200,500,1000,500,1500',
      ',D,1,1,0,,,,,,,,',
      'Rafiq,L,1,1,1,6,200,500,1200,0,1200',
      'Rafiq,D,1,1,1,,,,,,,,',
      'Total Lunch,,2,1,3,,,,,,',
      'Total Daily Cost,,465,320,510,,,,,,',
      'Daily Bazar Note,,"biriyani, dim","fish, lau","beef & rice",,,,,,',
    ].join("\n");

    const parsed = parseMessCsv(csv, 2026, 12);

    expect(parsed.members).toHaveLength(2);
    expect(parsed.members[0]?.displayName).toBe("Sadi");
    expect(parsed.members[0]?.days["1"]).toEqual({ l: 1, d: 1 });
    expect(parsed.members[0]?.days["3"]).toEqual({ l: 2, d: 0 });
    expect(parsed.members[0]?.totalMealsParsed).toBe(5);
    expect(parsed.members[0]?.deposits).toEqual([
      { installmentLabel: "1st Deposit", amount: 1000 },
      { installmentLabel: "2nd Deposit", amount: 500 },
    ]);

    expect(parsed.bazarEntries).toHaveLength(3);
    expect(parsed.bazarEntries[0]).toMatchObject({
      day: 1,
      amount: 465,
      items: "biriyani, dim",
    });

    expect(parsed.utilityConfig.gasBill).toBe(400);
    expect(parsed.utilityConfig.khalaBill).toBe(1000);
    expect(parsed.utilityConfig.splitMode).toBe("equal");
  });

  it("warns on deposit mismatches and extra days in 28-day February", () => {
    const csv = [
      "Person,L/D,1,29,30,1st Deposit,2nd Deposit,Total Deposit",
      "Sadi,L,1,1,1,1000,500,2000",
      ",D,1,0,0,,,",
    ].join("\n");

    const parsed = parseMessCsv(csv, 2026, 2);

    expect(parsed.members[0]?.totalMealsParsed).toBe(2);
    expect(parsed.warnings.length).toBeGreaterThanOrEqual(2);
  });

  it("round-trips the generated sample template cleanly", () => {
    const sample = generateSampleMessCsv(2026, 12);
    const parsed = parseMessCsv(sample, 2026, 12);

    expect(parsed.members).toHaveLength(3);
    expect(parsed.bazarEntries).toHaveLength(8);
    expect(parsed.warnings).toHaveLength(0);
  });
});
