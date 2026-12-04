import { describe, expect, it } from "vitest";
import {
  buildUserContactKeys,
  parseContactLookupInput,
} from "@/lib/contact-directory";
import {
  assertUserNotInMess,
  canAddRegisteredUserToMess,
  canLeaveMess,
  canRemoveMessMember,
} from "@/lib/mess-lock";
import { contactInputSchema } from "@/lib/schemas";
import { createInitialDemoState } from "@/lib/demo-seed";
import type {
  ContactDirectoryEntry,
  MessMembership,
  MessWorkspace,
} from "@/types/mess";

describe("contactDirectory normalization & key builders", () => {
  it("parses and normalizes email and Bangladeshi / international phones", () => {
    expect(parseContactLookupInput("  Rafiq@Example.COM  ")).toEqual({
      contactKey: "email:rafiq@example.com",
      contactType: "email",
      normalizedValue: "rafiq@example.com",
    });

    expect(parseContactLookupInput("01712-345-678")).toEqual({
      contactKey: "phone:+8801712345678",
      contactType: "phone",
      normalizedValue: "+8801712345678",
    });

    expect(parseContactLookupInput("+1 (415) 555-0199")).toEqual({
      contactKey: "phone:+14155550199",
      contactType: "phone",
      normalizedValue: "+14155550199",
    });

    expect(parseContactLookupInput("invalid")).toBeNull();
  });

  it("builds unique contactDirectory keys for user profiles", () => {
    const keys = buildUserContactKeys({
      email: "Sadi@Example.COM",
      phoneNumber: "01711111111",
    });
    expect(keys.map((k) => k.contactKey)).toEqual([
      "email:sadi@example.com",
      "phone:+8801711111111",
    ]);
  });
});

describe("Strict One-Mess-Per-User lock & member removal guards", () => {
  const activeMess: Pick<MessWorkspace, "managerUid"> = {
    managerUid: "uid-manager",
  };

  const memberships: MessMembership[] = [
    {
      uid: "uid-manager",
      role: "manager",
      displayName: "Sadi",
      linkedMemberId: "sadi",
      joinSource: "creator",
      inviteCodeUsed: null,
      joinedAt: 1000,
    },
    {
      uid: "uid-member",
      role: "member",
      displayName: "Rafiq",
      linkedMemberId: "rafiq",
      joinSource: "invite_code",
      inviteCodeUsed: "ML-123456",
      joinedAt: 2000,
    },
  ];

  it("blocks both Manager and Member from creating or joining another Mess while active", () => {
    const blocked = assertUserNotInMess({
      activeMessId: "mess-raw-palace",
      activeMessName: "RAW Palace",
      actionLabel: "creating a new Mess",
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.reason).toContain("RAW Palace");
      expect(blocked.reason).toContain("Leave or be removed");
    }

    // Allowed once removed / left (activeMessId === null)
    const unlocked = assertUserNotInMess({
      activeMessId: null,
      actionLabel: "creating a new Mess",
    });
    expect(unlocked.ok).toBe(true);
  });

  it("blocks adding registered users who are already in another Mess, and allows available users", () => {
    const availableUser: ContactDirectoryEntry = {
      contactKey: "email:tanvir@example.com",
      uid: "uid-tanvir",
      displayName: "Tanvir",
      contactType: "email",
      activeMessId: null,
      updatedAt: 1000,
    };
    expect(canAddRegisteredUserToMess(availableUser, "mess-raw").ok).toBe(true);

    const busyUser: ContactDirectoryEntry = {
      ...availableUser,
      activeMessId: "mess-greenview",
    };
    const res = canAddRegisteredUserToMess(busyUser, "mess-raw");
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toContain("already active in another Mess");
    }

    const sameMessUser: ContactDirectoryEntry = {
      ...availableUser,
      activeMessId: "mess-raw",
    };
    const sameRes = canAddRegisteredUserToMess(sameMessUser, "mess-raw");
    expect(sameRes.ok).toBe(false);
    if (!sameRes.ok) {
      expect(sameRes.reason).toContain("already an active member of this Mess");
    }
  });

  it("prevents removing the active Manager, allows removing non-manager members, and allows members to leave", () => {
    const removeSelfManager = canRemoveMessMember({
      mess: activeMess,
      targetMemberId: "sadi",
      memberships,
    });
    expect(removeSelfManager.ok).toBe(false);

    const removeRafiq = canRemoveMessMember({
      mess: activeMess,
      targetMemberId: "rafiq",
      memberships,
    });
    expect(removeRafiq.ok).toBe(true);
    if (removeRafiq.ok) {
      expect(removeRafiq.linkedMembership?.uid).toBe("uid-member");
    }

    const removeUnclaimed = canRemoveMessMember({
      mess: activeMess,
      targetMemberId: "tanvir",
      memberships,
    });
    expect(removeUnclaimed.ok).toBe(true);
    if (removeUnclaimed.ok) {
      expect(removeUnclaimed.linkedMembership).toBeNull();
    }

    expect(canLeaveMess({ mess: activeMess, actorUid: "uid-manager" }).ok).toBe(
      false,
    );
    expect(canLeaveMess({ mess: activeMess, actorUid: "uid-member" }).ok).toBe(
      true,
    );
  });

  it("validates contactInputSchema and seeds Demo directory availability states", () => {
    expect(contactInputSchema.safeParse({ contact: "ab" }).success).toBe(false);
    expect(
      contactInputSchema.safeParse({ contact: "tariq@messledger.demo" }).success,
    ).toBe(true);

    const demo = createInitialDemoState();
    const tariq = demo.demoContacts.find(
      (c) => c.contactKey === "email:tariq@messledger.demo",
    );
    const hasan = demo.demoContacts.find(
      (c) => c.contactKey === "email:hasan@messledger.demo",
    );
    expect(tariq?.activeMessId).toBeNull();
    expect(canAddRegisteredUserToMess(tariq!, demo.mess.id).ok).toBe(true);
    expect(hasan?.activeMessId).toBe("demo-other-mess-99");
    expect(canAddRegisteredUserToMess(hasan!, demo.mess.id).ok).toBe(false);
  });
});
