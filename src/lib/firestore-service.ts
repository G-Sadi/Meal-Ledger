import {
  collection,
  collectionGroup,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import type { ParsedMessCsv } from "@/lib/csv-parser";
import {
  formatDateIso,
  formatMonthKey,
  formatMonthLabel,
  getDaysInMonth,
} from "@/lib/meal-math";
import { generateInviteCode, pickAvatarColor, slugifyMemberId } from "@/lib/utils";
import type {
  AuditActionType,
  CurrencySymbol,
  EmailInvite,
  MealDaysMap,
  MealType,
  MemberStatus,
  MessWorkspace,
  RosterMember,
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
    displayName: string | null;
    photoURL: string | null;
  },
): Promise<void> {
  const userRef = doc(db, "users", user.uid);
  const existing = await getDoc(userRef);
  const displayName = user.displayName?.trim() || user.email?.split("@")[0] || "Mess User";

  if (!existing.exists()) {
    await setDoc(userRef, {
      uid: user.uid,
      email: user.email ? user.email.toLowerCase() : null,
      displayName,
      photoURL: user.photoURL ?? null,
      activeMessId: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    await updateDoc(userRef, {
      email: user.email ? user.email.toLowerCase() : null,
      displayName,
      photoURL: user.photoURL ?? null,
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
    items: string;
    shopperMemberId: string | null;
    shopperName: string;
    currency: CurrencySymbol;
    actorUid: string;
    actorName: string;
  },
): Promise<void> {
  const bazarRef = doc(
    collection(db, "messes", params.messId, "months", params.monthKey, "bazar"),
  );
  const logRef = doc(
    collection(db, "messes", params.messId, "months", params.monthKey, "logs"),
  );

  const batch = writeBatch(db);
  batch.set(bazarRef, {
    monthKey: params.monthKey,
    day: params.day,
    dateIso: formatDateIso(params.year, params.month, params.day),
    amount: Number(params.amount.toFixed(2)),
    items: params.items.trim(),
    shopperMemberId: params.shopperMemberId,
    shopperName: params.shopperName.trim(),
    createdByUid: params.actorUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(logRef, {
    monthKey: params.monthKey,
    action: "bazar_added" satisfies AuditActionType,
    summary: `Added Bazar ${params.currency}${params.amount.toFixed(2)} (Day ${params.day}): ${params.items.trim()} (${params.shopperName.trim()})`,
    actorUid: params.actorUid,
    actorName: params.actorName,
    metadata: { day: params.day, amount: Number(params.amount.toFixed(2)) },
    createdAt: serverTimestamp(),
  });

  await batch.commit();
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

  const batch = writeBatch(db);
  batch.update(bazarRef, {
    day: params.day,
    dateIso: formatDateIso(params.year, params.month, params.day),
    amount: Number(params.amount.toFixed(2)),
    items: params.items.trim(),
    shopperMemberId: params.shopperMemberId,
    shopperName: params.shopperName.trim(),
    updatedAt: serverTimestamp(),
  });

  batch.set(logRef, {
    monthKey: params.monthKey,
    action: "bazar_updated" satisfies AuditActionType,
    summary: `Updated Day ${params.day} Bazar to ${params.currency}${params.amount.toFixed(2)}: ${params.items.trim()}`,
    actorUid: params.actorUid,
    actorName: params.actorName,
    metadata: { entryId: params.entryId, day: params.day, amount: params.amount },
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
    summary: `Removed Day ${params.day} Bazar ${params.currency}${params.amount.toFixed(2)} (${params.items})`,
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
    day: number;
    note: string;
    currency: CurrencySymbol;
    actorUid: string;
    actorName: string;
  },
): Promise<void> {
  const depRef = doc(
    collection(db, "messes", params.messId, "months", params.monthKey, "deposits"),
  );
  const logRef = doc(
    collection(db, "messes", params.messId, "months", params.monthKey, "logs"),
  );

  const batch = writeBatch(db);
  batch.set(depRef, {
    monthKey: params.monthKey,
    memberId: params.memberId,
    installmentLabel: params.installmentLabel.trim(),
    amount: Number(params.amount.toFixed(2)),
    day: params.day,
    note: params.note.trim(),
    createdByUid: params.actorUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(logRef, {
    monthKey: params.monthKey,
    action: "deposit_added" satisfies AuditActionType,
    summary: `Recorded ${params.installmentLabel.trim()} ${params.currency}${params.amount.toFixed(2)} for ${params.memberName}`,
    actorUid: params.actorUid,
    actorName: params.actorName,
    metadata: { memberId: params.memberId, amount: params.amount },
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
    summary: `Deleted ${params.installmentLabel} ${params.currency}${params.amount.toFixed(2)} for ${params.memberName}`,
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

  const logRef = doc(
    collection(db, "messes", params.messId, "months", params.monthKey, "logs"),
  );
  batch.set(logRef, {
    monthKey: params.monthKey,
    action: "member_added" satisfies AuditActionType,
    summary: `Added member ${params.displayName.trim()}${normalizedEmail ? " (with email invite)" : ""}`,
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
