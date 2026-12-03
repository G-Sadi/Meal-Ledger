import {
  formatDateIso,
  getDaysInMonth,
  sanitizeMealCount,
  toMinorUnits,
} from "@/lib/meal-math";
import type {
  ComputedMonthLedger,
  CurrencySymbol,
  MealDaysMap,
  UtilityConfig,
} from "@/types/mess";

export interface ParsedCsvMember {
  displayName: string;
  days: MealDaysMap;
  deposits: Array<{
    installmentLabel: string;
    amount: number;
  }>;
  utilityShareInput: number;
  gasInput: number;
  khalaInput: number;
  otherInput: number;
  totalMealsParsed: number;
}

export interface ParsedCsvBazar {
  day: number;
  dateIso: string;
  amount: number;
  items: string;
  shopperName: string;
}

export interface ParsedMessCsv {
  members: ParsedCsvMember[];
  bazarEntries: ParsedCsvBazar[];
  utilityConfig: UtilityConfig;
  warnings: string[];
  detectedDaysCount: number;
  rawRowCount: number;
}

export function tokenizeCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i] ?? "";
    const next = clean[i + 1] ?? "";

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\r" && next === "\n") {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = "";
      i += 1;
    } else if (ch === "\n" || ch === "\r") {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell !== ""));
}

function parseNumericCell(raw: string | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[৳$₹€£,\s]/g, "").trim();
  if (!cleaned || cleaned === "-") return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return null;
  return num;
}

function parseDayHeader(header: string): number | null {
  const normalized = header.trim().toLowerCase();
  const match = /^(?:day\s*)?0?([1-9]|[12]\d|3[01])$/.exec(normalized);
  if (!match) return null;
  const day = Number(match[1]);
  return day >= 1 && day <= 31 ? day : null;
}

function normalizeLabel(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function parseMessCsv(
  csvText: string,
  year: number,
  month: number,
): ParsedMessCsv {
  const rows = tokenizeCsv(csvText);
  const daysInMonth = getDaysInMonth(year, month);
  const warnings: string[] = [];

  if (rows.length === 0) {
    return {
      members: [],
      bazarEntries: [],
      utilityConfig: {
        gasBill: 0,
        khalaBill: 0,
        otherBill: 0,
        otherBillLabel: "Other",
        splitMode: "equal",
        activeMemberIds: [],
        customShares: {},
      },
      warnings: ["The uploaded CSV file is empty."],
      detectedDaysCount: 0,
      rawRowCount: 0,
    };
  }

  // Locate header row: find row with the highest number of day columns (1..31)
  let headerRowIndex = -1;
  let bestDayMatches = 0;
  let bestHasPersonHeader = false;

  for (let i = 0; i < Math.min(rows.length, 15); i += 1) {
    const r = rows[i] ?? [];
    let dayMatches = 0;
    let hasPersonHeader = false;
    for (const cell of r) {
      if (parseDayHeader(cell) !== null) {
        dayMatches += 1;
      } else {
        const norm = normalizeLabel(cell);
        if (
          norm === "person" ||
          norm === "member" ||
          norm === "name" ||
          norm === "member name"
        ) {
          hasPersonHeader = true;
        }
      }
    }
    const score = dayMatches + (hasPersonHeader ? 2 : 0);
    const bestScore = bestDayMatches + (bestHasPersonHeader ? 2 : 0);
    if (dayMatches > 0 && score > bestScore) {
      bestDayMatches = dayMatches;
      bestHasPersonHeader = hasPersonHeader;
      headerRowIndex = i;
    }
  }

  if (
    headerRowIndex === -1 ||
    bestDayMatches === 0 ||
    (!bestHasPersonHeader && bestDayMatches < 3)
  ) {
    return {
      members: [],
      bazarEntries: [],
      utilityConfig: {
        gasBill: 0,
        khalaBill: 0,
        otherBill: 0,
        otherBillLabel: "Other",
        splitMode: "equal",
        activeMemberIds: [],
        customShares: {},
      },
      warnings: [
        "Could not detect day columns (1..31) in the CSV header row. Please check the sample template format.",
      ],
      detectedDaysCount: 0,
      rawRowCount: rows.length,
    };
  }

  const headerRow = rows[headerRowIndex] ?? [];
  const dayColMap = new Map<number, number>();
  let personCol = 0;
  let mealTypeCol = -1;
  let gasCol = -1;
  let khalaCol = -1;
  let otherCol = -1;
  let billsCol = -1;
  let totalDepositCol = -1;
  const depositCols: Array<{ colIndex: number; label: string }> = [];

  headerRow.forEach((rawHeader, colIdx) => {
    const dayNum = parseDayHeader(rawHeader);
    if (dayNum !== null) {
      dayColMap.set(colIdx, dayNum);
      return;
    }

    const norm = normalizeLabel(rawHeader);
    if (
      norm === "person" ||
      norm === "member" ||
      norm === "name" ||
      norm === "member name"
    ) {
      personCol = colIdx;
    } else if (
      norm === "l d" ||
      norm === "ld" ||
      norm === "meal" ||
      norm === "meal type" ||
      norm === "type"
    ) {
      mealTypeCol = colIdx;
    } else if (norm === "gas" || norm === "gas bill") {
      gasCol = colIdx;
    } else if (
      norm === "khala" ||
      norm === "khala bill" ||
      norm === "cook" ||
      norm === "cook bill"
    ) {
      khalaCol = colIdx;
    } else if (norm === "other" || norm === "other bill" || norm === "others") {
      otherCol = colIdx;
    } else if (norm === "bills" || norm === "utility" || norm === "utilities") {
      billsCol = colIdx;
    } else if (norm === "total deposit" || norm === "total deposits") {
      totalDepositCol = colIdx;
    } else if (
      norm.includes("deposit") ||
      /^(1st|2nd|3rd|\d+th)\s*dep/.test(norm)
    ) {
      depositCols.push({
        colIndex: colIdx,
        label: rawHeader.trim() || `Deposit ${depositCols.length + 1}`,
      });
    }
  });

  if (mealTypeCol === -1) {
    // Fallback: column right after personCol if it holds L/D values
    const candidate = personCol + 1;
    if (!dayColMap.has(candidate)) {
      mealTypeCol = candidate;
    }
  }

  let warnedOutOfRangeDay = false;
  for (const [, dayNum] of dayColMap) {
    if (dayNum > daysInMonth && !warnedOutOfRangeDay) {
      warnings.push(
        `CSV contains day columns beyond ${daysInMonth} days for the selected month; extra days will be ignored.`,
      );
      warnedOutOfRangeDay = true;
    }
  }

  const memberOrder: string[] = [];
  const memberMap = new Map<string, ParsedCsvMember>();
  const dailyBazarAmountByDay = new Map<number, number>();
  const dailyBazarNoteByDay = new Map<number, string>();
  const dailyBazarShopperByDay = new Map<number, string>();

  let currentPersonName = "";

  const ensureMember = (name: string): ParsedCsvMember => {
    const key = name.toLowerCase();
    const existing = memberMap.get(key);
    if (existing) return existing;
    const days: MealDaysMap = {};
    for (let d = 1; d <= daysInMonth; d += 1) {
      days[String(d)] = { l: 0, d: 0 };
    }
    const created: ParsedCsvMember = {
      displayName: name,
      days,
      deposits: [],
      utilityShareInput: 0,
      gasInput: 0,
      khalaInput: 0,
      otherInput: 0,
      totalMealsParsed: 0,
    };
    memberOrder.push(key);
    memberMap.set(key, created);
    return created;
  };

  for (let rIdx = headerRowIndex + 1; rIdx < rows.length; rIdx += 1) {
    const row = rows[rIdx] ?? [];
    const rawPerson = (row[personCol] ?? "").trim();
    const rawType = mealTypeCol >= 0 ? (row[mealTypeCol] ?? "").trim() : "";
    const normPerson = normalizeLabel(rawPerson);
    const normType = normalizeLabel(rawType);

    // Check if this row is a footer/summary/bazar row
    const isBazarCostRow =
      normPerson === "total daily cost" ||
      normPerson === "daily cost" ||
      normPerson === "daily bazar" ||
      normPerson === "bazar" ||
      normPerson === "bazar cost" ||
      normPerson === "total bazar";

    const isBazarNoteRow =
      normPerson === "daily bazar note" ||
      normPerson === "bazar note" ||
      normPerson === "bazar notes" ||
      normPerson === "bazar items" ||
      normPerson === "items" ||
      normPerson === "notes";

    const isShopperRow =
      normPerson === "shopper" ||
      normPerson === "bazar shopper" ||
      normPerson === "buyer";

    const isAggregateMealFooter =
      normPerson === "total lunch" ||
      normPerson === "total dinner" ||
      normPerson === "total meal" ||
      normPerson === "total meals" ||
      normPerson === "meal rate" ||
      normPerson === "totals";

    if (isBazarCostRow) {
      currentPersonName = "";
      for (const [colIdx, dayNum] of dayColMap) {
        if (dayNum > daysInMonth) continue;
        const val = parseNumericCell(row[colIdx]);
        if (val !== null && val > 0) {
          dailyBazarAmountByDay.set(
            dayNum,
            Number(((dailyBazarAmountByDay.get(dayNum) ?? 0) + val).toFixed(2)),
          );
        }
      }
      continue;
    }

    if (isBazarNoteRow) {
      currentPersonName = "";
      for (const [colIdx, dayNum] of dayColMap) {
        if (dayNum > daysInMonth) continue;
        const note = (row[colIdx] ?? "").trim();
        if (note) {
          dailyBazarNoteByDay.set(dayNum, note);
        }
      }
      continue;
    }

    if (isShopperRow) {
      currentPersonName = "";
      for (const [colIdx, dayNum] of dayColMap) {
        if (dayNum > daysInMonth) continue;
        const shopper = (row[colIdx] ?? "").trim();
        if (shopper) {
          dailyBazarShopperByDay.set(dayNum, shopper);
        }
      }
      continue;
    }

    if (isAggregateMealFooter) {
      currentPersonName = "";
      continue;
    }

    // Determine if this row belongs to a member's L or D
    if (rawPerson) {
      currentPersonName = rawPerson;
    }
    if (!currentPersonName) {
      continue;
    }

    let slotType: "l" | "d" | null = null;
    if (normType === "l" || normType === "lunch") {
      slotType = "l";
    } else if (normType === "d" || normType === "dinner") {
      slotType = "d";
    } else if (!rawType && rawPerson) {
      // Single-row fallback without L/D column
      slotType = "l";
    }

    if (!slotType) {
      continue;
    }

    const member = ensureMember(currentPersonName);

    for (const [colIdx, dayNum] of dayColMap) {
      if (dayNum > daysInMonth) continue;
      const cellStr = (row[colIdx] ?? "").trim();
      if (!cellStr) continue;
      const parsed = parseNumericCell(cellStr);
      if (parsed === null || parsed < 0 || !Number.isInteger(parsed)) {
        warnings.push(
          `Row ${rIdx + 1} (${member.displayName}, Day ${dayNum}): non-integer value "${cellStr}" treated as 0.`,
        );
        continue;
      }
      const cleanCount = sanitizeMealCount(parsed);
      const daySlot = member.days[String(dayNum)] ?? { l: 0, d: 0 };
      daySlot[slotType] = cleanCount;
      member.days[String(dayNum)] = daySlot;
      member.totalMealsParsed += cleanCount;
    }

    // Extract deposits & utilities on first row (or whenever present and not yet captured)
    for (const depCol of depositCols) {
      const amount = parseNumericCell(row[depCol.colIndex]);
      if (amount !== null && amount > 0) {
        const alreadyHas = member.deposits.some(
          (d) => d.installmentLabel === depCol.label,
        );
        if (!alreadyHas) {
          member.deposits.push({
            installmentLabel: depCol.label,
            amount: Number(amount.toFixed(2)),
          });
        }
      }
    }

    if (totalDepositCol >= 0) {
      const csvTotalDep = parseNumericCell(row[totalDepositCol]);
      const summedDep = member.deposits.reduce((sum, d) => sum + d.amount, 0);
      if (
        csvTotalDep !== null &&
        depositCols.length > 0 &&
        slotType === "l" &&
        Math.abs(toMinorUnits(csvTotalDep) - toMinorUnits(summedDep)) > 1
      ) {
        warnings.push(
          `${member.displayName}: spreadsheet Total Deposit (${csvTotalDep}) differs from installment sum (${summedDep}). Dynamic installment sum will be used.`,
        );
      } else if (csvTotalDep !== null && csvTotalDep > 0 && depositCols.length === 0 && member.deposits.length === 0) {
        member.deposits.push({
          installmentLabel: "1st Deposit",
          amount: Number(csvTotalDep.toFixed(2)),
        });
      }
    }

    const gasVal = gasCol >= 0 ? parseNumericCell(row[gasCol]) : null;
    const khalaVal = khalaCol >= 0 ? parseNumericCell(row[khalaCol]) : null;
    const otherVal = otherCol >= 0 ? parseNumericCell(row[otherCol]) : null;
    const billsVal = billsCol >= 0 ? parseNumericCell(row[billsCol]) : null;

    if (gasVal !== null && gasVal > 0 && member.gasInput === 0) {
      member.gasInput = Number(gasVal.toFixed(2));
    }
    if (khalaVal !== null && khalaVal > 0 && member.khalaInput === 0) {
      member.khalaInput = Number(khalaVal.toFixed(2));
    }
    if (otherVal !== null && otherVal > 0 && member.otherInput === 0) {
      member.otherInput = Number(otherVal.toFixed(2));
    }
    if (
      billsVal !== null &&
      billsVal > 0 &&
      gasCol === -1 &&
      khalaCol === -1 &&
      otherCol === -1 &&
      member.otherInput === 0
    ) {
      member.otherInput = Number(billsVal.toFixed(2));
    }

    member.utilityShareInput = Number(
      (member.gasInput + member.khalaInput + member.otherInput).toFixed(2),
    );
  }

  const members = memberOrder
    .map((key) => memberMap.get(key))
    .filter((m): m is ParsedCsvMember => Boolean(m));

  const bazarEntries: ParsedCsvBazar[] = [];
  for (let day = 1; day <= daysInMonth; day += 1) {
    const amount = dailyBazarAmountByDay.get(day);
    if (amount !== undefined && amount > 0) {
      bazarEntries.push({
        day,
        dateIso: formatDateIso(year, month, day),
        amount,
        items: dailyBazarNoteByDay.get(day) ?? `Day ${day} Bazar`,
        shopperName: dailyBazarShopperByDay.get(day) ?? "Mess Manager",
      });
    }
  }

  // Derive UtilityConfig cleanly from parsed member utility inputs
  const totalGas = Number(
    members.reduce((sum, m) => sum + m.gasInput, 0).toFixed(2),
  );
  const totalKhala = Number(
    members.reduce((sum, m) => sum + m.khalaInput, 0).toFixed(2),
  );
  const totalOther = Number(
    members.reduce((sum, m) => sum + m.otherInput, 0).toFixed(2),
  );

  const nonZeroShares = members
    .map((m) => toMinorUnits(m.utilityShareInput))
    .filter((v) => v > 0);
  const allEqualUtility =
    nonZeroShares.length === members.length &&
    nonZeroShares.every((v) => v === nonZeroShares[0]);

  const customShares: Record<string, number> = {};
  for (const m of members) {
    customShares[m.displayName] = m.utilityShareInput;
  }

  const utilityConfig: UtilityConfig = {
    gasBill: totalGas,
    khalaBill: totalKhala,
    otherBill: totalOther,
    otherBillLabel: "Other Bills",
    splitMode:
      totalGas + totalKhala + totalOther === 0 || allEqualUtility
        ? "equal"
        : "custom",
    activeMemberIds: [],
    customShares,
  };

  return {
    members,
    bazarEntries,
    utilityConfig,
    warnings,
    detectedDaysCount: Math.min(dayColMap.size, daysInMonth),
    rawRowCount: rows.length,
  };
}

export function generateSampleMessCsv(year: number, month: number): string {
  const daysInMonth = getDaysInMonth(year, month);
  const dayHeaders = Array.from({ length: daysInMonth }, (_, i) => String(i + 1));
  const header = [
    "Person",
    "L/D",
    ...dayHeaders,
    "Gas Bill",
    "Khala Bill",
    "1st Deposit",
    "2nd Deposit",
    "3rd Deposit",
  ];

  const makeRow = (
    person: string,
    type: string,
    values: Array<string | number>,
    extra: Array<string | number> = [],
  ) => [person, type, ...values, ...extra].map(escapeCsvField).join(",");

  const sadiL = dayHeaders.map((_, idx) => (idx % 5 === 3 ? 0 : 1));
  const sadiD = dayHeaders.map((_, idx) => (idx === 17 ? 2 : 1));
  const rafiqL = dayHeaders.map((_, idx) => (idx % 4 === 2 ? 0 : 1));
  const rafiqD = dayHeaders.map(() => 1);
  const tanvirL = dayHeaders.map(() => 1);
  const tanvirD = dayHeaders.map((_, idx) => (idx % 6 === 0 ? 0 : 1));

  const dailyBazar = dayHeaders.map((_, idx) =>
    idx < 8 ? [465, 320, 540, 290, 610, 380, 495, 420][idx] ?? 0 : 0,
  );
  const dailyNotes = dayHeaders.map((_, idx) =>
    idx < 8
      ? [
          "biriyani, dim",
          "rui fish, lau, green chili",
          "beef, potato, onion",
          "dal, egg, spinach",
          "chicken roast, polao rice",
          "pangas fish, begun",
          "khichuri, dim, salad",
          "mutton curry, spices",
        ][idx] ?? ""
      : "",
  );

  return [
    header.map(escapeCsvField).join(","),
    makeRow("Sadi", "L", sadiL, [200, 500, 1500, 1000, 0]),
    makeRow("", "D", sadiD, ["", "", "", "", ""]),
    makeRow("Rafiq", "L", rafiqL, [200, 500, 1000, 1000, 500]),
    makeRow("", "D", rafiqD, ["", "", "", "", ""]),
    makeRow("Tanvir", "L", tanvirL, [200, 500, 1500, 500, 0]),
    makeRow("", "D", tanvirD, ["", "", "", "", ""]),
    makeRow("Total Daily Cost", "", dailyBazar),
    makeRow("Daily Bazar Note", "", dailyNotes),
  ].join("\n");
}

function escapeCsvField(value: string | number): string {
  const str = String(value ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatLedgerCsvSummary(
  ledger: ComputedMonthLedger,
  currency: CurrencySymbol,
): string {
  return `Month: ${ledger.monthKey} | Total Meals: ${ledger.totalMeals} | Meal Rate: ${currency}${ledger.mealRate.toFixed(2)}`;
}
