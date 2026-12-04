import {
  collection,
  collectionGroup,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import type { ParsedMessCsv } from "@/lib/csv-parser";
import { isMatchingTransferRecipient } from "@/lib/handover-logic";
import {
  formatDateIso,
  formatMonthKey,
  formatMonthLabel,
  getDaysInMonth,
} from "@/lib/meal-math";
import { normalizePhoneNumber } from "@/lib/phone";
import {
  generateHandoverCode,
  generateInviteCode,
  pickAvatarColor,
  slugifyMemberId,
} from "@/lib/utils";
import type {
  AuditActionType,
  BazarEntryKind,
  CurrencySymbol,
  DepositEntryKind,
  EmailInvite,
  ManagerTransfer,
  MealDaysMap,
  MealType,
  MemberStatus,
  MessWorkspace,
  PhoneInvite,
  RosterMember,
  UserRole,
  UtilityConfig,
} from "@/types/mess";

export function timestampToMillis(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (value instanceof Timestamp) return value.toMillis();
  if (
    value &&
    typeof value === "object" &&
    "toMillis" in value &&
    typeof (value as { toMillis: unknown }).toMillis === "function"
  ) {
    return (value as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

export async function upsertUserProfile(
  db: Firestore,
  user: {
    uid: string;
    email: string | null;
    phoneNumber?: string | null;
    displayName: string | null;
    photoURL: string | null;
  },
): Promise<void> {
  const userRef = doc(db, "users", user.uid);
  const existing = await getDoc(userRef);
  const normalizedPhone = user.phoneNumber
    ? normalizePhoneNumber(user.phoneNumber)
    : null;
  const lowerEmail = user.email ? user.email.trim().toLowerCase() : null;
  const existingData = existing.exists() ? existing.data() : null;
  const existingDisplayName =
    typeof existingData?.displayName === "string" &&
    existingData.displayName.trim() &&
    existingData.displayName.trim() !== "Mess User"
      ? existingData.displayName.trim()
      : null;
  const displayName =
    user.displayName?.trim() ||
    existingDisplayName ||
    lowerEmail?.split("@")[0] ||
    "Mess User";

  if (!existing.exists()) {
    await setDoc(userRef, {
      uid: user.uid,
      email: lowerEmail,
      phoneNumber: normalizedPhone,
      displayName,
      photoURL: user.photoURL ?? null,
      activeMessId: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    const resolvedEmail =
      lowerEmail ??
      (typeof existingData?.email === "string" ? existingData.email : null);
    const resolvedPhone =
      normalizedPhone ??
      (typeof existingData?.phoneNumber === "string"
        ? existingData.phoneNumber
        : null);
    await updateDoc(userRef, {
      email: resolvedEmail,
      phoneNumber: resolvedPhone,
      displayName,
      photoURL: user.photoURL ?? existingData?.photoURL ?? null,
      updatedAt: serverTimestamp(),
    });
  }
}

export async function setActiveMessOnProfile(
  db: Firestore,
  uid: string,
  messId: string,
): Promise<void> {
  await updateDoc(doc(db, "users", uid), {
    activeMessId: messId,
    updatedAt: serverTimestamp(),
  });
}

export async function findPendingEmailInvites(
  db: Firestore,
  email: string,
): Promise<EmailInvite[]> {
  const lower = email.trim().toLowerCase();
  if (!lower) return [];
  const q = query(
    collectionGroup(db, "emailInvites"),
    where("email", "==", lower),
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => {
    const data = d.data();
    return {
      email: String(data.email ?? lower),
      memberId: String(data.memberId ?? ""),
      messId: String(data.messId ?? ""),
      messName: String(data.messName ?? "Mess Workspace"),
      createdAt: timestampToMillis(data.createdAt),
    };
  });
}

export async function findPendingPhoneInvites(
  db: Firestore,
  phoneNumber: string,
): Promise<PhoneInvite[]> {
  const normalized = normalizePhoneNumber(phoneNumber);
  if (!normalized) return [];
  const q = query(
    collectionGroup(db, "phoneInvites"),
    where("phoneNumber", "==", normalized),
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => {
    const data = d.data();
    return {
      phoneNumber: String(data.phoneNumber ?? normalized),
      memberId: String(data.memberId ?? ""),
      messId: String(data.messId ?? ""),
      messName: String(data.messName ?? "Mess Workspace"),
      createdAt: timestampToMillis(data.createdAt),
    };
  });
}

function buildEmptyDaysMap(year: number, month: number): MealDaysMap {
  const daysInMonth = getDaysInMonth(year, month);
  const days: MealDaysMap = {};
  for (let d = 1; d <= daysInMonth; d += 1) {
    days[String(d)] = { l: 0, d: 0 };
  }
  return days;
}

export async function createMessWorkspace(
  db: Firestore,
  params: {
    uid: string;
    managerName: string;
    name: string;
    currency: CurrencySymbol;
    initialMemberNames?: string[];
  },
): Promise<string> {
  const messRef = doc(collection(db, "messes"));
  const messId = messRef.id;
  const inviteCode = generateInviteCode();
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const monthKey = formatMonthKey(year, month);

  const memberNames =
    params.initialMemberNames && params.initialMemberNames.length > 0
      ? params.initialMemberNames
      : [params.managerName];

  const batch = writeBatch(db);

  batch.set(messRef, {
    name: params.name.trim(),
    currency: params.currency,
    managerUid: params.uid,
    managerName: params.managerName.trim(),
    inviteCode,
    inviteActive: true,
    lastTransferId: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, "invites", inviteCode), {
    code: inviteCode,
    messId,
    messName: params.name.trim(),
    managerUid: params.uid,
    active: true,
    createdAt: serverTimestamp(),
  });

  const usedIds = new Set<string>();
  const createdMemberIds: string[] = [];

  memberNames.forEach((rawName, idx) => {
    const displayName = rawName.trim();
    if (!displayName) return;
    let candidateId = slugifyMemberId(displayName);
    let suffix = 2;
    while (usedIds.has(candidateId)) {
      candidateId = `${slugifyMemberId(displayName)}-${suffix}`;
      suffix += 1;
    }
    usedIds.add(candidateId);
    createdMemberIds.push(candidateId);

    batch.set(doc(db, "messes", messId, "members", candidateId), {
      displayName,
      avatarColor: pickAvatarColor(idx),
      status: "active",
      sortOrder: idx,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(
      doc(db, "messes", messId, "months", monthKey, "meals", candidateId),
      {
        memberId: candidateId,
        monthKey,
        days: buildEmptyDaysMap(year, month),
        updatedAt: serverTimestamp(),
      },
    );
  });

  batch.set(doc(db, "messes", messId, "memberships", params.uid), {
    uid: params.uid,
    role: "manager",
    displayName: params.managerName.trim(),
    linkedMemberId: createdMemberIds[0] ?? null,
    joinSource: "creator",
    inviteCodeUsed: null,
    joinedAt: serverTimestamp(),
  });

  batch.set(doc(db, "users", params.uid, "messRefs", messId), {
    messId,
    messName: params.name.trim(),
    role: "manager",
    joinedAt: serverTimestamp(),
  });

  batch.set(doc(db, "users", params.uid), {
    activeMessId: messId,
    updatedAt: serverTimestamp(),
  }, { merge: true });

  batch.set(doc(db, "messes", messId, "months", monthKey), {
    monthKey,
    year,
    month,
    label: formatMonthLabel(year, month),
    managerUid: params.uid,
    managerName: params.managerName.trim(),
    utilityConfig: {
      gasBill: 0,
      khalaBill: 0,
      otherBill: 0,
      otherBillLabel: "Other Bills",
      splitMode: "equal",
      activeMemberIds: createdMemberIds,
      customShares: {},
    },
    isLocked: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const logRef = doc(collection(db, "messes", messId, "months", monthKey, "logs"));
  batch.set(logRef, {
    monthKey,
    action: "month_created" satisfies AuditActionType,
    summary: `Created workspace "${params.name.trim()}" (${formatMonthLabel(year, month)})`,
    actorUid: params.uid,
    actorName: params.managerName.trim(),
    metadata: { monthKey },
    createdAt: serverTimestamp(),
  });

  await batch.commit();
  return messId;
}

export async function joinMessByInviteCode(
  db: Firestore,
  params: {
    uid: string;
    displayName: string;
    inviteCode: string;
  },
): Promise<{ messId: string; messName: string }> {
  const code = params.inviteCode.trim().toUpperCase();
  const inviteSnap = await getDoc(doc(db, "invites", code));
  if (!inviteSnap.exists()) {
    throw new Error("Invalid invite code. Check the code with your Meal Manager.");
  }

  const inviteData = inviteSnap.data();
  if (!inviteData.active) {
    throw new Error("This invite code has been paused or rotated by the Manager.");
  }

  const messId = String(inviteData.messId);
  const messName = String(inviteData.messName ?? "Mess Workspace");

  const membershipRef = doc(db, "messes", messId, "memberships", params.uid);
  const existingMembership = await getDoc(membershipRef);

  const batch = writeBatch(db);
  if (!existingMembership.exists()) {
    batch.set(membershipRef, {
      uid: params.uid,
      role: "member",
      displayName: params.displayName.trim(),
      linkedMemberId: null,
      joinSource: "invite_code",
      inviteCodeUsed: code,
      joinedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, "users", params.uid, "messRefs", messId), {
    messId,
    messName,
    role: existingMembership.exists()
      ? String(existingMembership.data().role ?? "member")
      : "member",
    joinedAt: serverTimestamp(),
  });

  batch.set(
    doc(db, "users", params.uid),
    { activeMessId: messId, updatedAt: serverTimestamp() },
    { merge: true },
  );

  await batch.commit();
  return { messId, messName };
}

export async function joinMessByEmailInvite(
  db: Firestore,
  params: {
    uid: string;
    displayName: string;
    invite: EmailInvite;
  },
): Promise<void> {
  const { uid, displayName, invite } = params;
  const membershipRef = doc(db, "messes", invite.messId, "memberships", uid);
  const existing = await getDoc(membershipRef);

  const batch = writeBatch(db);
  if (!existing.exists()) {
    batch.set(membershipRef, {
      uid,
      role: "member",
      displayName: displayName.trim(),
      linkedMemberId: invite.memberId || null,
      joinSource: "email_invite",
      inviteCodeUsed: null,
      joinedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, "users", uid, "messRefs", invite.messId), {
    messId: invite.messId,
    messName: invite.messName,
    role: existing.exists()
      ? String(existing.data().role ?? "member")
      : "member",
    joinedAt: serverTimestamp(),
  });

  batch.set(
    doc(db, "users", uid),
    { activeMessId: invite.messId, updatedAt: serverTimestamp() },
    { merge: true },
  );

  await batch.commit();
}

export async function joinMessByPhoneInvite(
  db: Firestore,
  params: {
    uid: string;
    displayName: string;
    invite: PhoneInvite;
  },
): Promise<void> {
  const { uid, displayName, invite } = params;
  const membershipRef = doc(db, "messes", invite.messId, "memberships", uid);
  const existing = await getDoc(membershipRef);

  const batch = writeBatch(db);
  if (!existing.exists()) {
    batch.set(membershipRef, {
      uid,
      role: "member",
      displayName: displayName.trim(),
      linkedMemberId: invite.memberId || null,
      joinSource: "phone_invite",
      inviteCodeUsed: null,
      joinedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, "users", uid, "messRefs", invite.messId), {
    messId: invite.messId,
    messName: invite.messName,
    role: existing.exists()
      ? String(existing.data().role ?? "member")
      : "member",
    joinedAt: serverTimestamp(),
  });

  batch.set(
    doc(db, "users", uid),
    { activeMessId: invite.messId, updatedAt: serverTimestamp() },
    { merge: true },
  );

  await batch.commit();
}

export async function linkSelfMemberRow(
  db: Firestore,
  params: {
    messId: string;
    uid: string;
    memberId: string;
  },
): Promise<void> {
  await updateDoc(doc(db, "messes", params.messId, "memberships", params.uid), {
    linkedMemberId: params.memberId,
  });
}

export async function updateMealCell(
  db: Firestore,
  params: {
    messId: string;
    monthKey: string;
    year: number;
    month: number;
    memberId: string;
    memberName: string;
    day: number;
    mealType: MealType;
    oldValue: number;
    newValue: number;
    actorUid: string;
    actorName: string;
    existingDays?: MealDaysMap;
  },
): Promise<void> {
  const mealRef = doc(
    db,
    "messes",
    params.messId,
    "months",
    params.monthKey,
    "meals",
    params.memberId,
  );
  const logRef = doc(
    collection(db, "messes", params.messId, "months", params.monthKey, "logs"),
  );

  const batch = writeBatch(db);

  const nextDays: MealDaysMap = {
    ...(params.existingDays ?? buildEmptyDaysMap(params.year, params.month)),
  };
  const currentSlot = nextDays[String(params.day)] ?? { l: 0, d: 0 };
  nextDays[String(params.day)] = {
    ...currentSlot,
    [params.mealType]: params.newValue,
  };

  batch.set(
    mealRef,
    {
      memberId: params.memberId,
      monthKey: params.monthKey,
      days: nextDays,
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );

  const mealLabel = params.mealType === "l" ? "Lunch" : "Dinner";
  batch.set(logRef, {
    monthKey: params.monthKey,
    action: "meal_updated" satisfies AuditActionType,
    summary: `Updated ${params.memberName}'s Day ${params.day} ${mealLabel}: ${params.oldValue} → ${params.newValue}`,
    actorUid: params.actorUid,
    actorName: params.actorName,
    metadata: {
      memberId: params.memberId,
      day: params.day,
      mealType: params.mealType,
      oldValue: params.oldValue,
      newValue: params.newValue,
    },
    createdAt: serverTimestamp(),
  });

  await batch.commit();
}

export async function addBazarEntry(
  db: Firestore,
  params: {
    messId: string;
    monthKey: string;
    year: number;
    month: number;
    day: number;
    amount: number;
    kind?: BazarEntryKind;
    items: string;
    shopperMemberId: string | null;
    shopperName: string;
    currency: CurrencySymbol;
    actorUid: string;
    actorName: string;
  },
): Promise<string> {
  const bazarRef = doc(
    collection(db, "messes", params.messId, "months", params.monthKey, "bazar"),
  );
  const logRef = doc(
    collection(db, "messes", params.messId, "months", params.monthKey, "logs"),
  );
  const entryKind: BazarEntryKind = params.kind ?? "expense";
  const cleanAmount = Number(params.amount.toFixed(2));

  const batch = writeBatch(db);
  batch.set(bazarRef, {
    monthKey: params.monthKey,
    day: params.day,
    dateIso: formatDateIso(params.year, params.month, params.day),
    amount: cleanAmount,
    kind: entryKind,
    items: params.items.trim(),
    shopperMemberId: params.shopperMemberId,
    shopperName: params.shopperName.trim(),
    createdByUid: params.actorUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(logRef, {
    monthKey: params.monthKey,
    action: (entryKind === "deduction"
      ? "bazar_deducted"
      : "bazar_added") satisfies AuditActionType,
    summary:
      entryKind === "deduction"
        ? `Deducted ${params.currency}${cleanAmount.toFixed(2)} from Day ${params.day} bazar (${params.items.trim()})`
        : `Added Bazar ${params.currency}${cleanAmount.toFixed(2)} (Day ${params.day}): ${params.items.trim()} (${params.shopperName.trim()})`,
    actorUid: params.actorUid,
    actorName: params.actorName,
    metadata: { day: params.day, amount: cleanAmount },
    createdAt: serverTimestamp(),
  });

  await batch.commit();
  return bazarRef.id;
}

export async function updateBazarEntry(
  db: Firestore,
  params: {
    messId: string;
    monthKey: string;
    year: number;
    month: number;
    entryId: string;
    day: number;
    amount: number;
    kind?: BazarEntryKind;
    items: string;
    shopperMemberId: string | null;
    shopperName: string;
    currency: CurrencySymbol;
    actorUid: string;
    actorName: string;
  },
): Promise<void> {
  const bazarRef = doc(
    db,
    "messes",
    params.messId,
    "months",
    params.monthKey,
    "bazar",
    params.entryId,
  );
  const logRef = doc(
    collection(db, "messes", params.messId, "months", params.monthKey, "logs"),
  );
  const entryKind: BazarEntryKind = params.kind ?? "expense";
  const cleanAmount = Number(params.amount.toFixed(2));

  const batch = writeBatch(db);
  batch.update(bazarRef, {
    day: params.day,
    dateIso: formatDateIso(params.year, params.month, params.day),
    amount: cleanAmount,
    kind: entryKind,
    items: params.items.trim(),
    shopperMemberId: params.shopperMemberId,
    shopperName: params.shopperName.trim(),
    updatedAt: serverTimestamp(),
  });

  batch.set(logRef, {
    monthKey: params.monthKey,
    action: "bazar_updated" satisfies AuditActionType,
    summary: `Updated Day ${params.day} ${entryKind === "deduction" ? "Bazar Deduction" : "Bazar"} to ${entryKind === "deduction" ? "-" : ""}${params.currency}${cleanAmount.toFixed(2)}: ${params.items.trim()}`,
    actorUid: params.actorUid,
    actorName: params.actorName,
    metadata: { entryId: params.entryId, day: params.day, amount: cleanAmount },
    createdAt: serverTimestamp(),
  });

  await batch.commit();
}

export async function deleteBazarEntry(
  db: Firestore,
  params: {
    messId: string;
    monthKey: string;
    entryId: string;
    day: number;
    amount: number;
    kind?: BazarEntryKind;
    items: string;
    currency: CurrencySymbol;
    actorUid: string;
    actorName: string;
  },
): Promise<void> {
  const bazarRef = doc(
    db,
    "messes",
    params.messId,
    "months",
    params.monthKey,
    "bazar",
    params.entryId,
  );
  const logRef = doc(
    collection(db, "messes", params.messId, "months", params.monthKey, "logs"),
  );

  const batch = writeBatch(db);
  batch.delete(bazarRef);
  batch.set(logRef, {
    monthKey: params.monthKey,
    action: "bazar_deleted" satisfies AuditActionType,
    summary: `Removed Day ${params.day} ${params.kind === "deduction" ? "Bazar Deduction" : "Bazar"} ${params.kind === "deduction" ? "-" : ""}${params.currency}${params.amount.toFixed(2)} (${params.items})`,
    actorUid: params.actorUid,
    actorName: params.actorName,
    metadata: { entryId: params.entryId, day: params.day },
    createdAt: serverTimestamp(),
  });

  await batch.commit();
}

export async function addDepositEntry(
  db: Firestore,
  params: {
    messId: string;
    monthKey: string;
    memberId: string;
    memberName: string;
    installmentLabel: string;
    amount: number;
    kind?: DepositEntryKind;
    day: number;
    note: string;
    currency: CurrencySymbol;
    actorUid: string;
    actorName: string;
  },
): Promise<string> {
  const depRef = doc(
    collection(db, "messes", params.messId, "months", params.monthKey, "deposits"),
  );
  const logRef = doc(
    collection(db, "messes", params.messId, "months", params.monthKey, "logs"),
  );
  const entryKind: DepositEntryKind = params.kind ?? "deposit";
  const cleanAmount = Number(params.amount.toFixed(2));

  const batch = writeBatch(db);
  batch.set(depRef, {
    monthKey: params.monthKey,
    memberId: params.memberId,
    installmentLabel: params.installmentLabel.trim(),
    amount: cleanAmount,
    kind: entryKind,
    day: params.day,
    note: params.note.trim(),
    createdByUid: params.actorUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(logRef, {
    monthKey: params.monthKey,
    action: (entryKind === "refund"
      ? "deposit_refunded"
      : "deposit_added") satisfies AuditActionType,
    summary:
      entryKind === "refund"
        ? `Refunded/deducted ${params.currency}${cleanAmount.toFixed(2)} from ${params.memberName}'s deposit (${params.installmentLabel.trim()}${params.note.trim() ? `: ${params.note.trim()}` : ""})`
        : `Recorded ${params.installmentLabel.trim()} ${params.currency}${cleanAmount.toFixed(2)} for ${params.memberName}`,
    actorUid: params.actorUid,
    actorName: params.actorName,
    metadata: { memberId: params.memberId, amount: cleanAmount },
    createdAt: serverTimestamp(),
  });

  await batch.commit();
  return depRef.id;
}

export async function updateDepositEntry(
  db: Firestore,
  params: {
    messId: string;
    monthKey: string;
    depositId: string;
    memberId: string;
    memberName: string;
    installmentLabel: string;
    amount: number;
    kind?: DepositEntryKind;
    day: number;
    note: string;
    currency: CurrencySymbol;
    actorUid: string;
    actorName: string;
  },
): Promise<void> {
  const depRef = doc(
    db,
    "messes",
    params.messId,
    "months",
    params.monthKey,
    "deposits",
    params.depositId,
  );
  const logRef = doc(
    collection(db, "messes", params.messId, "months", params.monthKey, "logs"),
  );
  const entryKind: DepositEntryKind = params.kind ?? "deposit";
  const cleanAmount = Number(params.amount.toFixed(2));

  const batch = writeBatch(db);
  batch.update(depRef, {
    memberId: params.memberId,
    installmentLabel: params.installmentLabel.trim(),
    amount: cleanAmount,
    kind: entryKind,
    day: params.day,
    note: params.note.trim(),
    updatedAt: serverTimestamp(),
  });

  batch.set(logRef, {
    monthKey: params.monthKey,
    action: "deposit_updated" satisfies AuditActionType,
    summary: `Updated ${params.memberName}'s ${params.installmentLabel.trim()} to ${entryKind === "refund" ? "-" : ""}${params.currency}${cleanAmount.toFixed(2)}`,
    actorUid: params.actorUid,
    actorName: params.actorName,
    metadata: { depositId: params.depositId, memberId: params.memberId, amount: cleanAmount },
    createdAt: serverTimestamp(),
  });

  await batch.commit();
}

export async function deleteDepositEntry(
  db: Firestore,
  params: {
    messId: string;
    monthKey: string;
    depositId: string;
    memberName: string;
    installmentLabel: string;
    amount: number;
    kind?: DepositEntryKind;
    currency: CurrencySymbol;
    actorUid: string;
    actorName: string;
  },
): Promise<void> {
  const depRef = doc(
    db,
    "messes",
    params.messId,
    "months",
    params.monthKey,
    "deposits",
    params.depositId,
  );
  const logRef = doc(
    collection(db, "messes", params.messId, "months", params.monthKey, "logs"),
  );

  const batch = writeBatch(db);
  batch.delete(depRef);
  batch.set(logRef, {
    monthKey: params.monthKey,
    action: "deposit_deleted" satisfies AuditActionType,
    summary: `Deleted ${params.installmentLabel} ${params.kind === "refund" ? "-" : ""}${params.currency}${params.amount.toFixed(2)} for ${params.memberName}`,
    actorUid: params.actorUid,
    actorName: params.actorName,
    metadata: { depositId: params.depositId },
    createdAt: serverTimestamp(),
  });

  await batch.commit();
}

export async function updateUtilityConfig(
  db: Firestore,
  params: {
    messId: string;
    monthKey: string;
    utilityConfig: UtilityConfig;
    currency: CurrencySymbol;
    actorUid: string;
    actorName: string;
  },
): Promise<void> {
  const monthRef = doc(db, "messes", params.messId, "months", params.monthKey);
  const logRef = doc(
    collection(db, "messes", params.messId, "months", params.monthKey, "logs"),
  );

  const total =
    params.utilityConfig.gasBill +
    params.utilityConfig.khalaBill +
    params.utilityConfig.otherBill;

  const batch = writeBatch(db);
  batch.update(monthRef, {
    utilityConfig: params.utilityConfig,
    updatedAt: serverTimestamp(),
  });
  batch.set(logRef, {
    monthKey: params.monthKey,
    action: "bills_updated" satisfies AuditActionType,
    summary: `Updated Utility Bills (${params.utilityConfig.splitMode} split, total ${params.currency}${total.toFixed(2)})`,
    actorUid: params.actorUid,
    actorName: params.actorName,
    metadata: { splitMode: params.utilityConfig.splitMode, total },
    createdAt: serverTimestamp(),
  });

  await batch.commit();
}

export async function createMonthDocument(
  db: Firestore,
  params: {
    messId: string;
    year: number;
    month: number;
    members: RosterMember[];
    actorUid: string;
    actorName: string;
  },
): Promise<string> {
  const monthKey = formatMonthKey(params.year, params.month);
  const label = formatMonthLabel(params.year, params.month);
  const monthRef = doc(db, "messes", params.messId, "months", monthKey);
  const existing = await getDoc(monthRef);
  if (existing.exists()) {
    return monthKey;
  }

  const activeIds = params.members
    .filter((m) => m.status === "active")
    .map((m) => m.id);

  const batch = writeBatch(db);
  batch.set(monthRef, {
    monthKey,
    year: params.year,
    month: params.month,
    label,
    managerUid: params.actorUid,
    managerName: params.actorName.trim(),
    utilityConfig: {
      gasBill: 0,
      khalaBill: 0,
      otherBill: 0,
      otherBillLabel: "Other Bills",
      splitMode: "equal",
      activeMemberIds: activeIds,
      customShares: {},
    },
    isLocked: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  for (const member of params.members.filter((m) => m.status === "active")) {
    batch.set(
      doc(db, "messes", params.messId, "months", monthKey, "meals", member.id),
      {
        memberId: member.id,
        monthKey,
        days: buildEmptyDaysMap(params.year, params.month),
        updatedAt: serverTimestamp(),
      },
    );
  }

  const logRef = doc(
    collection(db, "messes", params.messId, "months", monthKey, "logs"),
  );
  batch.set(logRef, {
    monthKey,
    action: "month_created" satisfies AuditActionType,
    summary: `Initialized month ${label}`,
    actorUid: params.actorUid,
    actorName: params.actorName,
    metadata: { monthKey },
    createdAt: serverTimestamp(),
  });

  await batch.commit();
  return monthKey;
}

export async function addRosterMember(
  db: Firestore,
  params: {
    messId: string;
    messName: string;
    monthKey: string;
    year: number;
    month: number;
    displayName: string;
    emailInvite?: string;
    phoneInvite?: string;
    existingMembers: RosterMember[];
    actorUid: string;
    actorName: string;
  },
): Promise<string> {
  const usedIds = new Set(params.existingMembers.map((m) => m.id));
  const baseId = slugifyMemberId(params.displayName);
  let memberId = baseId;
  let suffix = 2;
  while (usedIds.has(memberId)) {
    memberId = `${baseId}-${suffix}`;
    suffix += 1;
  }

  const batch = writeBatch(db);
  batch.set(doc(db, "messes", params.messId, "members", memberId), {
    displayName: params.displayName.trim(),
    avatarColor: pickAvatarColor(params.existingMembers.length),
    status: "active",
    sortOrder: params.existingMembers.length,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(
    doc(
      db,
      "messes",
      params.messId,
      "months",
      params.monthKey,
      "meals",
      memberId,
    ),
    {
      memberId,
      monthKey: params.monthKey,
      days: buildEmptyDaysMap(params.year, params.month),
      updatedAt: serverTimestamp(),
    },
  );

  const normalizedEmail = params.emailInvite?.trim().toLowerCase();
  if (normalizedEmail) {
    batch.set(
      doc(db, "messes", params.messId, "emailInvites", normalizedEmail),
      {
        email: normalizedEmail,
        memberId,
        messId: params.messId,
        messName: params.messName,
        createdAt: serverTimestamp(),
      },
    );
  }

  const normalizedPhone = params.phoneInvite?.trim()
    ? normalizePhoneNumber(params.phoneInvite)
    : null;
  if (normalizedPhone) {
    batch.set(
      doc(db, "messes", params.messId, "phoneInvites", normalizedPhone),
      {
        phoneNumber: normalizedPhone,
        memberId,
        messId: params.messId,
        messName: params.messName,
        createdAt: serverTimestamp(),
      },
    );
  }

  const inviteSuffix =
    normalizedEmail && normalizedPhone
      ? " (with email & phone invite)"
      : normalizedEmail
        ? " (with email invite)"
        : normalizedPhone
          ? " (with phone invite)"
          : "";

  const logRef = doc(
    collection(db, "messes", params.messId, "months", params.monthKey, "logs"),
  );
  batch.set(logRef, {
    monthKey: params.monthKey,
    action: "member_added" satisfies AuditActionType,
    summary: `Added member ${params.displayName.trim()}${inviteSuffix}`,
    actorUid: params.actorUid,
    actorName: params.actorName,
    metadata: { memberId },
    createdAt: serverTimestamp(),
  });

  await batch.commit();
  return memberId;
}

export async function updateMemberStatus(
  db: Firestore,
  params: {
    messId: string;
    monthKey: string;
    memberId: string;
    displayName: string;
    status: MemberStatus;
    actorUid: string;
    actorName: string;
  },
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, "messes", params.messId, "members", params.memberId), {
    status: params.status,
    updatedAt: serverTimestamp(),
  });

  const logRef = doc(
    collection(db, "messes", params.messId, "months", params.monthKey, "logs"),
  );
  batch.set(logRef, {
    monthKey: params.monthKey,
    action: "member_updated" satisfies AuditActionType,
    summary: `${params.status === "archived" ? "Archived" : "Reactivated"} member ${params.displayName}`,
    actorUid: params.actorUid,
    actorName: params.actorName,
    metadata: { memberId: params.memberId, status: params.status },
    createdAt: serverTimestamp(),
  });

  await batch.commit();
}

export async function assignEmailInvite(
  db: Firestore,
  params: {
    messId: string;
    messName: string;
    memberId: string;
    email: string;
  },
): Promise<void> {
  const lower = params.email.trim().toLowerCase();
  await setDoc(doc(db, "messes", params.messId, "emailInvites", lower), {
    email: lower,
    memberId: params.memberId,
    messId: params.messId,
    messName: params.messName,
    createdAt: serverTimestamp(),
  });
}

export async function assignPhoneInvite(
  db: Firestore,
  params: {
    messId: string;
    messName: string;
    memberId: string;
    phoneNumber: string;
  },
): Promise<void> {
  const normalized = normalizePhoneNumber(params.phoneNumber);
  if (!normalized) {
    throw new Error("Enter a valid E.164 phone number (e.g. +8801712345678).");
  }
  await setDoc(doc(db, "messes", params.messId, "phoneInvites", normalized), {
    phoneNumber: normalized,
    memberId: params.memberId,
    messId: params.messId,
    messName: params.messName,
    createdAt: serverTimestamp(),
  });
}

export async function syncUserMessRefRole(
  db: Firestore,
  params: {
    uid: string;
    messId: string;
    role: UserRole;
  },
): Promise<void> {
  await updateDoc(doc(db, "users", params.uid, "messRefs", params.messId), {
    role: params.role,
  });
}

export async function updateMessSettings(
  db: Firestore,
  params: {
    mess: MessWorkspace;
    monthKey: string;
    name: string;
    currency: CurrencySymbol;
    inviteActive: boolean;
    rotateInviteCode: boolean;
    actorUid: string;
    actorName: string;
  },
): Promise<void> {
  const batch = writeBatch(db);
  const nextCode = params.rotateInviteCode
    ? generateInviteCode()
    : params.mess.inviteCode;

  batch.update(doc(db, "messes", params.mess.id), {
    name: params.name.trim(),
    currency: params.currency,
    inviteCode: nextCode,
    inviteActive: params.inviteActive,
    updatedAt: serverTimestamp(),
  });

  if (params.rotateInviteCode) {
    batch.delete(doc(db, "invites", params.mess.inviteCode));
    batch.set(doc(db, "invites", nextCode), {
      code: nextCode,
      messId: params.mess.id,
      messName: params.name.trim(),
      managerUid: params.mess.managerUid,
      active: params.inviteActive,
      createdAt: serverTimestamp(),
    });
  } else {
    batch.set(
      doc(db, "invites", nextCode),
      {
        code: nextCode,
        messId: params.mess.id,
        messName: params.name.trim(),
        managerUid: params.mess.managerUid,
        active: params.inviteActive,
        createdAt: serverTimestamp(),
      },
      { merge: true },
    );
  }

  const logRef = doc(
    collection(db, "messes", params.mess.id, "months", params.monthKey, "logs"),
  );
  batch.set(logRef, {
    monthKey: params.monthKey,
    action: "settings_updated" satisfies AuditActionType,
    summary: `Updated mess settings (${params.name.trim()}, ${params.currency})${params.rotateInviteCode ? " and rotated invite code" : ""}`,
    actorUid: params.actorUid,
    actorName: params.actorName,
    createdAt: serverTimestamp(),
  });

  await batch.commit();
}

export async function importCsvIntoMonth(
  db: Firestore,
  params: {
    messId: string;
    monthKey: string;
    year: number;
    month: number;
    parsed: ParsedMessCsv;
    existingMembers: RosterMember[];
    actorUid: string;
    actorName: string;
  },
): Promise<void> {
  const byName = new Map(
    params.existingMembers.map((m) => [m.displayName.toLowerCase(), m]),
  );
  const usedIds = new Set(params.existingMembers.map((m) => m.id));
  let sortIdx = params.existingMembers.length;

  const operations: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  const memberIdsByParsedName = new Map<string, string>();

  for (const pm of params.parsed.members) {
    const existing = byName.get(pm.displayName.toLowerCase());
    let memberId = existing?.id;

    if (!memberId) {
      const base = slugifyMemberId(pm.displayName);
      memberId = base;
      let suffix = 2;
      while (usedIds.has(memberId)) {
        memberId = `${base}-${suffix}`;
        suffix += 1;
      }
      usedIds.add(memberId);
      const assignedId = memberId;
      const order = sortIdx;
      sortIdx += 1;

      operations.push((b) => {
        b.set(doc(db, "messes", params.messId, "members", assignedId), {
          displayName: pm.displayName,
          avatarColor: pickAvatarColor(order),
          status: "active",
          sortOrder: order,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    }

    memberIdsByParsedName.set(pm.displayName, memberId);
    const targetMemberId = memberId;

    operations.push((b) => {
      b.set(
        doc(
          db,
          "messes",
          params.messId,
          "months",
          params.monthKey,
          "meals",
          targetMemberId,
        ),
        {
          memberId: targetMemberId,
          monthKey: params.monthKey,
          days: pm.days,
          updatedAt: serverTimestamp(),
        },
      );
    });

    pm.deposits.forEach((dep, idx) => {
      operations.push((b) => {
        const depRef = doc(
          collection(
            db,
            "messes",
            params.messId,
            "months",
            params.monthKey,
            "deposits",
          ),
        );
        b.set(depRef, {
          monthKey: params.monthKey,
          memberId: targetMemberId,
          installmentLabel: dep.installmentLabel,
          amount: dep.amount,
          day: Math.min(idx * 10 + 1, getDaysInMonth(params.year, params.month)),
          note: "Imported from CSV",
          createdByUid: params.actorUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    });
  }

  for (const bazar of params.parsed.bazarEntries) {
    operations.push((b) => {
      const bazarRef = doc(
        collection(
          db,
          "messes",
          params.messId,
          "months",
          params.monthKey,
          "bazar",
        ),
      );
      b.set(bazarRef, {
        monthKey: params.monthKey,
        day: bazar.day,
        dateIso: bazar.dateIso,
        amount: bazar.amount,
        items: bazar.items,
        shopperMemberId: null,
        shopperName: bazar.shopperName,
        createdByUid: params.actorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  }

  const mappedCustomShares: Record<string, number> = {};
  for (const [name, amount] of Object.entries(
    params.parsed.utilityConfig.customShares,
  )) {
    const id = memberIdsByParsedName.get(name);
    if (id) mappedCustomShares[id] = amount;
  }

  const nextUtility: UtilityConfig = {
    ...params.parsed.utilityConfig,
    activeMemberIds: Array.from(memberIdsByParsedName.values()),
    customShares: mappedCustomShares,
  };

  operations.push((b) => {
    b.update(doc(db, "messes", params.messId, "months", params.monthKey), {
      utilityConfig: nextUtility,
      updatedAt: serverTimestamp(),
    });
  });

  operations.push((b) => {
    const logRef = doc(
      collection(db, "messes", params.messId, "months", params.monthKey, "logs"),
    );
    b.set(logRef, {
      monthKey: params.monthKey,
      action: "csv_imported" satisfies AuditActionType,
      summary: `Imported CSV: ${params.parsed.members.length} members and ${params.parsed.bazarEntries.length} daily bazar entries`,
      actorUid: params.actorUid,
      actorName: params.actorName,
      metadata: {
        memberCount: params.parsed.members.length,
        bazarCount: params.parsed.bazarEntries.length,
      },
      createdAt: serverTimestamp(),
    });
  });

  // Chunk into batches of 400 operations (Firestore limit is 500 per batch)
  for (let i = 0; i < operations.length; i += 400) {
    const chunk = operations.slice(i, i + 400);
    const batch = writeBatch(db);
    chunk.forEach((op) => op(batch));
    await batch.commit();
  }
}

export function mapManagerTransferDoc(
  id: string,
  data: Record<string, unknown>,
): ManagerTransfer {
  return {
    id,
    messId: String(data.messId ?? ""),
    messName: String(data.messName ?? "Mess Workspace"),
    fromUid: String(data.fromUid ?? ""),
    fromName: String(data.fromName ?? "Current Manager"),
    targetUid: typeof data.targetUid === "string" ? data.targetUid : null,
    targetEmail:
      typeof data.targetEmail === "string" ? data.targetEmail : null,
    targetPhone:
      typeof data.targetPhone === "string" ? data.targetPhone : null,
    targetMemberId:
      typeof data.targetMemberId === "string" ? data.targetMemberId : null,
    targetName: String(data.targetName ?? "Incoming Manager"),
    targetMonthKey: String(data.targetMonthKey ?? ""),
    handoverCode: String(data.handoverCode ?? ""),
    status:
      data.status === "accepted" || data.status === "cancelled"
        ? data.status
        : "pending",
    acceptedByUid:
      typeof data.acceptedByUid === "string" ? data.acceptedByUid : null,
    createdAt: timestampToMillis(data.createdAt),
    expiresAt: timestampToMillis(data.expiresAt),
    acceptedAt:
      data.acceptedAt != null ? timestampToMillis(data.acceptedAt) : null,
  };
}

export async function findPendingManagerTransfers(
  db: Firestore,
  params: {
    uid: string;
    email?: string | null;
    emailVerified?: boolean;
    phoneNumber?: string | null;
  },
): Promise<ManagerTransfer[]> {
  const queries = [
    getDocs(
      query(
        collectionGroup(db, "managerTransfers"),
        where("targetUid", "==", params.uid),
      ),
    ),
  ];

  const lowerEmail = params.email?.trim().toLowerCase();
  if (lowerEmail && params.emailVerified) {
    queries.push(
      getDocs(
        query(
          collectionGroup(db, "managerTransfers"),
          where("targetEmail", "==", lowerEmail),
        ),
      ),
    );
  }

  const normPhone = params.phoneNumber
    ? normalizePhoneNumber(params.phoneNumber)
    : null;
  if (normPhone) {
    queries.push(
      getDocs(
        query(
          collectionGroup(db, "managerTransfers"),
          where("targetPhone", "==", normPhone),
        ),
      ),
    );
  }

  const snaps = await Promise.all(queries);
  const now = Date.now();
  const byKey = new Map<string, ManagerTransfer>();

  for (const snap of snaps) {
    for (const d of snap.docs) {
      const mapped = mapManagerTransferDoc(
        d.id,
        d.data() as Record<string, unknown>,
      );
      if (
        mapped.status === "pending" &&
        mapped.expiresAt > now &&
        mapped.fromUid !== params.uid
      ) {
        byKey.set(`${mapped.messId}:${mapped.id}`, mapped);
      }
    }
  }

  return Array.from(byKey.values()).sort((a, b) => b.createdAt - a.createdAt);
}

export async function findManagerTransferByCode(
  db: Firestore,
  handoverCode: string,
): Promise<ManagerTransfer> {
  const cleanCode = handoverCode.trim().toUpperCase();
  const codeSnap = await getDoc(doc(db, "managerTransferCodes", cleanCode));
  if (!codeSnap.exists()) {
    throw new Error(
      "Invalid handover code. Ask the current Manager to send a fresh promotion invite.",
    );
  }
  const codeData = codeSnap.data();
  if (!codeData.active) {
    throw new Error("This handover code has already been used or cancelled.");
  }

  const messId = String(codeData.messId ?? "");
  const transferId = String(codeData.transferId ?? "");
  if (!messId || !transferId) {
    throw new Error("Malformed handover invite reference.");
  }

  const transferSnap = await getDoc(
    doc(db, "messes", messId, "managerTransfers", transferId),
  );
  if (!transferSnap.exists()) {
    throw new Error("Manager handover invite no longer exists.");
  }

  const transfer = mapManagerTransferDoc(
    transferSnap.id,
    transferSnap.data() as Record<string, unknown>,
  );
  if (transfer.status !== "pending") {
    throw new Error(`This handover invite was already ${transfer.status}.`);
  }
  if (transfer.expiresAt <= Date.now()) {
    throw new Error("This handover invite has expired.");
  }
  return transfer;
}

export async function initiateManagerTransfer(
  db: Firestore,
  params: {
    messId: string;
    messName: string;
    fromUid: string;
    fromName: string;
    targetUid: string | null;
    targetEmail: string | null;
    targetPhone: string | null;
    targetMemberId: string | null;
    targetName: string;
    targetMonthKey: string;
    currentMonthKey: string;
  },
): Promise<{ transferId: string; handoverCode: string }> {
  const transferRef = doc(
    collection(db, "messes", params.messId, "managerTransfers"),
  );
  const handoverCode = generateHandoverCode();
  const normalizedEmail = params.targetEmail
    ? params.targetEmail.trim().toLowerCase()
    : null;
  const normalizedPhone = params.targetPhone
    ? normalizePhoneNumber(params.targetPhone)
    : null;
  const expiresAt = Timestamp.fromMillis(Date.now() + 7 * 24 * 60 * 60 * 1000);

  const batch = writeBatch(db);
  batch.set(transferRef, {
    id: transferRef.id,
    messId: params.messId,
    messName: params.messName.trim(),
    fromUid: params.fromUid,
    fromName: params.fromName.trim(),
    targetUid: params.targetUid,
    targetEmail: normalizedEmail,
    targetPhone: normalizedPhone,
    targetMemberId: params.targetMemberId,
    targetName: params.targetName.trim(),
    targetMonthKey: params.targetMonthKey,
    handoverCode,
    status: "pending",
    acceptedByUid: null,
    createdAt: serverTimestamp(),
    expiresAt,
    acceptedAt: null,
  });

  batch.set(doc(db, "managerTransferCodes", handoverCode), {
    code: handoverCode,
    messId: params.messId,
    transferId: transferRef.id,
    messName: params.messName.trim(),
    targetMonthKey: params.targetMonthKey,
    active: true,
    createdAt: serverTimestamp(),
  });

  const logRef = doc(
    collection(
      db,
      "messes",
      params.messId,
      "months",
      params.currentMonthKey,
      "logs",
    ),
  );
  batch.set(logRef, {
    monthKey: params.currentMonthKey,
    action: "manager_transfer_initiated" satisfies AuditActionType,
    summary: `Initiated Manager handover invite for ${params.targetName.trim()} (effective ${params.targetMonthKey})`,
    actorUid: params.fromUid,
    actorName: params.fromName.trim(),
    metadata: {
      targetName: params.targetName.trim(),
      targetMonthKey: params.targetMonthKey,
    },
    createdAt: serverTimestamp(),
  });

  await batch.commit();
  return { transferId: transferRef.id, handoverCode };
}

export async function cancelManagerTransfer(
  db: Firestore,
  params: {
    messId: string;
    transferId: string;
    handoverCode: string;
    targetName: string;
    monthKey: string;
    actorUid: string;
    actorName: string;
  },
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(
    doc(db, "messes", params.messId, "managerTransfers", params.transferId),
    { status: "cancelled" },
  );
  batch.update(doc(db, "managerTransferCodes", params.handoverCode), {
    active: false,
  });

  const logRef = doc(
    collection(db, "messes", params.messId, "months", params.monthKey, "logs"),
  );
  batch.set(logRef, {
    monthKey: params.monthKey,
    action: "manager_transfer_cancelled" satisfies AuditActionType,
    summary: `Cancelled pending Manager handover invite for ${params.targetName}`,
    actorUid: params.actorUid,
    actorName: params.actorName,
    metadata: { targetName: params.targetName },
    createdAt: serverTimestamp(),
  });

  await batch.commit();
}

export async function acceptManagerTransfer(
  db: Firestore,
  params: {
    messId: string;
    transferId: string;
    handoverCode?: string;
    fallbackMonthKey?: string;
    actor: {
      uid: string;
      displayName: string;
      email: string | null;
      emailVerified: boolean;
      phoneNumber: string | null;
    };
  },
): Promise<{
  messId: string;
  messName: string;
  targetMonthKey: string;
  newManagerName: string;
}> {
  return runTransaction(db, async (tx) => {
    const messRef = doc(db, "messes", params.messId);
    const transferRef = doc(
      db,
      "messes",
      params.messId,
      "managerTransfers",
      params.transferId,
    );

    const [messSnap, transferSnap] = await Promise.all([
      tx.get(messRef),
      tx.get(transferRef),
    ]);

    if (!messSnap.exists()) {
      throw new Error("Mess workspace no longer exists.");
    }
    if (!transferSnap.exists()) {
      throw new Error("Manager promotion invite not found.");
    }

    const messData = messSnap.data();
    const transfer = mapManagerTransferDoc(
      transferSnap.id,
      transferSnap.data() as Record<string, unknown>,
    );

    if (transfer.status !== "pending") {
      throw new Error(`This promotion invite has already been ${transfer.status}.`);
    }
    if (transfer.expiresAt <= Date.now()) {
      throw new Error("This promotion invite has expired.");
    }

    const oldManagerUid = String(messData.managerUid ?? "");
    const oldManagerName = String(messData.managerName ?? transfer.fromName);
    if (!oldManagerUid || transfer.fromUid !== oldManagerUid) {
      throw new Error("The sender is no longer the active Manager of this mess.");
    }
    if (oldManagerUid === params.actor.uid) {
      throw new Error("Current Manager cannot accept their own transfer.");
    }

    const codeMatches =
      Boolean(params.handoverCode) &&
      params.handoverCode!.trim().toUpperCase() === transfer.handoverCode;

    if (transfer.targetUid) {
      if (params.actor.uid !== transfer.targetUid) {
        throw new Error(
          "This Manager promotion is locked to another joined user account.",
        );
      }
    } else if (!isMatchingTransferRecipient(transfer, params.actor) && !codeMatches) {
      throw new Error(
        "Your signed-in account does not match the nominated email or phone recipient.",
      );
    }

    const codeRef = doc(db, "managerTransferCodes", transfer.handoverCode);
    const oldMembershipRef = doc(
      db,
      "messes",
      params.messId,
      "memberships",
      oldManagerUid,
    );
    const newMembershipRef = doc(
      db,
      "messes",
      params.messId,
      "memberships",
      params.actor.uid,
    );
    const inviteCode =
      typeof messData.inviteCode === "string" ? messData.inviteCode : "";
    const inviteRef = inviteCode ? doc(db, "invites", inviteCode) : null;
    const targetMonthRef = doc(
      db,
      "messes",
      params.messId,
      "months",
      transfer.targetMonthKey,
    );
    const newUserMessRef = doc(
      db,
      "users",
      params.actor.uid,
      "messRefs",
      params.messId,
    );

    const [
      codeSnap,
      oldMemSnap,
      newMemSnap,
      inviteSnap,
      targetMonthSnap,
      newUserMessSnap,
    ] = await Promise.all([
      tx.get(codeRef),
      tx.get(oldMembershipRef),
      tx.get(newMembershipRef),
      inviteRef ? tx.get(inviteRef) : Promise.resolve(null),
      tx.get(targetMonthRef),
      tx.get(newUserMessRef),
    ]);

    if (!codeSnap.exists() || !codeSnap.data().active) {
      throw new Error("This handover invite code is no longer active.");
    }

    let logMonthKey = transfer.targetMonthKey;
    if (!targetMonthSnap.exists() && params.fallbackMonthKey) {
      const fbRef = doc(
        db,
        "messes",
        params.messId,
        "months",
        params.fallbackMonthKey,
      );
      const fbSnap = await tx.get(fbRef);
      if (fbSnap.exists()) {
        logMonthKey = params.fallbackMonthKey;
      }
    }

    const newManagerName =
      params.actor.displayName.trim() || transfer.targetName;
    const messName = String(messData.name ?? transfer.messName);

    tx.update(messRef, {
      managerUid: params.actor.uid,
      managerName: newManagerName,
      lastTransferId: transfer.id,
      updatedAt: serverTimestamp(),
    });

    if (oldMemSnap.exists()) {
      tx.update(oldMembershipRef, {
        role: "member",
      });
    }

    if (newMemSnap.exists()) {
      const existingData = newMemSnap.data();
      tx.update(newMembershipRef, {
        role: "manager",
        displayName: newManagerName,
        linkedMemberId:
          existingData.linkedMemberId ?? transfer.targetMemberId ?? null,
      });
    } else {
      tx.set(newMembershipRef, {
        uid: params.actor.uid,
        role: "manager",
        displayName: newManagerName,
        linkedMemberId: transfer.targetMemberId ?? null,
        joinSource: "manager_transfer",
        inviteCodeUsed: null,
        joinedAt: serverTimestamp(),
      });
    }

    if (inviteRef && inviteSnap?.exists()) {
      tx.update(inviteRef, {
        managerUid: params.actor.uid,
      });
    }

    tx.update(transferRef, {
      status: "accepted",
      acceptedByUid: params.actor.uid,
      acceptedAt: serverTimestamp(),
    });

    tx.update(codeRef, {
      active: false,
    });

    if (targetMonthSnap.exists()) {
      tx.update(targetMonthRef, {
        managerUid: params.actor.uid,
        managerName: newManagerName,
        updatedAt: serverTimestamp(),
      });
    }

    if (newUserMessSnap.exists()) {
      tx.update(newUserMessRef, {
        messName,
        role: "manager",
      });
    } else {
      tx.set(newUserMessRef, {
        messId: params.messId,
        messName,
        role: "manager",
        joinedAt: serverTimestamp(),
      });
    }

    tx.set(
      doc(db, "users", params.actor.uid),
      {
        activeMessId: params.messId,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );

    const logRef = doc(
      collection(db, "messes", params.messId, "months", logMonthKey, "logs"),
    );
    tx.set(logRef, {
      monthKey: logMonthKey,
      action: "manager_transferred" satisfies AuditActionType,
      summary: `Manager role transferred from ${oldManagerName} to ${newManagerName} (${transfer.targetMonthKey})`,
      actorUid: params.actor.uid,
      actorName: newManagerName,
      metadata: {
        fromUid: oldManagerUid,
        toUid: params.actor.uid,
        targetMonthKey: transfer.targetMonthKey,
      },
      createdAt: serverTimestamp(),
    });

    return {
      messId: params.messId,
      messName,
      targetMonthKey: transfer.targetMonthKey,
      newManagerName,
    };
  });
}
