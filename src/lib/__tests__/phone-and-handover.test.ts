import { describe, expect, it } from "vitest";
import {
  applyManagerHandoverTransition,
  canInitiateManagerTransfer,
  isMatchingTransferRecipient,
  resolveEffectiveUserRole,
} from "@/lib/handover-logic";
import {
  isValidE164Phone,
  maskPhoneNumber,
  normalizePhoneNumber,
} from "@/lib/phone";
import {
  e164PhoneSchema,
  handoverCodeSchema,
  managerTransferInitiateSchema,
  otpCodeSchema,
} from "@/lib/schemas";
import type {
  ManagerTransfer,
  MessMembership,
  MessWorkspace,
  MonthDocument,
} from "@/types/mess";

describe("Phone Normalization & Validation", () => {
  it("normalizes Bangladeshi local formats into strict E.164", () => {
    expect(normalizePhoneNumber("01712345678")).toBe("+8801712345678");
    expect(normalizePhoneNumber("01812-345-678")).toBe("+8801812345678");
    expect(normalizePhoneNumber("019 1234 5678")).toBe("+8801912345678");
    expect(normalizePhoneNumber("8801712345678")).toBe("+8801712345678");
    expect(normalizePhoneNumber("008801712345678")).toBe("+8801712345678");
  });

  it("supports international +<country><number> E.164 inputs", () => {
    expect(normalizePhoneNumber("+1 (415) 555-0199")).toBe("+14155550199");
    expect(normalizePhoneNumber("+44 7911 123456")).toBe("+447911123456");
    expect(isValidE164Phone("+8801712345678")).toBe(true);
    expect(isValidE164Phone("01712345678")).toBe(false);
  });

  it("rejects malformed or short phone inputs", () => {
    expect(normalizePhoneNumber("")).toBeNull();
    expect(normalizePhoneNumber("123")).toBeNull();
    expect(normalizePhoneNumber("01212345678")).toBeNull();
    expect(normalizePhoneNumber("+012345678")).toBeNull();
    expect(normalizePhoneNumber("not-a-phone")).toBeNull();
  });

  it("masks phone numbers cleanly for UI display", () => {
    expect(maskPhoneNumber("+8801712345678")).toBe("+880••••678");
  });
});

describe("Auth & Handover Zod Schemas", () => {
  it("validates and transforms E.164 phone numbers", () => {
    const ok = e164PhoneSchema.safeParse("01712345678");
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data).toBe("+8801712345678");
    }
    expect(e164PhoneSchema.safeParse("1234").success).toBe(false);
  });

  it("validates 6-digit OTP codes and handover codes", () => {
    expect(otpCodeSchema.safeParse("123456").success).toBe(true);
    expect(otpCodeSchema.safeParse("12345").success).toBe(false);
    expect(otpCodeSchema.safeParse("12ab56").success).toBe(false);

    const codeParsed = handoverCodeSchema.safeParse({
      handoverCode: " hm-9xk2p4 ",
    });
    expect(codeParsed.success).toBe(true);
    if (codeParsed.success) {
      expect(codeParsed.data.handoverCode).toBe("HM-9XK2P4");
    }
  });

  it("requires at least one nominee identifier when initiating handover", () => {
    const missing = managerTransferInitiateSchema.safeParse({
      targetUid: null,
      targetEmail: null,
      targetPhone: null,
      targetMemberId: null,
      targetName: "Rafiq",
      targetMonthKey: "2027-01",
    });
    expect(missing.success).toBe(false);

    const valid = managerTransferInitiateSchema.safeParse({
      targetUid: null,
      targetEmail: null,
      targetPhone: "01722222222",
      targetMemberId: "rafiq",
      targetName: "Rafiq",
      targetMonthKey: "2027-01",
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.targetPhone).toBe("+8801722222222");
    }
  });
});

describe("Manager Handover Governance & Single-Manager Invariant", () => {
  const baseMess: MessWorkspace = {
    id: "mess-1",
    name: "Apt 4B Mess",
    currency: "৳",
    managerUid: "uid-sadi",
    managerName: "Sadi",
    inviteCode: "ML-4B2026",
    inviteActive: true,
    lastTransferId: null,
    createdAt: 1000,
    updatedAt: 1000,
  };

  const baseMemberships: MessMembership[] = [
    {
      uid: "uid-sadi",
      role: "manager",
      displayName: "Sadi",
      linkedMemberId: "sadi",
      joinSource: "creator",
      inviteCodeUsed: null,
      joinedAt: 1000,
    },
    {
      uid: "uid-rafiq",
      role: "member",
      displayName: "Rafiq",
      linkedMemberId: "rafiq",
      joinSource: "invite_code",
      inviteCodeUsed: "ML-4B2026",
      joinedAt: 2000,
    },
  ];

  const baseMonths: MonthDocument[] = [
    {
      monthKey: "2026-12",
      year: 2026,
      month: 12,
      label: "December 2026",
      managerUid: "uid-sadi",
      managerName: "Sadi",
      utilityConfig: {
        gasBill: 1400,
        khalaBill: 3500,
        otherBill: 0,
        otherBillLabel: "Other",
        splitMode: "equal",
        activeMemberIds: ["sadi", "rafiq"],
        customShares: {},
      },
      isLocked: false,
      createdAt: 1000,
      updatedAt: 1000,
    },
    {
      monthKey: "2027-01",
      year: 2027,
      month: 1,
      label: "January 2027",
      managerUid: "uid-sadi",
      managerName: "Sadi",
      utilityConfig: {
        gasBill: 0,
        khalaBill: 0,
        otherBill: 0,
        otherBillLabel: "Other",
        splitMode: "equal",
        activeMemberIds: ["sadi", "rafiq"],
        customShares: {},
      },
      isLocked: false,
      createdAt: 2000,
      updatedAt: 2000,
    },
  ];

  const pendingTransfer: ManagerTransfer = {
    id: "tr-1",
    messId: "mess-1",
    messName: "Apt 4B Mess",
    fromUid: "uid-sadi",
    fromName: "Sadi",
    targetUid: "uid-rafiq",
    targetEmail: null,
    targetPhone: null,
    targetMemberId: "rafiq",
    targetName: "Rafiq",
    targetMonthKey: "2027-01",
    handoverCode: "HM-ABCDEF",
    status: "pending",
    acceptedByUid: null,
    createdAt: 3000,
    expiresAt: 10_000,
    acceptedAt: null,
  };

  it("prevents non-managers and self-targeting from initiating handovers", () => {
    expect(
      canInitiateManagerTransfer({
        mess: baseMess,
        actorUid: "uid-rafiq",
        targetUid: "uid-tanvir",
        targetEmail: null,
        targetPhone: null,
        actorEmail: null,
        actorPhone: null,
      }).ok,
    ).toBe(false);

    expect(
      canInitiateManagerTransfer({
        mess: baseMess,
        actorUid: "uid-sadi",
        targetUid: "uid-sadi",
        targetEmail: null,
        targetPhone: null,
        actorEmail: null,
        actorPhone: null,
      }).ok,
    ).toBe(false);

    expect(
      canInitiateManagerTransfer({
        mess: baseMess,
        actorUid: "uid-sadi",
        targetUid: null,
        targetEmail: null,
        targetPhone: "01711111111",
        actorEmail: null,
        actorPhone: "+8801711111111",
      }).ok,
    ).toBe(false);

    expect(
      canInitiateManagerTransfer({
        mess: baseMess,
        actorUid: "uid-sadi",
        targetUid: "uid-rafiq",
        targetEmail: null,
        targetPhone: null,
        actorEmail: null,
        actorPhone: null,
      }).ok,
    ).toBe(true);
  });

  it("matches email recipients only when email is verified, and matches E.164 phones", () => {
    const contactTransfer: ManagerTransfer = {
      ...pendingTransfer,
      targetUid: null,
      targetEmail: "rafiq@example.com",
      targetPhone: "+8801722222222",
    };

    expect(
      isMatchingTransferRecipient(contactTransfer, {
        uid: "uid-rafiq",
        displayName: "Rafiq",
        email: "RAFIQ@example.com",
        emailVerified: false,
        phoneNumber: null,
      }),
    ).toBe(false);

    expect(
      isMatchingTransferRecipient(contactTransfer, {
        uid: "uid-rafiq",
        displayName: "Rafiq",
        email: "RAFIQ@example.com",
        emailVerified: true,
        phoneNumber: null,
      }),
    ).toBe(true);

    expect(
      isMatchingTransferRecipient(contactTransfer, {
        uid: "uid-rafiq",
        displayName: "Rafiq",
        email: null,
        emailVerified: false,
        phoneNumber: "01722222222",
      }),
    ).toBe(true);
  });

  it("atomically demotes previous Manager, promotes nominee, preserves historical months, and blocks replay", () => {
    const result = applyManagerHandoverTransition({
      mess: baseMess,
      memberships: baseMemberships,
      months: baseMonths,
      transfers: [
        pendingTransfer,
        {
          ...pendingTransfer,
          id: "tr-extra",
          handoverCode: "HM-ZZZZZZ",
          targetUid: "uid-other",
        },
      ],
      transferId: "tr-1",
      actor: {
        uid: "uid-rafiq",
        displayName: "Rafiq",
        email: null,
        emailVerified: false,
        phoneNumber: "+8801722222222",
      },
      nowMs: 5000,
    });

    // Single-manager invariant on mess and memberships
    expect(result.mess.managerUid).toBe("uid-rafiq");
    expect(result.mess.lastTransferId).toBe("tr-1");
    const activeManagers = result.memberships.filter((m) => m.role === "manager");
    expect(activeManagers).toHaveLength(1);
    expect(activeManagers[0]?.uid).toBe("uid-rafiq");

    const oldManagerMem = result.memberships.find((m) => m.uid === "uid-sadi");
    expect(oldManagerMem?.role).toBe("member");

    // Previous manager loses role immediately and cannot initiate new transfers
    expect(
      resolveEffectiveUserRole({
        mess: result.mess,
        membership: oldManagerMem ?? null,
        uid: "uid-sadi",
      }),
    ).toBe("member");
    expect(
      resolveEffectiveUserRole({
        mess: result.mess,
        membership: activeManagers[0] ?? null,
        uid: "uid-rafiq",
      }),
    ).toBe("manager");
    expect(
      canInitiateManagerTransfer({
        mess: result.mess,
        actorUid: "uid-sadi",
        targetUid: "uid-sadi",
        targetEmail: null,
        targetPhone: null,
        actorEmail: null,
        actorPhone: null,
      }).ok,
    ).toBe(false);

    // Month attribution: 2026-12 preserves Sadi; 2027-01 switches to Rafiq
    expect(
      result.months.find((m) => m.monthKey === "2026-12")?.managerUid,
    ).toBe("uid-sadi");
    expect(
      result.months.find((m) => m.monthKey === "2027-01")?.managerUid,
    ).toBe("uid-rafiq");

    // Other pending invites are cancelled atomically
    expect(
      result.transfers.find((t) => t.id === "tr-extra")?.status,
    ).toBe("cancelled");

    // Replay / duplicate acceptance is rejected
    expect(() =>
      applyManagerHandoverTransition({
        mess: result.mess,
        memberships: result.memberships,
        months: result.months,
        transfers: result.transfers,
        transferId: "tr-1",
        actor: {
          uid: "uid-sadi",
          displayName: "Sadi",
          email: null,
          emailVerified: false,
          phoneNumber: null,
        },
        nowMs: 6000,
      }),
    ).toThrow(/already been accepted/i);
  });

  it("allows promoting a brand-new user via email/phone transfer and adds them as sole Manager", () => {
    const inviteTransfer: ManagerTransfer = {
      ...pendingTransfer,
      id: "tr-new",
      targetUid: null,
      targetPhone: "+8801999999999",
      targetName: "Tanvir",
      targetMemberId: "tanvir",
    };

    const result = applyManagerHandoverTransition({
      mess: baseMess,
      memberships: baseMemberships,
      months: baseMonths,
      transfers: [inviteTransfer],
      transferId: "tr-new",
      actor: {
        uid: "uid-tanvir-new",
        displayName: "Tanvir",
        email: null,
        emailVerified: false,
        phoneNumber: "+8801999999999",
      },
      nowMs: 4000,
    });

    expect(result.mess.managerUid).toBe("uid-tanvir-new");
    expect(result.memberships.filter((m) => m.role === "manager")).toHaveLength(
      1,
    );
    const added = result.memberships.find((m) => m.uid === "uid-tanvir-new");
    expect(added?.joinSource).toBe("manager_transfer");
    expect(added?.linkedMemberId).toBe("tanvir");
    expect(
      result.memberships.find((m) => m.uid === "uid-sadi")?.role,
    ).toBe("member");
  });

  it("rejects expired handover invitations", () => {
    expect(() =>
      applyManagerHandoverTransition({
        mess: baseMess,
        memberships: baseMemberships,
        months: baseMonths,
        transfers: [pendingTransfer],
        transferId: "tr-1",
        actor: {
          uid: "uid-rafiq",
          displayName: "Rafiq",
          email: null,
          emailVerified: false,
          phoneNumber: null,
        },
        nowMs: 10_001,
      }),
    ).toThrow(/expired/i);
  });
});
