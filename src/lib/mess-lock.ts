import type {
  ContactDirectoryEntry,
  MessMembership,
  MessWorkspace,
} from "@/types/mess";

export function assertUserNotInMess(params: {
  activeMessId: string | null;
  activeMessName?: string | null;
  actionLabel: string;
}): { ok: true } | { ok: false; reason: string } {
  if (params.activeMessId) {
    const groupLabel = params.activeMessName
      ? `"${params.activeMessName}"`
      : "another Mess";
    return {
      ok: false,
      reason: `You are currently active in ${groupLabel}. Leave or be removed from your current group before ${params.actionLabel}.`,
    };
  }
  return { ok: true };
}

export function canAddRegisteredUserToMess(
  entry: Pick<ContactDirectoryEntry, "uid" | "displayName" | "activeMessId">,
  currentMessId?: string | null,
): { ok: true } | { ok: false; reason: string } {
  if (!entry.activeMessId) {
    return { ok: true };
  }
  if (currentMessId && entry.activeMessId === currentMessId) {
    return {
      ok: false,
      reason: `${entry.displayName} is already an active member of this Mess.`,
    };
  }
  return {
    ok: false,
    reason: `${entry.displayName} is already active in another Mess and cannot belong to two groups at once.`,
  };
}

export function canRemoveMessMember(params: {
  mess: Pick<MessWorkspace, "managerUid">;
  targetMemberId: string;
  memberships: MessMembership[];
}):
  | { ok: true; linkedMembership: MessMembership | null }
  | { ok: false; reason: string } {
  const managerMembership = params.memberships.find(
    (m) => m.uid === params.mess.managerUid,
  );
  if (managerMembership?.linkedMemberId === params.targetMemberId) {
    return {
      ok: false,
      reason:
        "The active Meal Manager cannot be removed. Hand over the Manager role to another member first.",
    };
  }

  const linkedMembership =
    params.memberships.find(
      (m) =>
        m.linkedMemberId === params.targetMemberId &&
        m.uid !== params.mess.managerUid,
    ) ?? null;

  return { ok: true, linkedMembership };
}

export function canLeaveMess(params: {
  mess: Pick<MessWorkspace, "managerUid">;
  actorUid: string;
}): { ok: true } | { ok: false; reason: string } {
  if (params.mess.managerUid === params.actorUid) {
    return {
      ok: false,
      reason:
        "As the active Manager, you must hand over the Manager role to another member before leaving.",
    };
  }
  return { ok: true };
}
