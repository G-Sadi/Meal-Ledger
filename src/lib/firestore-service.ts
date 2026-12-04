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
import {
  buildUserContactKeys,
  parseContactLookupInput,
  type ParsedContactLookup,
} from "@/lib/contact-directory";
import type { ParsedMessCsv } from "@/lib/csv-parser";
import { isMatchingTransferRecipient } from "@/lib/handover-logic";
import {
  formatDateIso,
  formatMonthKey,
  formatMonthLabel,
  getDaysInMonth,
} from "@/lib/meal-math";
import {
  assertUserNotInMess,
  canAddRegisteredUserToMess,
  canLeaveMess,
  canRemoveMessMember,
} from "@/lib/mess-lock";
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
  ContactDirectoryEntry,
  CurrencySymbol,
  DepositEntryKind,
  EmailInvite,
  InitialRoommateInput,
  ManagerTransfer,
  MealDaysMap,
  MealType,
  MemberStatus,
  MessMembership,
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

export async function lookupContactInDirectory(
  db: Firestore,
  rawContact: string,
): Promise<{
  parsed: ParsedContactLookup;
  entry: ContactDirectoryEntry | null;
}> {
  const parsed = parseContactLookupInput(rawContact);
  if (!parsed) {
    throw new Error(
      "Enter a valid email address or phone number (e.g. name@example.com or 01712345678).",
    );
  }
  const snap = await getDoc(doc(db, "contactDirectory", parsed.contactKey));
  if (!snap.exists()) {
    return { parsed, entry: null };
  }
  const data = snap.data();
  return {
    parsed,
    entry: {
      contactKey: snap.id,
      uid: String(data.uid ?? ""),
      displayName: String(data.displayName ?? "Registered User"),
      contactType: data.contactType === "phone" ? "phone" : "email",
      activeMessId:
        typeof data.activeMessId === "string" ? data.activeMessId : null,
      updatedAt: timestampToMillis(data.updatedAt),
    },
  };
}

export async function syncUserContactDirectory(
  db: Firestore,
  params: {
    uid: string;
    displayName: string;
    email?: string | null;
    phoneNumber?: string | null;
    activeMessId: string | null;
  },
): Promise<void> {
  const keys = buildUserContactKeys({
    email: params.email,
    phoneNumber: params.phoneNumber,
  });
  if (keys.length === 0) return;

  const batch = writeBatch(db);
  for (const item of keys) {
    batch.set(doc(db, "contactDirectory", item.contactKey), {
      uid: params.uid,
      displayName: params.displayName.trim() || "Mess User",
      contactType: item.contactType,
      activeMessId: params.activeMessId,
      updatedAt: serverTimestamp(),
    });
  }
  await batch.commit();
}

export async function syncMyPrivateMemberContact(
  db: Firestore,
  params: {
    messId: string;
    uid: string;
    email?: string | null;
    phoneNumber?: string | null;
  },
): Promise<void> {
  const keys = buildUserContactKeys({
    email: params.email,
    phoneNumber: params.phoneNumber,
  });
  await setDoc(
    doc(db, "messes", params.messId, "privateMemberContacts", params.uid),
    {
      uid: params.uid,
      contactKeys: keys.map((k) => k.contactKey),
      updatedAt: serverTimestamp(),
    },
  );
}

async function fetchUserLockState(
  db: Firestore,
  uid: string,
): Promise<{
  exists: boolean;
  displayName: string;
  email: string | null;
  phoneNumber: string | null;
  activeMessId: string | null;
  activeMessName: string | null;
}> {
  const userSnap = await getDoc(doc(db, "users", uid));
  if (!userSnap.exists()) {
    return {
      exists: false,
      displayName: "Mess User",
      email: null,
      phoneNumber: null,
      activeMessId: null,
      activeMessName: null,
    };
  }
  const data = userSnap.data();
  const activeMessId =
    typeof data.activeMessId === "string" ? data.activeMessId : null;
  let activeMessName: string | null = null;
  if (activeMessId) {
    const refSnap = await getDoc(doc(db, "users", uid, "messRefs", activeMessId));
    if (refSnap.exists()) {
      const refName = refSnap.data().messName;
      if (typeof refName === "string" && refName.trim()) {
        activeMessName = refName.trim();
      }
    }
  }
  return {
    exists: true,
    displayName:
      typeof data.displayName === "string" && data.displayName.trim()
        ? data.displayName.trim()
        : "Mess User",
    email: typeof data.email === "string" ? data.email : null,
    phoneNumber: typeof data.phoneNumber === "string" ? data.phoneNumber : null,
    activeMessId,
    activeMessName,
  };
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

  const resolvedEmail = existing.exists()
    ? (lowerEmail ??
      (typeof existingData?.email === "string" ? existingData.email : null))
    : lowerEmail;
  const resolvedPhone = existing.exists()
    ? (normalizedPhone ??
      (typeof existingData?.phoneNumber === "string"
        ? existingData.phoneNumber
        : null))
    : normalizedPhone;
  const resolvedActiveMessId =
    existing.exists() && typeof existingData?.activeMessId === "string"
      ? existingData.activeMessId
      : null;

  const batch = writeBatch(db);
  if (!existing.exists()) {
    batch.set(userRef, {
      uid: user.uid,
      email: resolvedEmail,
      phoneNumber: resolvedPhone,
      displayName,
      photoURL: user.photoURL ?? null,
      activeMessId: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(userRef, {
      email: resolvedEmail,
      phoneNumber: resolvedPhone,
      displayName,
      photoURL: user.photoURL ?? existingData?.photoURL ?? null,
      updatedAt: serverTimestamp(),
    });
  }

  const keys = buildUserContactKeys({
    email: resolvedEmail,
    phoneNumber: resolvedPhone,
  });
  for (const item of keys) {
    batch.set(doc(db, "contactDirectory", item.contactKey), {
      uid: user.uid,
      displayName,
      contactType: item.contactType,
      activeMessId: resolvedActiveMessId,
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit();

  if (resolvedActiveMessId && keys.length > 0) {
    void syncMyPrivateMemberContact(db, {
      messId: resolvedActiveMessId,
      uid: user.uid,
      email: resolvedEmail,
      phoneNumber: resolvedPhone,
    }).catch(() => {});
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

export async function attachRegisteredUserToMessMember(
  db: Firestore,
  params: {
    messId: string;
    messName: string;
    targetUid: string;
    memberId: string;
    fallbackDisplayName?: string;
    joinSource?: "manager_added" | "creator";
  },
): Promise<void> {
  const targetUserRef = doc(db, "users", params.targetUid);
  const membershipRef = doc(
    db,
    "messes",
    params.messId,
    "memberships",
    params.targetUid,
  );
  const [targetUserSnap, membershipSnap] = await Promise.all([
    getDoc(targetUserRef),
    getDoc(membershipRef),
  ]);

  if (!targetUserSnap.exists()) {
    throw new Error("Registered user profile was not found.");
  }

  const targetData = targetUserSnap.data();
  const targetDisplayName =
    typeof targetData.displayName === "string" && targetData.displayName.trim()
      ? targetData.displayName.trim()
      : params.fallbackDisplayName?.trim() || "Member";
  const targetActiveMessId =
    typeof targetData.activeMessId === "string" ? targetData.activeMessId : null;

  const lockCheck = canAddRegisteredUserToMess(
    {
      uid: params.targetUid,
      displayName: targetDisplayName,
      activeMessId: targetActiveMessId,
    },
    params.messId,
  );
  if (!lockCheck.ok) {
    throw new Error(lockCheck.reason);
  }

  const targetEmail =
    typeof targetData.email === "string" ? targetData.email : null;
  const targetPhone =
    typeof targetData.phoneNumber === "string" ? targetData.phoneNumber : null;
  const contactKeys = buildUserContactKeys({
    email: targetEmail,
    phoneNumber: targetPhone,
  });

  const batch = writeBatch(db);
  if (!membershipSnap.exists()) {
    batch.set(membershipRef, {
      uid: params.targetUid,
      role: "member",
      displayName: targetDisplayName,
      linkedMemberId: params.memberId,
      joinSource: params.joinSource ?? "manager_added",
      inviteCodeUsed: null,
      joinedAt: serverTimestamp(),
    });
  } else {
    batch.update(membershipRef, {
      linkedMemberId:
        membershipSnap.data().linkedMemberId ?? params.memberId,
    });
  }

  batch.set(doc(db, "users", params.targetUid, "messRefs", params.messId), {
    messId: params.messId,
    messName: params.messName.trim(),
    role: membershipSnap.exists()
      ? String(membershipSnap.data().role ?? "member")
      : "member",
    joinedAt: serverTimestamp(),
  });

  batch.update(targetUserRef, {
    activeMessId: params.messId,
    updatedAt: serverTimestamp(),
  });

  batch.set(
    doc(db, "messes", params.messId, "privateMemberContacts", params.targetUid),
    {
      uid: params.targetUid,
      contactKeys: contactKeys.map((k) => k.contactKey),
      updatedAt: serverTimestamp(),
    },
  );

  for (const item of contactKeys) {
    batch.set(doc(db, "contactDirectory", item.contactKey), {
      uid: params.targetUid,
      displayName: targetDisplayName,
      contactType: item.contactType,
      activeMessId: params.messId,
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit();
}

export async function createMessWorkspace(
  db: Firestore,
  params: {
    uid: string;
    managerName: string;
    managerEmail?: string | null;
    managerPhone?: string | null;
    name: string;
    currency: CurrencySymbol;
    initialMemberNames?: string[];
    initialRoommates?: InitialRoommateInput[];
  },
): Promise<{ messId: string; warnings: string[] }> {
  const lockState = await fetchUserLockState(db, params.uid);
  const lockCheck = assertUserNotInMess({
    activeMessId: lockState.activeMessId,
    activeMessName: lockState.activeMessName,
    actionLabel: "create a new Mess",
  });
  if (!lockCheck.ok) {
    throw new Error(lockCheck.reason);
  }

  const messRef = doc(collection(db, "messes"));
  const messId = messRef.id;
  const messNameTrimmed = params.name.trim();
  const managerNameTrimmed = params.managerName.trim() || lockState.displayName;
  const inviteCode = generateInviteCode();
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const monthKey = formatMonthKey(year, month);

  interface PlannedRosterRow {
    displayName: string;
    roommate?: InitialRoommateInput;
  }

  const plannedRows: PlannedRosterRow[] = [];
  if (params.initialRoommates) {
    plannedRows.push({ displayName: managerNameTrimmed });
    for (const r of params.initialRoommates) {
      const cleanedName = r.displayName.trim();
      if (!cleanedName) continue;
      if (r.registeredUid && r.registeredUid === params.uid) continue;
      plannedRows.push({ displayName: cleanedName, roommate: r });
    }
  } else if (params.initialMemberNames && params.initialMemberNames.length > 0) {
    for (const rawName of params.initialMemberNames) {
      const cleaned = rawName.trim();
      if (cleaned) plannedRows.push({ displayName: cleaned });
    }
    if (plannedRows.length === 0) {
      plannedRows.push({ displayName: managerNameTrimmed });
    }
  } else {
    plannedRows.push({ displayName: managerNameTrimmed });
  }

  const batch = writeBatch(db);

  batch.set(messRef, {
    name: messNameTrimmed,
    currency: params.currency,
    managerUid: params.uid,
    managerName: managerNameTrimmed,
    inviteCode,
    inviteActive: true,
    lastTransferId: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, "invites", inviteCode), {
    code: inviteCode,
    messId,
    messName: messNameTrimmed,
    managerUid: params.uid,
    active: true,
    createdAt: serverTimestamp(),
  });

  const usedIds = new Set<string>();
  const createdMemberIds: string[] = [];
  const deferredRegisteredAttachments: Array<{
    memberId: string;
    roommate: InitialRoommateInput;
  }> = [];

  plannedRows.forEach((row, idx) => {
    const displayName = row.displayName;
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

    const roommate = row.roommate;
    if (roommate?.registeredUid) {
      deferredRegisteredAttachments.push({
        memberId: candidateId,
        roommate,
      });
    } else if (roommate) {
      const lowerEmail = roommate.email?.trim().toLowerCase();
      if (lowerEmail) {
        batch.set(doc(db, "messes", messId, "emailInvites", lowerEmail), {
          email: lowerEmail,
          memberId: candidateId,
          messId,
          messName: messNameTrimmed,
          createdAt: serverTimestamp(),
        });
      }
      const normalizedPhone = roommate.phone?.trim()
        ? normalizePhoneNumber(roommate.phone)
        : null;
      if (normalizedPhone) {
        batch.set(doc(db, "messes", messId, "phoneInvites", normalizedPhone), {
          phoneNumber: normalizedPhone,
          memberId: candidateId,
          messId,
          messName: messNameTrimmed,
          createdAt: serverTimestamp(),
        });
      }
    }
  });

  batch.set(doc(db, "messes", messId, "memberships", params.uid), {
    uid: params.uid,
    role: "manager",
    displayName: managerNameTrimmed,
    linkedMemberId: createdMemberIds[0] ?? null,
    joinSource: "creator",
    inviteCodeUsed: null,
    joinedAt: serverTimestamp(),
  });

  batch.set(doc(db, "users", params.uid, "messRefs", messId), {
    messId,
    messName: messNameTrimmed,
    role: "manager",
    joinedAt: serverTimestamp(),
  });

  batch.set(
    doc(db, "users", params.uid),
    {
      activeMessId: messId,
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );

  const creatorContactKeys = buildUserContactKeys({
    email: params.managerEmail ?? lockState.email,
    phoneNumber: params.managerPhone ?? lockState.phoneNumber,
  });
  batch.set(
    doc(db, "messes", messId, "privateMemberContacts", params.uid),
    {
      uid: params.uid,
      contactKeys: creatorContactKeys.map((k) => k.contactKey),
      updatedAt: serverTimestamp(),
    },
  );
  for (const item of creatorContactKeys) {
    batch.set(doc(db, "contactDirectory", item.contactKey), {
      uid: params.uid,
      displayName: managerNameTrimmed,
      contactType: item.contactType,
      activeMessId: messId,
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, "messes", messId, "months", monthKey), {
    monthKey,
    year,
    month,
    label: formatMonthLabel(year, month),
    managerUid: params.uid,
    managerName: managerNameTrimmed,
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
    summary: `Created workspace "${messNameTrimmed}" (${formatMonthLabel(year, month)})`,
    actorUid: params.uid,
    actorName: managerNameTrimmed,
    metadata: { monthKey },
    createdAt: serverTimestamp(),
  });

  await batch.commit();

  const warnings: string[] = [];
  for (const item of deferredRegisteredAttachments) {
    try {
      await attachRegisteredUserToMessMember(db, {
        messId,
        messName: messNameTrimmed,
        targetUid: item.roommate.registeredUid!,
        memberId: item.memberId,
        fallbackDisplayName: item.roommate.displayName,
        joinSource: "manager_added",
      });
    } catch (err) {
      warnings.push(
        err instanceof Error
          ? `${item.roommate.displayName}: ${err.message}`
          : `Could not attach ${item.roommate.displayName}.`,
      );
    }
  }

  return { messId, warnings };
}

export async function joinMessByInviteCode(
  db: Firestore,
  params: {
    uid: string;
    displayName: string;
    inviteCode: string;
  },
): Promise<{ messId: string; messName: string }> {
  const lockState = await fetchUserLockState(db, params.uid);
  const lockCheck = assertUserNotInMess({
    activeMessId: lockState.activeMessId,
    activeMessName: lockState.activeMessName,
    actionLabel: "join another Mess",
  });
  if (!lockCheck.ok) {
    throw new Error(lockCheck.reason);
  }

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

  const contactKeys = buildUserContactKeys({
    email: lockState.email,
    phoneNumber: lockState.phoneNumber,
  });
  const trimmedName = params.displayName.trim() || lockState.displayName;

  const batch = writeBatch(db);
  if (!existingMembership.exists()) {
    batch.set(membershipRef, {
      uid: params.uid,
      role: "member",
      displayName: trimmedName,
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

  batch.set(doc(db, "messes", messId, "privateMemberContacts", params.uid), {
    uid: params.uid,
    contactKeys: contactKeys.map((k) => k.contactKey),
    updatedAt: serverTimestamp(),
  });
  for (const item of contactKeys) {
    batch.set(doc(db, "contactDirectory", item.contactKey), {
      uid: params.uid,
      displayName: trimmedName,
      contactType: item.contactType,
      activeMessId: messId,
      updatedAt: serverTimestamp(),
    });
  }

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
  const lockState = await fetchUserLockState(db, uid);
  const lockCheck = assertUserNotInMess({
    activeMessId: lockState.activeMessId,
    activeMessName: lockState.activeMessName,
    actionLabel: "accept an email Mess invite",
  });
  if (!lockCheck.ok) {
    throw new Error(lockCheck.reason);
  }

  const membershipRef = doc(db, "messes", invite.messId, "memberships", uid);
  const existing = await getDoc(membershipRef);
  const contactKeys = buildUserContactKeys({
    email: lockState.email,
    phoneNumber: lockState.phoneNumber,
  });
  const trimmedName = displayName.trim() || lockState.displayName;

  const batch = writeBatch(db);
  if (!existing.exists()) {
    batch.set(membershipRef, {
      uid,
      role: "member",
      displayName: trimmedName,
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

  batch.set(doc(db, "messes", invite.messId, "privateMemberContacts", uid), {
    uid,
    contactKeys: contactKeys.map((k) => k.contactKey),
    updatedAt: serverTimestamp(),
  });
  for (const item of contactKeys) {
    batch.set(doc(db, "contactDirectory", item.contactKey), {
      uid,
      displayName: trimmedName,
      contactType: item.contactType,
      activeMessId: invite.messId,
      updatedAt: serverTimestamp(),
    });
  }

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
  const lockState = await fetchUserLockState(db, uid);
  const lockCheck = assertUserNotInMess({
    activeMessId: lockState.activeMessId,
    activeMessName: lockState.activeMessName,
    actionLabel: "accept a phone Mess invite",
  });
  if (!lockCheck.ok) {
    throw new Error(lockCheck.reason);
  }

  const membershipRef = doc(db, "messes", invite.messId, "memberships", uid);
  const existing = await getDoc(membershipRef);
  const contactKeys = buildUserContactKeys({
    email: lockState.email,
    phoneNumber: lockState.phoneNumber,
  });
  const trimmedName = displayName.trim() || lockState.displayName;

  const batch = writeBatch(db);
  if (!existing.exists()) {
    batch.set(membershipRef, {
      uid,
      role: "member",
      displayName: trimmedName,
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

  batch.set(doc(db, "messes", invite.messId, "privateMemberContacts", uid), {
    uid,
    contactKeys: contactKeys.map((k) => k.contactKey),
    updatedAt: serverTimestamp(),
  });
  for (const item of contactKeys) {
    batch.set(doc(db, "contactDirectory", item.contactKey), {
      uid,
      displayName: trimmedName,
      contactType: item.contactType,
      activeMessId: invite.messId,
      updatedAt: serverTimestamp(),
    });
  }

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
    registeredUid?: string;
    existingMembers: RosterMember[];
    actorUid: string;
    actorName: string;
  },
): Promise<string> {
  if (params.registeredUid) {
    const userSnap = await getDoc(doc(db, "users", params.registeredUid));
    if (!userSnap.exists()) {
      throw new Error("Registered account no longer exists.");
    }
    const userData = userSnap.data();
    const lockCheck = canAddRegisteredUserToMess(
      {
        uid: params.registeredUid,
        displayName: String(userData.displayName ?? params.displayName),
        activeMessId:
          typeof userData.activeMessId === "string"
            ? userData.activeMessId
            : null,
      },
      params.messId,
    );
    if (!lockCheck.ok) {
      throw new Error(lockCheck.reason);
    }
  }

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
  if (!params.registeredUid && normalizedEmail) {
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
  if (!params.registeredUid && normalizedPhone) {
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

  const inviteSuffix = params.registeredUid
    ? " (linked registered account)"
    : normalizedEmail && normalizedPhone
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
    metadata: { memberId, registeredUid: params.registeredUid ?? null },
    createdAt: serverTimestamp(),
  });

  await batch.commit();

  if (params.registeredUid) {
    await attachRegisteredUserToMessMember(db, {
      messId: params.messId,
      messName: params.messName,
      targetUid: params.registeredUid,
      memberId,
      fallbackDisplayName: params.displayName,
      joinSource: "manager_added",
    });
  }

  return memberId;
}

export async function removeRosterMember(
  db: Firestore,
  params: {
    messId: string;
    monthKey: string;
    memberId: string;
    displayName: string;
    actorUid: string;
    actorName: string;
  },
): Promise<{ unlinkedUid: string | null }> {
  const messRef = doc(db, "messes", params.messId);
  const monthRef = doc(db, "messes", params.messId, "months", params.monthKey);
  const [messSnap, membershipsSnap, emailInvitesSnap, phoneInvitesSnap, monthSnap] =
    await Promise.all([
      getDoc(messRef),
      getDocs(collection(db, "messes", params.messId, "memberships")),
      getDocs(
        query(
          collection(db, "messes", params.messId, "emailInvites"),
          where("memberId", "==", params.memberId),
        ),
      ),
      getDocs(
        query(
          collection(db, "messes", params.messId, "phoneInvites"),
          where("memberId", "==", params.memberId),
        ),
      ),
      getDoc(monthRef),
    ]);

  if (!messSnap.exists()) {
    throw new Error("Mess workspace was not found.");
  }

  const managerUid = String(messSnap.data().managerUid ?? "");
  if (managerUid !== params.actorUid) {
    throw new Error("Only the active Meal Manager can remove a member.");
  }

  const memberships: MessMembership[] = membershipsSnap.docs.map((d) => {
    const data = d.data();
    return {
      uid: String(data.uid ?? d.id),
      role: data.role === "manager" ? "manager" : "member",
      displayName: String(data.displayName ?? "Member"),
      linkedMemberId:
        typeof data.linkedMemberId === "string" ? data.linkedMemberId : null,
      joinSource: String(data.joinSource ?? "invite_code") as MessMembership["joinSource"],
      inviteCodeUsed:
        typeof data.inviteCodeUsed === "string" ? data.inviteCodeUsed : null,
      joinedAt: timestampToMillis(data.joinedAt),
    };
  });

  const removalCheck = canRemoveMessMember({
    mess: { managerUid },
    targetMemberId: params.memberId,
    memberships,
  });
  if (!removalCheck.ok) {
    throw new Error(removalCheck.reason);
  }

  const linked = removalCheck.linkedMembership;
  let privateSnapExists = false;
  const existingContactRefs: Array<ReturnType<typeof doc>> = [];
  let clearUserActiveMess = false;

  if (linked) {
    const [privSnap, linkedUserSnap] = await Promise.all([
      getDoc(
        doc(db, "messes", params.messId, "privateMemberContacts", linked.uid),
      ),
      getDoc(doc(db, "users", linked.uid)),
    ]);

    privateSnapExists = privSnap.exists();
    clearUserActiveMess =
      linkedUserSnap.exists() &&
      linkedUserSnap.data().activeMessId === params.messId;

    const candidateKeys = new Set<string>();
    if (privSnap.exists() && Array.isArray(privSnap.data().contactKeys)) {
      for (const k of privSnap.data().contactKeys) {
        if (typeof k === "string" && k.trim()) {
          candidateKeys.add(k.trim());
        }
      }
    }
    if (linkedUserSnap.exists()) {
      const uData = linkedUserSnap.data();
      for (const k of buildUserContactKeys({
        email: typeof uData.email === "string" ? uData.email : null,
        phoneNumber:
          typeof uData.phoneNumber === "string" ? uData.phoneNumber : null,
      })) {
        candidateKeys.add(k.contactKey);
      }
    }

    if (candidateKeys.size > 0) {
      const contactSnaps = await Promise.all(
        Array.from(candidateKeys).map((k) =>
          getDoc(doc(db, "contactDirectory", k)),
        ),
      );
      for (const snap of contactSnaps) {
        if (
          snap.exists() &&
          snap.data().uid === linked.uid &&
          snap.data().activeMessId === params.messId
        ) {
          existingContactRefs.push(snap.ref);
        }
      }
    }
  }

  const batch = writeBatch(db);
  batch.delete(doc(db, "messes", params.messId, "members", params.memberId));
  batch.delete(
    doc(
      db,
      "messes",
      params.messId,
      "months",
      params.monthKey,
      "meals",
      params.memberId,
    ),
  );

  for (const invDoc of emailInvitesSnap.docs) {
    batch.delete(invDoc.ref);
  }
  for (const invDoc of phoneInvitesSnap.docs) {
    batch.delete(invDoc.ref);
  }

  if (monthSnap.exists()) {
    const existingUtility = monthSnap.data().utilityConfig as
      | UtilityConfig
      | undefined;
    if (existingUtility) {
      const nextCustomShares = { ...(existingUtility.customShares ?? {}) };
      delete nextCustomShares[params.memberId];
      batch.update(monthRef, {
        utilityConfig: {
          ...existingUtility,
          activeMemberIds: (existingUtility.activeMemberIds ?? []).filter(
            (id) => id !== params.memberId,
          ),
          customShares: nextCustomShares,
        },
        updatedAt: serverTimestamp(),
      });
    }
  }

  if (linked) {
    batch.delete(
      doc(db, "messes", params.messId, "memberships", linked.uid),
    );
    batch.delete(doc(db, "users", linked.uid, "messRefs", params.messId));
    if (clearUserActiveMess) {
      batch.update(doc(db, "users", linked.uid), {
        activeMessId: null,
        updatedAt: serverTimestamp(),
      });
    }
    if (privateSnapExists) {
      batch.delete(
        doc(db, "messes", params.messId, "privateMemberContacts", linked.uid),
      );
    }
    for (const cRef of existingContactRefs) {
      batch.update(cRef, {
        activeMessId: null,
        updatedAt: serverTimestamp(),
      });
    }
  }

  const logRef = doc(
    collection(db, "messes", params.messId, "months", params.monthKey, "logs"),
  );
  batch.set(logRef, {
    monthKey: params.monthKey,
    action: "member_removed" satisfies AuditActionType,
    summary: `Removed member ${params.displayName.trim()}${linked ? " and released linked account" : ""}`,
    actorUid: params.actorUid,
    actorName: params.actorName,
    metadata: {
      memberId: params.memberId,
      unlinkedUid: linked?.uid ?? null,
    },
    createdAt: serverTimestamp(),
  });

  await batch.commit();
  return { unlinkedUid: linked?.uid ?? null };
}

export async function leaveCurrentMess(
  db: Firestore,
  params: {
    messId: string;
    monthKey: string;
    uid: string;
    displayName: string;
    email?: string | null;
    phoneNumber?: string | null;
  },
): Promise<void> {
  const messRef = doc(db, "messes", params.messId);
  const membershipRef = doc(
    db,
    "messes",
    params.messId,
    "memberships",
    params.uid,
  );
  const userRef = doc(db, "users", params.uid);
  const privRef = doc(
    db,
    "messes",
    params.messId,
    "privateMemberContacts",
    params.uid,
  );
  const monthRef = doc(db, "messes", params.messId, "months", params.monthKey);

  const [messSnap, membershipSnap, userSnap, privSnap, monthSnap] =
    await Promise.all([
      getDoc(messRef),
      getDoc(membershipRef),
      getDoc(userRef),
      getDoc(privRef),
      getDoc(monthRef),
    ]);

  if (messSnap.exists()) {
    const leaveCheck = canLeaveMess({
      mess: { managerUid: String(messSnap.data().managerUid ?? "") },
      actorUid: params.uid,
    });
    if (!leaveCheck.ok) {
      throw new Error(leaveCheck.reason);
    }
  }

  const userData = userSnap.exists() ? userSnap.data() : null;
  const resolvedEmail =
    params.email?.trim().toLowerCase() ??
    (typeof userData?.email === "string"
      ? userData.email.trim().toLowerCase()
      : null);
  const resolvedPhone =
    (params.phoneNumber ? normalizePhoneNumber(params.phoneNumber) : null) ??
    (typeof userData?.phoneNumber === "string" ? userData.phoneNumber : null);

  const candidateKeys = new Set<string>(
    buildUserContactKeys({
      email: resolvedEmail,
      phoneNumber: resolvedPhone,
    }).map((k) => k.contactKey),
  );
  if (privSnap.exists() && Array.isArray(privSnap.data().contactKeys)) {
    for (const k of privSnap.data().contactKeys) {
      if (typeof k === "string" && k.trim()) {
        candidateKeys.add(k.trim());
      }
    }
  }

  const [contactSnaps, emailInvSnap, phoneInvSnap] = await Promise.all([
    Promise.all(
      Array.from(candidateKeys).map((k) =>
        getDoc(doc(db, "contactDirectory", k)),
      ),
    ),
    resolvedEmail
      ? getDoc(
          doc(db, "messes", params.messId, "emailInvites", resolvedEmail),
        ).catch(() => null)
      : Promise.resolve(null),
    resolvedPhone
      ? getDoc(
          doc(db, "messes", params.messId, "phoneInvites", resolvedPhone),
        ).catch(() => null)
      : Promise.resolve(null),
  ]);

  const batch = writeBatch(db);
  if (membershipSnap.exists()) {
    batch.delete(membershipRef);
  }
  batch.delete(doc(db, "users", params.uid, "messRefs", params.messId));
  if (privSnap.exists()) {
    batch.delete(privRef);
  }
  if (emailInvSnap?.exists()) {
    batch.delete(emailInvSnap.ref);
  }
  if (phoneInvSnap?.exists()) {
    batch.delete(phoneInvSnap.ref);
  }
  if (userSnap.exists()) {
    batch.update(userRef, {
      activeMessId: null,
      updatedAt: serverTimestamp(),
    });
  }
  for (const snap of contactSnaps) {
    if (snap.exists() && snap.data().uid === params.uid) {
      batch.update(snap.ref, {
        activeMessId: null,
        updatedAt: serverTimestamp(),
      });
    }
  }

  if (messSnap.exists() && monthSnap.exists()) {
    const cleanName = params.displayName.trim() || "Member";
    const logRef = doc(
      collection(db, "messes", params.messId, "months", params.monthKey, "logs"),
    );
    batch.set(logRef, {
      monthKey: params.monthKey,
      action: "member_left" satisfies AuditActionType,
      summary: `${cleanName} left the Mess`,
      actorUid: params.uid,
      actorName: cleanName,
      metadata: {
        uid: params.uid,
        linkedMemberId: membershipSnap.exists()
          ? (membershipSnap.data().linkedMemberId ?? null)
          : null,
      },
      createdAt: serverTimestamp(),
    });
  }

  await batch.commit();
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

    const actorUserRef = doc(db, "users", params.actor.uid);
    const [messSnap, transferSnap, actorUserSnap] = await Promise.all([
      tx.get(messRef),
      tx.get(transferRef),
      tx.get(actorUserRef),
    ]);

    if (!messSnap.exists()) {
      throw new Error("Mess workspace no longer exists.");
    }
    if (!transferSnap.exists()) {
      throw new Error("Manager promotion invite not found.");
    }

    const actorActiveMessId =
      actorUserSnap.exists() &&
      typeof actorUserSnap.data().activeMessId === "string"
        ? actorUserSnap.data().activeMessId
        : null;
    if (actorActiveMessId && actorActiveMessId !== params.messId) {
      throw new Error(
        "You are already active in another Mess and cannot accept Manager promotion here until you leave your current Mess.",
      );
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
