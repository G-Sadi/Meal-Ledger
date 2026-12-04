import { normalizePhoneNumber } from "@/lib/phone";
import type {
  ManagerTransfer,
  MessMembership,
  MessWorkspace,
  MonthDocument,
  UserRole,
} from "@/types/mess";

export interface TransferActorIdentity {
  uid: string;
  displayName: string;
  email: string | null;
  emailVerified: boolean;
  phoneNumber: string | null;
}

export function canInitiateManagerTransfer(params: {
  mess: MessWorkspace;
  actorUid: string;
  targetUid: string | null;
  targetEmail: string | null;
  targetPhone: string | null;
  actorEmail: string | null;
  actorPhone: string | null;
}): { ok: true } | { ok: false; reason: string } {
  if (params.mess.managerUid !== params.actorUid) {
    return {
      ok: false,
      reason:
        "Only the current active Manager can initiate a Manager handover.",
    };
  }

  if (params.targetUid && params.targetUid === params.actorUid) {
    return { ok: false, reason: "You cannot promote yourself." };
  }

  if (
    params.targetEmail &&
    params.actorEmail &&
    params.targetEmail.trim().toLowerCase() ===
      params.actorEmail.trim().toLowerCase()
  ) {
    return { ok: false, reason: "Cannot transfer Manager role to your own email." };
  }

  if (params.targetPhone && params.actorPhone) {
    const normTarget = normalizePhoneNumber(params.targetPhone);
    const normActor = normalizePhoneNumber(params.actorPhone);
    if (normTarget && normActor && normTarget === normActor) {
      return {
        ok: false,
        reason: "Cannot transfer Manager role to your own phone number.",
      };
    }
  }

  if (!params.targetUid && !params.targetEmail && !params.targetPhone) {
    return {
      ok: false,
      reason: "Nominee must have a joined account, email, or phone number.",
    };
  }

  return { ok: true };
}

export function isMatchingTransferRecipient(
  transfer: ManagerTransfer,
  actor: TransferActorIdentity,
): boolean {
  if (actor.uid === transfer.fromUid) {
    return false;
  }

  if (transfer.targetUid) {
    if (actor.uid === transfer.targetUid) return true;
  }

  if (
    transfer.targetEmail &&
    actor.emailVerified &&
    actor.email &&
    actor.email.trim().toLowerCase() ===
      transfer.targetEmail.trim().toLowerCase()
  ) {
    return true;
  }

  if (transfer.targetPhone && actor.phoneNumber) {
    const actorNorm = normalizePhoneNumber(actor.phoneNumber);
    const targetNorm = normalizePhoneNumber(transfer.targetPhone);
    if (actorNorm && targetNorm && actorNorm === targetNorm) {
      return true;
    }
  }

  return false;
}

export function applyManagerHandoverTransition(params: {
  mess: MessWorkspace;
  memberships: MessMembership[];
  months: MonthDocument[];
  transfers: ManagerTransfer[];
  transferId: string;
  actor: TransferActorIdentity;
  nowMs?: number;
}): {
  mess: MessWorkspace;
  memberships: MessMembership[];
  months: MonthDocument[];
  transfers: ManagerTransfer[];
  acceptedTransfer: ManagerTransfer;
} {
  const now = params.nowMs ?? Date.now();
  const targetTransfer = params.transfers.find((t) => t.id === params.transferId);
  if (!targetTransfer) {
    throw new Error("Manager promotion invite not found.");
  }
  if (targetTransfer.status !== "pending") {
    throw new Error(
      `This promotion invite has already been ${targetTransfer.status}.`,
    );
  }
  if (targetTransfer.expiresAt <= now) {
    throw new Error("This promotion invite has expired.");
  }
  if (targetTransfer.fromUid !== params.mess.managerUid) {
    throw new Error(
      "The sender is no longer the active Manager of this mess.",
    );
  }
  if (!isMatchingTransferRecipient(targetTransfer, params.actor)) {
    throw new Error(
      "Your signed-in account does not match the nominated Manager recipient.",
    );
  }

  const oldManagerUid = params.mess.managerUid;
  const newManagerUid = params.actor.uid;
  const newManagerName =
    params.actor.displayName.trim() || targetTransfer.targetName;

  // Demote old manager + promote new manager atomically (single-manager invariant)
  let updatedNewMembership = false;
  const nextMemberships: MessMembership[] = params.memberships.map((m) => {
    if (m.uid === oldManagerUid) {
      return { ...m, role: "member" as UserRole };
    }
    if (m.uid === newManagerUid) {
      updatedNewMembership = true;
      return {
        ...m,
        role: "manager" as UserRole,
        displayName: newManagerName,
        linkedMemberId: m.linkedMemberId ?? targetTransfer.targetMemberId,
      };
    }
    // Enforce zero stale manager memberships
    if (m.role === "manager") {
      return { ...m, role: "member" as UserRole };
    }
    return m;
  });

  if (!updatedNewMembership) {
    nextMemberships.push({
      uid: newManagerUid,
      role: "manager",
      displayName: newManagerName,
      linkedMemberId: targetTransfer.targetMemberId,
      joinSource: "manager_transfer",
      inviteCodeUsed: null,
      joinedAt: now,
    });
  }

  const nextMess: MessWorkspace = {
    ...params.mess,
    managerUid: newManagerUid,
    managerName: newManagerName,
    lastTransferId: targetTransfer.id,
    updatedAt: now,
  };

  const acceptedTransfer: ManagerTransfer = {
    ...targetTransfer,
    status: "accepted",
    acceptedByUid: newManagerUid,
    acceptedAt: now,
  };

  // Mark accepted transfer and cancel any other lingering pending transfers from old manager
  const nextTransfers: ManagerTransfer[] = params.transfers.map((tr) => {
    if (tr.id === targetTransfer.id) return acceptedTransfer;
    if (tr.status === "pending") {
      return { ...tr, status: "cancelled" };
    }
    return tr;
  });

  const nextMonths: MonthDocument[] = params.months.map((m) =>
    m.monthKey === targetTransfer.targetMonthKey
      ? {
          ...m,
          managerUid: newManagerUid,
          managerName: newManagerName,
          updatedAt: now,
        }
      : m,
  );

  return {
    mess: nextMess,
    memberships: nextMemberships,
    months: nextMonths,
    transfers: nextTransfers,
    acceptedTransfer,
  };
}

export function resolveEffectiveUserRole(params: {
  mess: MessWorkspace | null;
  membership: MessMembership | null;
  uid: string | null;
}): UserRole {
  if (!params.mess || !params.uid) return "member";
  if (
    params.mess.managerUid === params.uid &&
    params.membership?.role === "manager"
  ) {
    return "manager";
  }
  return "member";
}
