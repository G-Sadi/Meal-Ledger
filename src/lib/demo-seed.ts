import { formatDateIso, formatMonthLabel, getDaysInMonth } from "@/lib/meal-math";
import type {
  AuditLogEntry,
  BazarEntry,
  ContactDirectoryEntry,
  DepositEntry,
  EmailInvite,
  ManagerTransfer,
  MealDaysMap,
  MessMembership,
  MessWorkspace,
  MonthDocument,
  PhoneInvite,
  RosterMember,
} from "@/types/mess";

export interface DemoStoreState {
  mess: MessWorkspace;
  memberships: MessMembership[];
  members: RosterMember[];
  demoContacts: ContactDirectoryEntry[];
  emailInvites: EmailInvite[];
  phoneInvites: PhoneInvite[];
  managerTransfers: ManagerTransfer[];
  months: MonthDocument[];
  mealsByMonth: Record<string, Record<string, MealDaysMap>>;
  bazarByMonth: Record<string, BazarEntry[]>;
  depositsByMonth: Record<string, DepositEntry[]>;
  logsByMonth: Record<string, AuditLogEntry[]>;
}

const NOW = Date.UTC(2026, 11, 4, 10, 0, 0);

function buildDaysMap(
  daysInMonth: number,
  pattern: (day: number) => { l: number; d: number },
): MealDaysMap {
  const map: MealDaysMap = {};
  for (let day = 1; day <= daysInMonth; day += 1) {
    map[String(day)] = pattern(day);
  }
  return map;
}

export function createInitialDemoState(): DemoStoreState {
  const members: RosterMember[] = [
    {
      id: "sadi",
      displayName: "Sadi",
      avatarColor: "emerald",
      status: "active",
      sortOrder: 0,
      createdAt: NOW - 86400_000 * 40,
      updatedAt: NOW,
    },
    {
      id: "rafiq",
      displayName: "Rafiq",
      avatarColor: "indigo",
      status: "active",
      sortOrder: 1,
      createdAt: NOW - 86400_000 * 40,
      updatedAt: NOW,
    },
    {
      id: "tanvir",
      displayName: "Tanvir",
      avatarColor: "amber",
      status: "active",
      sortOrder: 2,
      createdAt: NOW - 86400_000 * 40,
      updatedAt: NOW,
    },
    {
      id: "nabil",
      displayName: "Nabil",
      avatarColor: "sky",
      status: "active",
      sortOrder: 3,
      createdAt: NOW - 86400_000 * 40,
      updatedAt: NOW,
    },
    {
      id: "fahim",
      displayName: "Fahim",
      avatarColor: "rose",
      status: "active",
      sortOrder: 4,
      createdAt: NOW - 86400_000 * 40,
      updatedAt: NOW,
    },
    {
      id: "arif",
      displayName: "Arif",
      avatarColor: "violet",
      status: "active",
      sortOrder: 5,
      createdAt: NOW - 86400_000 * 40,
      updatedAt: NOW,
    },
    {
      id: "mehedi",
      displayName: "Mehedi",
      avatarColor: "emerald",
      status: "active",
      sortOrder: 6,
      createdAt: NOW - 86400_000 * 40,
      updatedAt: NOW,
    },
  ];

  const mess: MessWorkspace = {
    id: "demo-mess-dhaka-4b",
    name: "GreenView Mess • Apt 4B",
    currency: "৳",
    managerUid: "demo-manager-uid",
    managerName: "Sadi (Manager)",
    inviteCode: "ML-4B2026",
    inviteActive: true,
    createdAt: NOW - 86400_000 * 45,
    updatedAt: NOW,
  };

  const memberships: MessMembership[] = [
    {
      uid: "demo-manager-uid",
      role: "manager",
      displayName: "Sadi (Manager)",
      linkedMemberId: "sadi",
      joinSource: "creator",
      inviteCodeUsed: null,
      joinedAt: NOW - 86400_000 * 45,
    },
    {
      uid: "demo-member-uid",
      role: "member",
      displayName: "Rafiq (Member)",
      linkedMemberId: "rafiq",
      joinSource: "invite_code",
      inviteCodeUsed: "ML-4B2026",
      joinedAt: NOW - 86400_000 * 42,
    },
  ];

  const decDays = getDaysInMonth(2026, 12);
  const novDays = getDaysInMonth(2026, 11);

  const months: MonthDocument[] = [
    {
      monthKey: "2026-12",
      year: 2026,
      month: 12,
      label: formatMonthLabel(2026, 12),
      managerUid: "demo-manager-uid",
      managerName: "Sadi (Manager)",
      utilityConfig: {
        gasBill: 1400,
        khalaBill: 3500,
        otherBill: 700,
        otherBillLabel: "Wi-Fi & Water",
        splitMode: "equal",
        activeMemberIds: members.map((m) => m.id),
        customShares: {},
      },
      isLocked: false,
      createdAt: NOW - 86400_000 * 4,
      updatedAt: NOW,
    },
    {
      monthKey: "2026-11",
      year: 2026,
      month: 11,
      label: formatMonthLabel(2026, 11),
      managerUid: "demo-manager-uid",
      managerName: "Sadi (Manager)",
      utilityConfig: {
        gasBill: 1400,
        khalaBill: 3500,
        otherBill: 560,
        otherBillLabel: "Drinking Water",
        splitMode: "equal",
        activeMemberIds: members.map((m) => m.id),
        customShares: {},
      },
      isLocked: true,
      createdAt: NOW - 86400_000 * 35,
      updatedAt: NOW - 86400_000 * 5,
    },
  ];

  // December 2026 (Days 1..4 populated + guest meals, Days 5..31 ready for live inline edits)
  const decMeals: Record<string, MealDaysMap> = {
    sadi: buildDaysMap(decDays, (d) =>
      d > 4
        ? { l: 0, d: 0 }
        : d === 4
          ? { l: 2, d: 1 } // guest lunch today
          : { l: 1, d: 1 },
    ),
    rafiq: buildDaysMap(decDays, (d) =>
      d > 4
        ? { l: 0, d: 0 }
        : d === 2
          ? { l: 0, d: 1 }
          : { l: 1, d: 1 },
    ),
    tanvir: buildDaysMap(decDays, (d) =>
      d > 4
        ? { l: 0, d: 0 }
        : d === 3
          ? { l: 1, d: 2 } // guest dinner
          : { l: 1, d: 1 },
    ),
    nabil: buildDaysMap(decDays, (d) =>
      d > 4
        ? { l: 0, d: 0 }
        : d === 1
          ? { l: 1, d: 0 }
          : { l: 1, d: 1 },
    ),
    fahim: buildDaysMap(decDays, (d) =>
      d > 4
        ? { l: 0, d: 0 }
        : d === 4
          ? { l: 0, d: 1 }
          : { l: 1, d: 1 },
    ),
    arif: buildDaysMap(decDays, (d) =>
      d > 4
        ? { l: 0, d: 0 }
        : d === 2
          ? { l: 1, d: 0 }
          : { l: 1, d: 1 },
    ),
    mehedi: buildDaysMap(decDays, (d) =>
      d > 4 ? { l: 0, d: 0 } : { l: 1, d: d === 3 ? 0 : 1 },
    ),
  };

  const decBazar: BazarEntry[] = [
    {
      id: "dec-b1",
      monthKey: "2026-12",
      day: 1,
      dateIso: formatDateIso(2026, 12, 1),
      amount: 640,
      items: "Miniket rice, soybean oil, lentil, salt & onion",
      shopperMemberId: "sadi",
      shopperName: "Sadi",
      createdByUid: "demo-manager-uid",
      createdAt: NOW - 86400_000 * 3,
      updatedAt: NOW - 86400_000 * 3,
    },
    {
      id: "dec-b2",
      monthKey: "2026-12",
      day: 2,
      dateIso: formatDateIso(2026, 12, 2),
      amount: 515,
      items: "Rui fish, lau, green chili, coriander",
      shopperMemberId: "rafiq",
      shopperName: "Rafiq",
      createdByUid: "demo-manager-uid",
      createdAt: NOW - 86400_000 * 2,
      updatedAt: NOW - 86400_000 * 2,
    },
    {
      id: "dec-b3",
      monthKey: "2026-12",
      day: 3,
      dateIso: formatDateIso(2026, 12, 3),
      amount: 720,
      items: "Biriyani, dim, polao chal & ghee",
      shopperMemberId: "tanvir",
      shopperName: "Tanvir",
      createdByUid: "demo-manager-uid",
      createdAt: NOW - 86400_000 * 1,
      updatedAt: NOW - 86400_000 * 1,
    },
    {
      id: "dec-b4",
      monthKey: "2026-12",
      day: 4,
      dateIso: formatDateIso(2026, 12, 4),
      amount: 495,
      items: "Sonali chicken, potatoes, ginger-garlic paste",
      shopperMemberId: "nabil",
      shopperName: "Nabil",
      createdByUid: "demo-manager-uid",
      createdAt: NOW - 3600_000 * 4,
      updatedAt: NOW - 3600_000 * 4,
    },
  ];

  const decDeposits: DepositEntry[] = [
    {
      id: "dec-d1",
      monthKey: "2026-12",
      memberId: "sadi",
      installmentLabel: "1st Deposit",
      amount: 1500,
      day: 1,
      note: "bKash transfer",
      createdByUid: "demo-manager-uid",
      createdAt: NOW - 86400_000 * 3,
      updatedAt: NOW - 86400_000 * 3,
    },
    {
      id: "dec-d2",
      monthKey: "2026-12",
      memberId: "rafiq",
      installmentLabel: "1st Deposit",
      amount: 1500,
      day: 1,
      note: "Cash to manager",
      createdByUid: "demo-manager-uid",
      createdAt: NOW - 86400_000 * 3,
      updatedAt: NOW - 86400_000 * 3,
    },
    {
      id: "dec-d3",
      monthKey: "2026-12",
      memberId: "tanvir",
      installmentLabel: "1st Deposit",
      amount: 1200,
      day: 2,
      note: "Nagad",
      createdByUid: "demo-manager-uid",
      createdAt: NOW - 86400_000 * 2,
      updatedAt: NOW - 86400_000 * 2,
    },
    {
      id: "dec-d4",
      monthKey: "2026-12",
      memberId: "nabil",
      installmentLabel: "1st Deposit",
      amount: 1000,
      day: 2,
      note: "Cash",
      createdByUid: "demo-manager-uid",
      createdAt: NOW - 86400_000 * 2,
      updatedAt: NOW - 86400_000 * 2,
    },
    {
      id: "dec-d5",
      monthKey: "2026-12",
      memberId: "fahim",
      installmentLabel: "1st Deposit",
      amount: 800,
      day: 3,
      note: "Partial 1st installment",
      createdByUid: "demo-manager-uid",
      createdAt: NOW - 86400_000 * 1,
      updatedAt: NOW - 86400_000 * 1,
    },
    {
      id: "dec-d6",
      monthKey: "2026-12",
      memberId: "arif",
      installmentLabel: "1st Deposit",
      amount: 1400,
      day: 1,
      note: "bKash",
      createdByUid: "demo-manager-uid",
      createdAt: NOW - 86400_000 * 3,
      updatedAt: NOW - 86400_000 * 3,
    },
    {
      id: "dec-d7",
      monthKey: "2026-12",
      memberId: "mehedi",
      installmentLabel: "1st Deposit",
      amount: 1100,
      day: 2,
      note: "Cash",
      createdByUid: "demo-manager-uid",
      createdAt: NOW - 86400_000 * 2,
      updatedAt: NOW - 86400_000 * 2,
    },
  ];

  const decLogs: AuditLogEntry[] = [
    {
      id: "dec-log-1",
      monthKey: "2026-12",
      action: "bazar_added",
      summary: "Added Bazar ৳495.00: Sonali chicken, potatoes, ginger-garlic paste (Nabil)",
      actorUid: "demo-manager-uid",
      actorName: "Sadi (Manager)",
      createdAt: NOW - 3600_000 * 4,
    },
    {
      id: "dec-log-2",
      monthKey: "2026-12",
      action: "meal_updated",
      summary: "Updated Sadi's Day 4 Lunch: 1 → 2 (guest meal)",
      actorUid: "demo-manager-uid",
      actorName: "Sadi (Manager)",
      createdAt: NOW - 3600_000 * 5,
    },
    {
      id: "dec-log-3",
      monthKey: "2026-12",
      action: "deposit_added",
      summary: "Recorded 1st Deposit ৳800.00 for Fahim (Partial 1st installment)",
      actorUid: "demo-manager-uid",
      actorName: "Sadi (Manager)",
      createdAt: NOW - 86400_000 * 1,
    },
    {
      id: "dec-log-4",
      monthKey: "2026-12",
      action: "bazar_added",
      summary: "Added Bazar ৳720.00: Biriyani, dim, polao chal & ghee (Tanvir)",
      actorUid: "demo-manager-uid",
      actorName: "Sadi (Manager)",
      createdAt: NOW - 86400_000 * 1 - 1800_000,
    },
  ];

  // November 2026 complete 30-day historical month
  const novMeals: Record<string, MealDaysMap> = {
    sadi: buildDaysMap(novDays, (d) => ({
      l: d % 7 === 5 ? 0 : 1,
      d: d === 18 ? 2 : 1,
    })),
    rafiq: buildDaysMap(novDays, (d) => ({
      l: d % 6 === 0 ? 0 : 1,
      d: d % 9 === 0 ? 0 : 1,
    })),
    tanvir: buildDaysMap(novDays, (d) => ({
      l: 1,
      d: d % 5 === 0 ? 0 : 1,
    })),
    nabil: buildDaysMap(novDays, (d) => ({
      l: d % 4 === 0 ? 0 : 1,
      d: 1,
    })),
    fahim: buildDaysMap(novDays, (d) => ({
      l: d % 8 === 0 ? 0 : 1,
      d: d % 7 === 0 ? 0 : 1,
    })),
    arif: buildDaysMap(novDays, (d) => ({
      l: d % 5 === 1 ? 0 : 1,
      d: d % 10 === 0 ? 0 : 1,
    })),
    mehedi: buildDaysMap(novDays, (d) => ({
      l: 1,
      d: d % 6 === 2 ? 0 : 1,
    })),
  };

  const novItemSets = [
    "Rui fish, lau, green chili",
    "Chicken curry, potatoes, lentil",
    "Biriyani, dim & salad",
    "Pangash fish, begun, onion",
    "Beef bhuna, rice, spices",
    "Egg curry, spinach, dal",
    "Khichuri, roasted chicken",
    "Tilapia, cabbage, tomatoes",
  ];

  const novBazar: BazarEntry[] = Array.from({ length: novDays }, (_, idx) => {
    const day = idx + 1;
    const member = members[idx % members.length] ?? members[0]!;
    const amount = 420 + ((idx * 73) % 290);
    return {
      id: `nov-b${day}`,
      monthKey: "2026-11",
      day,
      dateIso: formatDateIso(2026, 11, day),
      amount,
      items: novItemSets[idx % novItemSets.length] ?? "Daily bazar",
      shopperMemberId: member.id,
      shopperName: member.displayName,
      createdByUid: "demo-manager-uid",
      createdAt: NOW - 86400_000 * (35 - day),
      updatedAt: NOW - 86400_000 * (35 - day),
    };
  });

  const novDeposits: DepositEntry[] = members.flatMap((member, idx) => [
    {
      id: `nov-d1-${member.id}`,
      monthKey: "2026-11",
      memberId: member.id,
      installmentLabel: "1st Deposit",
      amount: 1500,
      day: 2,
      note: "Opening deposit",
      createdByUid: "demo-manager-uid",
      createdAt: NOW - 86400_000 * 33,
      updatedAt: NOW - 86400_000 * 33,
    },
    {
      id: `nov-d2-${member.id}`,
      monthKey: "2026-11",
      memberId: member.id,
      installmentLabel: "2nd Deposit",
      amount: idx % 2 === 0 ? 1800 : 1300,
      day: 16,
      note: "Mid-month deposit",
      createdByUid: "demo-manager-uid",
      createdAt: NOW - 86400_000 * 19,
      updatedAt: NOW - 86400_000 * 19,
    },
  ]);

  const novLogs: AuditLogEntry[] = [
    {
      id: "nov-log-1",
      monthKey: "2026-11",
      action: "month_created",
      summary: "Closed November 2026 final monthly statement",
      actorUid: "demo-manager-uid",
      actorName: "Sadi (Manager)",
      createdAt: NOW - 86400_000 * 5,
    },
  ];

  const demoContacts: ContactDirectoryEntry[] = [
    {
      contactKey: "email:sadi@messledger.demo",
      uid: "demo-manager-uid",
      displayName: "Sadi",
      contactType: "email",
      activeMessId: "demo-mess-dhaka-4b",
      updatedAt: NOW,
    },
    {
      contactKey: "phone:+8801711111111",
      uid: "demo-manager-uid",
      displayName: "Sadi",
      contactType: "phone",
      activeMessId: "demo-mess-dhaka-4b",
      updatedAt: NOW,
    },
    {
      contactKey: "email:rafiq@messledger.demo",
      uid: "demo-member-uid",
      displayName: "Rafiq",
      contactType: "email",
      activeMessId: "demo-mess-dhaka-4b",
      updatedAt: NOW,
    },
    {
      contactKey: "phone:+8801722222222",
      uid: "demo-member-uid",
      displayName: "Rafiq",
      contactType: "phone",
      activeMessId: "demo-mess-dhaka-4b",
      updatedAt: NOW,
    },
    {
      contactKey: "email:tariq@messledger.demo",
      uid: "demo-tariq-uid",
      displayName: "Tariq",
      contactType: "email",
      activeMessId: null,
      updatedAt: NOW,
    },
    {
      contactKey: "phone:+8801733333333",
      uid: "demo-tariq-uid",
      displayName: "Tariq",
      contactType: "phone",
      activeMessId: null,
      updatedAt: NOW,
    },
    {
      contactKey: "email:hasan@messledger.demo",
      uid: "demo-hasan-uid",
      displayName: "Hasan",
      contactType: "email",
      activeMessId: "demo-other-mess-99",
      updatedAt: NOW,
    },
    {
      contactKey: "phone:+8801744444444",
      uid: "demo-hasan-uid",
      displayName: "Hasan",
      contactType: "phone",
      activeMessId: "demo-other-mess-99",
      updatedAt: NOW,
    },
  ];

  return {
    mess,
    memberships,
    members,
    demoContacts,
    emailInvites: [],
    phoneInvites: [],
    managerTransfers: [],
    months,
    mealsByMonth: {
      "2026-12": decMeals,
      "2026-11": novMeals,
    },
    bazarByMonth: {
      "2026-12": decBazar,
      "2026-11": novBazar,
    },
    depositsByMonth: {
      "2026-12": decDeposits,
      "2026-11": novDeposits,
    },
    logsByMonth: {
      "2026-12": decLogs,
      "2026-11": novLogs,
    },
  };
}
