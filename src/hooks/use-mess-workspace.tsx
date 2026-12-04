"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
} from "firebase/firestore";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/hooks/use-auth";
import {
  parseContactLookupInput,
  type ParsedContactLookup,
} from "@/lib/contact-directory";
import type { ParsedMessCsv } from "@/lib/csv-parser";
import { createInitialDemoState, type DemoStoreState } from "@/lib/demo-seed";
import { getFirebaseClients } from "@/lib/firebase";
import {
  acceptManagerTransfer as fsAcceptManagerTransfer,
  addBazarEntry as fsAddBazarEntry,
  addDepositEntry as fsAddDepositEntry,
  addRosterMember as fsAddRosterMember,
  assignEmailInvite as fsAssignEmailInvite,
  assignPhoneInvite as fsAssignPhoneInvite,
  cancelManagerTransfer as fsCancelManagerTransfer,
  createMessWorkspace as fsCreateMessWorkspace,
  createMonthDocument as fsCreateMonthDocument,
  deleteBazarEntry as fsDeleteBazarEntry,
  deleteDepositEntry as fsDeleteDepositEntry,
  findManagerTransferByCode as fsFindManagerTransferByCode,
  importCsvIntoMonth as fsImportCsvIntoMonth,
  initiateManagerTransfer as fsInitiateManagerTransfer,
  joinMessByInviteCode as fsJoinMessByInviteCode,
  leaveCurrentMess as fsLeaveCurrentMess,
  linkSelfMemberRow as fsLinkSelfMemberRow,
  lookupContactInDirectory as fsLookupContactInDirectory,
  mapManagerTransferDoc,
  removeRosterMember as fsRemoveRosterMember,
  setActiveMessOnProfile,
  syncUserMessRefRole as fsSyncUserMessRefRole,
  timestampToMillis,
  updateBazarEntry as fsUpdateBazarEntry,
  updateDepositEntry as fsUpdateDepositEntry,
  updateMealCell as fsUpdateMealCell,
  updateMemberStatus as fsUpdateMemberStatus,
  updateMessSettings as fsUpdateMessSettings,
  updateUtilityConfig as fsUpdateUtilityConfig,
} from "@/lib/firestore-service";
import {
  assertUserNotInMess,
  canAddRegisteredUserToMess,
  canLeaveMess,
  canRemoveMessMember,
} from "@/lib/mess-lock";
import {
  applyManagerHandoverTransition,
  canInitiateManagerTransfer,
  isMatchingTransferRecipient,
  resolveEffectiveUserRole,
} from "@/lib/handover-logic";
import {
  computeMonthLedger,
  formatDateIso,
  formatMonthKey,
  formatMonthLabel,
  getDaysInMonth,
  parseMonthKey,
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
  AuditLogEntry,
  BazarEntry,
  BazarEntryKind,
  ComputedMonthLedger,
  ContactDirectoryEntry,
  CurrencySymbol,
  DepositEntry,
  DepositEntryKind,
  EmailInvite,
  InitialRoommateInput,
  ManagerTransfer,
  MealDaysMap,
  MealType,
  MemberStatus,
  MessMembership,
  MessWorkspace,
  MonthDocument,
  PhoneInvite,
  RosterMember,
  UserRole,
  UtilityConfig,
} from "@/types/mess";

interface MessWorkspaceContextValue {
  loading: boolean;
  isDemoMode: boolean;
  mess: MessWorkspace | null;
  myMembership: MessMembership | null;
  memberships: MessMembership[];
  realRole: UserRole;
  effectiveRole: UserRole;
  isManagerEffective: boolean;
  previewAsMember: boolean;
  setPreviewAsMember: (val: boolean) => void;
  members: RosterMember[];
  emailInvites: EmailInvite[];
  phoneInvites: PhoneInvite[];
  managerTransfers: ManagerTransfer[];
  pendingTransfersForMe: ManagerTransfer[];
  months: MonthDocument[];
  activeMonth: MonthDocument | null;
  activeMonthKey: string;
  setActiveMonthKey: (monthKey: string) => void;
  bazarEntries: BazarEntry[];
  depositEntries: DepositEntry[];
  logs: AuditLogEntry[];
  ledger: ComputedMonthLedger | null;
  linkedMember: RosterMember | null;

  // Actions
  switchActiveMess: (messId: string) => Promise<void>;
  lookupContact: (rawContact: string) => Promise<{
    parsed: ParsedContactLookup;
    entry: ContactDirectoryEntry | null;
  }>;
  createMess: (params: {
    name: string;
    currency: CurrencySymbol;
    initialMemberNames?: string[];
    initialRoommates?: InitialRoommateInput[];
  }) => Promise<{ messId: string; warnings: string[] } | null>;
  joinByInviteCode: (inviteCode: string) => Promise<void>;
  linkSelfMember: (memberId: string) => Promise<void>;
  createMonth: (year: number, month: number) => Promise<void>;
  updateMealCell: (params: {
    memberId: string;
    memberName: string;
    day: number;
    mealType: MealType;
    newValue: number;
    skipUndoToast?: boolean;
  }) => Promise<void>;
  addBazar: (params: {
    day: number;
    amount: number;
    kind?: BazarEntryKind;
    items: string;
    shopperMemberId: string | null;
    shopperName: string;
    skipUndoToast?: boolean;
  }) => Promise<void>;
  editBazar: (params: {
    entryId: string;
    day: number;
    amount: number;
    kind?: BazarEntryKind;
    items: string;
    shopperMemberId: string | null;
    shopperName: string;
  }) => Promise<void>;
  removeBazar: (
    entry: BazarEntry,
    options?: { skipUndoToast?: boolean },
  ) => Promise<void>;
  addDeposit: (params: {
    memberId: string;
    installmentLabel: string;
    amount: number;
    kind?: DepositEntryKind;
    day: number;
    note: string;
    skipUndoToast?: boolean;
  }) => Promise<void>;
  editDeposit: (params: {
    depositId: string;
    memberId: string;
    installmentLabel: string;
    amount: number;
    kind?: DepositEntryKind;
    day: number;
    note: string;
  }) => Promise<void>;
  removeDeposit: (
    entry: DepositEntry,
    options?: { skipUndoToast?: boolean },
  ) => Promise<void>;
  saveUtilityConfig: (utilityConfig: UtilityConfig) => Promise<void>;
  addMember: (params: {
    displayName: string;
    emailInvite?: string;
    phoneInvite?: string;
    registeredUid?: string;
  }) => Promise<void>;
  removeMember: (member: RosterMember) => Promise<boolean>;
  leaveMess: () => Promise<boolean>;
  toggleMemberStatus: (member: RosterMember) => Promise<void>;
  sendMemberEmailInvite: (memberId: string, email: string) => Promise<void>;
  sendMemberPhoneInvite: (memberId: string, phoneNumber: string) => Promise<void>;
  initiateTransfer: (params: {
    targetUid: string | null;
    targetEmail: string | null;
    targetPhone: string | null;
    targetMemberId: string | null;
    targetName: string;
    targetMonthKey: string;
  }) => Promise<{ transferId: string; handoverCode: string } | null>;
  cancelTransfer: (transfer: ManagerTransfer) => Promise<void>;
  acceptTransfer: (
    transfer: ManagerTransfer,
    handoverCode?: string,
  ) => Promise<boolean>;
  acceptTransferByCode: (handoverCode: string) => Promise<boolean>;
  saveMessSettings: (params: {
    name: string;
    currency: CurrencySymbol;
    inviteActive: boolean;
    rotateInviteCode: boolean;
  }) => Promise<void>;
  importCsv: (parsed: ParsedMessCsv) => Promise<void>;
  resetDemoData: () => void;
}

const MessContext = createContext<MessWorkspaceContextValue | null>(null);

const DEFAULT_UTILITY: UtilityConfig = {
  gasBill: 0,
  khalaBill: 0,
  otherBill: 0,
  otherBillLabel: "Other Bills",
  splitMode: "equal",
  activeMemberIds: [],
  customShares: {},
};

export function MessWorkspaceProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const {
    mode,
    user,
    authPortal,
    activeMessId,
    messRefs,
    demoActorRole,
    pendingManagerTransfers,
    refreshPendingTransfers,
  } = useAuth();
  const { pushToast } = useToast();

  const isDemoMode = mode === "demo";

  // Demo sandbox state
  const [demoState, setDemoState] = useState<DemoStoreState>(() =>
    createInitialDemoState(),
  );
  const [demoActiveMonthKey, setDemoActiveMonthKey] = useState<string>("2026-12");

  // Live Firestore state
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveMess, setLiveMess] = useState<MessWorkspace | null>(null);
  const [liveMemberships, setLiveMemberships] = useState<MessMembership[]>([]);
  const [liveMembers, setLiveMembers] = useState<RosterMember[]>([]);
  const [liveEmailInvites, setLiveEmailInvites] = useState<EmailInvite[]>([]);
  const [livePhoneInvites, setLivePhoneInvites] = useState<PhoneInvite[]>([]);
  const [liveManagerTransfers, setLiveManagerTransfers] = useState<
    ManagerTransfer[]
  >([]);
  const [liveMonths, setLiveMonths] = useState<MonthDocument[]>([]);
  const [liveActiveMonthKey, setLiveActiveMonthKey] = useState<string>("");
  const [liveMealsByMember, setLiveMealsByMember] = useState<
    Record<string, MealDaysMap>
  >({});
  const [liveBazar, setLiveBazar] = useState<BazarEntry[]>([]);
  const [liveDeposits, setLiveDeposits] = useState<DepositEntry[]>([]);
  const [liveLogs, setLiveLogs] = useState<AuditLogEntry[]>([]);

  const [clockMs, setClockMs] = useState<number>(0);

  useEffect(() => {
    const t0 = setTimeout(() => setClockMs(Date.now()), 0);
    const interval = setInterval(() => setClockMs(Date.now()), 60_000);
    return () => {
      clearTimeout(t0);
      clearInterval(interval);
    };
  }, []);

  const [previewOverride, setPreviewOverride] = useState<boolean | null>(null);
  const syncedRefRoleKey = useRef<string | null>(null);
  const prevRoleTrackingRef = useRef<{
    messId: string | null;
    role: UserRole;
  }>({ messId: null, role: "member" });
  const prevActiveMessRef = useRef<string | null>(null);
  const userInitiatedLeaveRef = useRef(false);

  // Strict One-Mess-Per-User: workspace resolves strictly from users/{uid}.activeMessId
  const resolvedMessId = activeMessId;

  useEffect(() => {
    if (isDemoMode || !user) {
      prevActiveMessRef.current = null;
      return;
    }
    if (prevActiveMessRef.current && activeMessId === null) {
      if (userInitiatedLeaveRef.current) {
        userInitiatedLeaveRef.current = false;
      } else {
        pushToast({
          variant: "info",
          title: "Removed from Mess",
          description:
            "Your account was released from that Mess. You can now create or join another Mess.",
        });
      }
    }
    prevActiveMessRef.current = activeMessId;
  }, [activeMessId, isDemoMode, pushToast, user]);

  const hasLiveMessScope = !isDemoMode && Boolean(user) && Boolean(resolvedMessId);

  useEffect(() => {
    if (!hasLiveMessScope || !user || !resolvedMessId) {
      return;
    }

    const clients = getFirebaseClients();
    if (!clients) return;

    const db = clients.db;
    const loadingTimer = setTimeout(() => setLiveLoading(true), 0);

    const unsubMess = onSnapshot(doc(db, "messes", resolvedMessId), (snap) => {
      clearTimeout(loadingTimer);
      if (!snap.exists()) {
        setLiveMess(null);
        setLiveLoading(false);
        return;
      }
      const d = snap.data();
      setLiveMess({
        id: snap.id,
        name: String(d.name ?? "Mess Workspace"),
        currency: (d.currency as CurrencySymbol) || "৳",
        managerUid: String(d.managerUid ?? ""),
        managerName: String(d.managerName ?? "Manager"),
        inviteCode: String(d.inviteCode ?? ""),
        inviteActive: Boolean(d.inviteActive ?? true),
        lastTransferId:
          typeof d.lastTransferId === "string" ? d.lastTransferId : null,
        createdAt: timestampToMillis(d.createdAt),
        updatedAt: timestampToMillis(d.updatedAt),
      });
      setLiveLoading(false);
    });

    const unsubMemberships = onSnapshot(
      collection(db, "messes", resolvedMessId, "memberships"),
      (snap) => {
        setLiveMemberships(
          snap.docs.map((docSnap) => {
            const d = docSnap.data();
            return {
              uid: String(d.uid ?? docSnap.id),
              role: d.role === "manager" ? "manager" : "member",
              displayName: String(d.displayName ?? "Member"),
              linkedMemberId:
                typeof d.linkedMemberId === "string" ? d.linkedMemberId : null,
              joinSource:
                (d.joinSource as MessMembership["joinSource"]) ?? "invite_code",
              inviteCodeUsed:
                typeof d.inviteCodeUsed === "string" ? d.inviteCodeUsed : null,
              joinedAt: timestampToMillis(d.joinedAt),
            };
          }),
        );
      },
    );

    const unsubMembers = onSnapshot(
      query(
        collection(db, "messes", resolvedMessId, "members"),
        orderBy("sortOrder", "asc"),
      ),
      (snap) => {
        setLiveMembers(
          snap.docs.map((docSnap) => {
            const d = docSnap.data();
            return {
              id: docSnap.id,
              displayName: String(d.displayName ?? "Member"),
              avatarColor: (d.avatarColor as RosterMember["avatarColor"]) ?? "indigo",
              status: d.status === "archived" ? "archived" : "active",
              sortOrder: Number(d.sortOrder ?? 0),
              createdAt: timestampToMillis(d.createdAt),
              updatedAt: timestampToMillis(d.updatedAt),
            };
          }),
        );
      },
    );

    const unsubMonths = onSnapshot(
      query(
        collection(db, "messes", resolvedMessId, "months"),
        orderBy("monthKey", "desc"),
      ),
      (snap) => {
        const list: MonthDocument[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          const util = (d.utilityConfig ?? {}) as Partial<UtilityConfig>;
          return {
            monthKey: String(d.monthKey ?? docSnap.id),
            year: Number(d.year ?? 2026),
            month: Number(d.month ?? 12),
            label: String(d.label ?? docSnap.id),
            managerUid: String(d.managerUid ?? ""),
            managerName: String(d.managerName ?? ""),
            utilityConfig: {
              gasBill: Number(util.gasBill ?? 0),
              khalaBill: Number(util.khalaBill ?? 0),
              otherBill: Number(util.otherBill ?? 0),
              otherBillLabel: String(util.otherBillLabel ?? "Other Bills"),
              splitMode: util.splitMode === "custom" ? "custom" : "equal",
              activeMemberIds: Array.isArray(util.activeMemberIds)
                ? util.activeMemberIds.map(String)
                : [],
              customShares:
                util.customShares && typeof util.customShares === "object"
                  ? Object.fromEntries(
                      Object.entries(util.customShares).map(([k, v]) => [
                        k,
                        Number(v ?? 0),
                      ]),
                    )
                  : {},
            },
            isLocked: Boolean(d.isLocked ?? false),
            createdAt: timestampToMillis(d.createdAt),
            updatedAt: timestampToMillis(d.updatedAt),
          };
        });
        setLiveMonths(list);
        setLiveActiveMonthKey((prev) => {
          if (prev && list.some((m) => m.monthKey === prev)) return prev;
          return list[0]?.monthKey ?? "";
        });
      },
    );

    return () => {
      clearTimeout(loadingTimer);
      unsubMess();
      unsubMemberships();
      unsubMembers();
      unsubMonths();
    };
  }, [hasLiveMessScope, resolvedMessId, user]);

  const hasLiveManagerInviteScope =
    hasLiveMessScope && Boolean(liveMess) && liveMess?.managerUid === user?.uid;

  // Listen to emailInvites, phoneInvites & managerTransfers only if user is the live Manager
  useEffect(() => {
    if (!hasLiveManagerInviteScope || !resolvedMessId || !liveMess) {
      return;
    }
    const clients = getFirebaseClients();
    if (!clients) return;

    const unsubEmail = onSnapshot(
      collection(clients.db, "messes", resolvedMessId, "emailInvites"),
      (snap) => {
        setLiveEmailInvites(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              email: String(data.email ?? d.id),
              memberId: String(data.memberId ?? ""),
              messId: String(data.messId ?? resolvedMessId),
              messName: String(data.messName ?? liveMess.name),
              createdAt: timestampToMillis(data.createdAt),
            };
          }),
        );
      },
    );

    const unsubPhone = onSnapshot(
      collection(clients.db, "messes", resolvedMessId, "phoneInvites"),
      (snap) => {
        setLivePhoneInvites(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              phoneNumber: String(data.phoneNumber ?? d.id),
              memberId: String(data.memberId ?? ""),
              messId: String(data.messId ?? resolvedMessId),
              messName: String(data.messName ?? liveMess.name),
              createdAt: timestampToMillis(data.createdAt),
            };
          }),
        );
      },
    );

    const unsubTransfers = onSnapshot(
      query(
        collection(clients.db, "messes", resolvedMessId, "managerTransfers"),
        orderBy("createdAt", "desc"),
      ),
      (snap) => {
        setLiveManagerTransfers(
          snap.docs.map((d) =>
            mapManagerTransferDoc(d.id, d.data() as Record<string, unknown>),
          ),
        );
      },
    );

    return () => {
      unsubEmail();
      unsubPhone();
      unsubTransfers();
    };
  }, [hasLiveManagerInviteScope, liveMess, resolvedMessId]);

  const hasLiveMonthScope = hasLiveMessScope && Boolean(liveActiveMonthKey);

  // Listen to active month subcollections (meals, bazar, deposits, logs)
  useEffect(() => {
    if (!hasLiveMonthScope || !resolvedMessId || !liveActiveMonthKey) {
      return;
    }

    const clients = getFirebaseClients();
    if (!clients) return;
    const db = clients.db;

    const base = ["messes", resolvedMessId, "months", liveActiveMonthKey] as const;

    const unsubMeals = onSnapshot(
      collection(db, ...base, "meals"),
      (snap) => {
        const next: Record<string, MealDaysMap> = {};
        snap.docs.forEach((docSnap) => {
          const data = docSnap.data();
          const days = (data.days ?? {}) as Record<string, { l?: number; d?: number }>;
          const normalized: MealDaysMap = {};
          for (const [k, v] of Object.entries(days)) {
            normalized[k] = {
              l: Number(v?.l ?? 0),
              d: Number(v?.d ?? 0),
            };
          }
          next[docSnap.id] = normalized;
        });
        setLiveMealsByMember(next);
      },
    );

    const unsubBazar = onSnapshot(
      collection(db, ...base, "bazar"),
      (snap) => {
        const list: BazarEntry[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            monthKey: String(d.monthKey ?? liveActiveMonthKey),
            day: Number(d.day ?? 1),
            dateIso: String(d.dateIso ?? ""),
            amount: Number(d.amount ?? 0),
            kind: d.kind === "deduction" ? "deduction" : "expense",
            items: String(d.items ?? ""),
            shopperMemberId:
              typeof d.shopperMemberId === "string" ? d.shopperMemberId : null,
            shopperName: String(d.shopperName ?? "Member"),
            createdByUid: String(d.createdByUid ?? ""),
            createdAt: timestampToMillis(d.createdAt),
            updatedAt: timestampToMillis(d.updatedAt),
          };
        });
        list.sort((a, b) => b.day - a.day || b.createdAt - a.createdAt);
        setLiveBazar(list);
      },
    );

    const unsubDeposits = onSnapshot(
      collection(db, ...base, "deposits"),
      (snap) => {
        const list: DepositEntry[] = snap.docs.map((docSnap) => {
          const d = docSnap.data();
          return {
            id: docSnap.id,
            monthKey: String(d.monthKey ?? liveActiveMonthKey),
            memberId: String(d.memberId ?? ""),
            installmentLabel: String(d.installmentLabel ?? "Deposit"),
            amount: Number(d.amount ?? 0),
            kind: d.kind === "refund" ? "refund" : "deposit",
            day: Number(d.day ?? 1),
            note: String(d.note ?? ""),
            createdByUid: String(d.createdByUid ?? ""),
            createdAt: timestampToMillis(d.createdAt),
            updatedAt: timestampToMillis(d.updatedAt),
          };
        });
        list.sort((a, b) => a.day - b.day || a.createdAt - b.createdAt);
        setLiveDeposits(list);
      },
    );

    const unsubLogs = onSnapshot(
      query(collection(db, ...base, "logs"), orderBy("createdAt", "desc"), limit(100)),
      (snap) => {
        setLiveLogs(
          snap.docs.map((docSnap) => {
            const d = docSnap.data();
            return {
              id: docSnap.id,
              monthKey: String(d.monthKey ?? liveActiveMonthKey),
              action: (d.action as AuditActionType) ?? "meal_updated",
              summary: String(d.summary ?? ""),
              actorUid: String(d.actorUid ?? ""),
              actorName: String(d.actorName ?? "Manager"),
              metadata:
                d.metadata && typeof d.metadata === "object"
                  ? (d.metadata as Record<string, string | number | boolean | null>)
                  : undefined,
              createdAt: timestampToMillis(d.createdAt),
            };
          }),
        );
      },
    );

    return () => {
      unsubMeals();
      unsubBazar();
      unsubDeposits();
      unsubLogs();
    };
  }, [hasLiveMonthScope, liveActiveMonthKey, resolvedMessId]);

  // Unified selectors across Demo & Live
  const mess = isDemoMode ? demoState.mess : hasLiveMessScope ? liveMess : null;
  const memberships = useMemo(
    () =>
      isDemoMode
        ? demoState.memberships
        : hasLiveMessScope
          ? liveMemberships
          : [],
    [demoState.memberships, hasLiveMessScope, isDemoMode, liveMemberships],
  );
  const members = useMemo(
    () =>
      isDemoMode
        ? demoState.members
        : hasLiveMessScope
          ? liveMembers
          : [],
    [demoState.members, hasLiveMessScope, isDemoMode, liveMembers],
  );
  const emailInvites = useMemo(
    () =>
      isDemoMode
        ? demoState.emailInvites
        : hasLiveManagerInviteScope
          ? liveEmailInvites
          : [],
    [
      demoState.emailInvites,
      hasLiveManagerInviteScope,
      isDemoMode,
      liveEmailInvites,
    ],
  );
  const phoneInvites = useMemo(
    () =>
      isDemoMode
        ? demoState.phoneInvites
        : hasLiveManagerInviteScope
          ? livePhoneInvites
          : [],
    [
      demoState.phoneInvites,
      hasLiveManagerInviteScope,
      isDemoMode,
      livePhoneInvites,
    ],
  );
  const managerTransfers = useMemo(
    () =>
      isDemoMode
        ? demoState.managerTransfers
        : hasLiveManagerInviteScope
          ? liveManagerTransfers
          : [],
    [
      demoState.managerTransfers,
      hasLiveManagerInviteScope,
      isDemoMode,
      liveManagerTransfers,
    ],
  );
  const months = useMemo(() => {
    const raw = isDemoMode
      ? demoState.months
      : hasLiveMessScope
        ? liveMonths
        : [];
    const fallbackUid = mess?.managerUid ?? "";
    const fallbackName = mess?.managerName ?? "Manager";
    return raw.map((m) => ({
      ...m,
      managerUid: m.managerUid || fallbackUid,
      managerName: m.managerName || fallbackName,
    }));
  }, [
    demoState.months,
    hasLiveMessScope,
    isDemoMode,
    liveMonths,
    mess?.managerName,
    mess?.managerUid,
  ]);
  const activeMonthKey = isDemoMode ? demoActiveMonthKey : liveActiveMonthKey;

  const activeMonth = useMemo(
    () => months.find((m) => m.monthKey === activeMonthKey) ?? months[0] ?? null,
    [activeMonthKey, months],
  );

  const demoActorUid =
    demoActorRole === "manager" ? "demo-manager-uid" : "demo-member-uid";

  const myMembership = useMemo(() => {
    if (isDemoMode) {
      return memberships.find((m) => m.uid === demoActorUid) ?? null;
    }
    if (!user) return null;
    return memberships.find((m) => m.uid === user.uid) ?? null;
  }, [demoActorUid, isDemoMode, memberships, user]);

  const realRole: UserRole = useMemo(() => {
    const activeUid = isDemoMode ? demoActorUid : user?.uid ?? null;
    return resolveEffectiveUserRole({
      mess,
      membership: myMembership,
      uid: activeUid,
    });
  }, [demoActorUid, isDemoMode, mess, myMembership, user?.uid]);

  const previewAsMember = useMemo(() => {
    if (realRole !== "manager") return false;
    if (previewOverride !== null) return previewOverride;
    return !isDemoMode && authPortal === "member";
  }, [authPortal, isDemoMode, previewOverride, realRole]);

  const setPreviewAsMember = useCallback((val: boolean) => {
    setPreviewOverride(val);
  }, []);

  const effectivePreviewAsMember = realRole === "manager" && previewAsMember;

  const effectiveRole: UserRole = effectivePreviewAsMember
    ? "member"
    : realRole;
  const isManagerEffective = effectiveRole === "manager";

  const pendingTransfersForMe = useMemo(() => {
    const notExpired = (expiresAt: number) =>
      clockMs === 0 || expiresAt > clockMs;

    if (isDemoMode) {
      const demoIdentity =
        demoActorUid === "demo-manager-uid"
          ? {
              uid: "demo-manager-uid",
              displayName:
                myMembership?.displayName ?? "Sadi",
              email: "sadi@messledger.demo",
              emailVerified: true,
              phoneNumber: "+8801711111111",
            }
          : {
              uid: "demo-member-uid",
              displayName:
                myMembership?.displayName ?? "Rafiq",
              email: "rafiq@messledger.demo",
              emailVerified: true,
              phoneNumber: "+8801722222222",
            };
      return demoState.managerTransfers.filter(
        (tr) =>
          tr.status === "pending" &&
          notExpired(tr.expiresAt) &&
          isMatchingTransferRecipient(tr, demoIdentity),
      );
    }
    return pendingManagerTransfers.filter(
      (tr) => tr.status === "pending" && notExpired(tr.expiresAt),
    );
  }, [
    clockMs,
    demoActorUid,
    demoState.managerTransfers,
    isDemoMode,
    myMembership?.displayName,
    pendingManagerTransfers,
  ]);

  // Self-sync user's messRef role & notify if an active Manager gets demoted via handover
  useEffect(() => {
    if (isDemoMode || !user || !resolvedMessId || !liveMess || !myMembership) {
      return;
    }

    const prev = prevRoleTrackingRef.current;
    if (
      prev.messId === resolvedMessId &&
      prev.role === "manager" &&
      realRole === "member"
    ) {
      pushToast({
        variant: "info",
        title: "Manager handover complete",
        description: `${liveMess.managerName} is now the active Manager. Your access switched to Read-Only Member.`,
      });
    }
    prevRoleTrackingRef.current = { messId: resolvedMessId, role: realRole };

    const matchingRef = messRefs.find((r) => r.messId === resolvedMessId);
    const syncKey = `${resolvedMessId}:${realRole}`;
    if (
      matchingRef &&
      matchingRef.role !== realRole &&
      syncedRefRoleKey.current !== syncKey
    ) {
      syncedRefRoleKey.current = syncKey;
      const clients = getFirebaseClients();
      if (clients) {
        void fsSyncUserMessRefRole(clients.db, {
          uid: user.uid,
          messId: resolvedMessId,
          role: realRole,
        }).catch(() => {
          syncedRefRoleKey.current = null;
        });
      }
    }
  }, [
    isDemoMode,
    liveMess,
    messRefs,
    myMembership,
    pushToast,
    realRole,
    resolvedMessId,
    user,
  ]);

  const mealsByMember = useMemo(() => {
    if (isDemoMode) {
      return demoState.mealsByMonth[activeMonth?.monthKey ?? ""] ?? {};
    }
    return hasLiveMonthScope ? liveMealsByMember : {};
  }, [activeMonth?.monthKey, demoState.mealsByMonth, hasLiveMonthScope, isDemoMode, liveMealsByMember]);

  const bazarEntries = useMemo(() => {
    if (isDemoMode) {
      return [...(demoState.bazarByMonth[activeMonth?.monthKey ?? ""] ?? [])].sort(
        (a, b) => b.day - a.day || b.createdAt - a.createdAt,
      );
    }
    return hasLiveMonthScope ? liveBazar : [];
  }, [activeMonth?.monthKey, demoState.bazarByMonth, hasLiveMonthScope, isDemoMode, liveBazar]);

  const depositEntries = useMemo(() => {
    if (isDemoMode) {
      return [...(demoState.depositsByMonth[activeMonth?.monthKey ?? ""] ?? [])].sort(
        (a, b) => a.day - b.day || a.createdAt - b.createdAt,
      );
    }
    return hasLiveMonthScope ? liveDeposits : [];
  }, [activeMonth?.monthKey, demoState.depositsByMonth, hasLiveMonthScope, isDemoMode, liveDeposits]);

  const logs = useMemo(() => {
    if (isDemoMode) {
      return [...(demoState.logsByMonth[activeMonth?.monthKey ?? ""] ?? [])].sort(
        (a, b) => b.createdAt - a.createdAt,
      );
    }
    return hasLiveMonthScope ? liveLogs : [];
  }, [activeMonth?.monthKey, demoState.logsByMonth, hasLiveMonthScope, isDemoMode, liveLogs]);

  const ledger = useMemo(() => {
    if (!activeMonth) return null;
    const { year, month } = parseMonthKey(activeMonth.monthKey);
    return computeMonthLedger({
      year,
      month,
      members,
      mealsByMember,
      bazarEntries,
      depositEntries,
      utilityConfig: activeMonth.utilityConfig ?? DEFAULT_UTILITY,
    });
  }, [activeMonth, bazarEntries, depositEntries, mealsByMember, members]);

  const linkedMember = useMemo(() => {
    const linkedId = myMembership?.linkedMemberId;
    if (!linkedId) return null;
    return members.find((m) => m.id === linkedId) ?? null;
  }, [members, myMembership?.linkedMemberId]);

  const appendDemoLog = useCallback(
    (
      prev: DemoStoreState,
      monthKey: string,
      action: AuditActionType,
      summary: string,
      actorOverride?: { uid: string; name: string },
    ): Record<string, AuditLogEntry[]> => {
      const existing = prev.logsByMonth[monthKey] ?? [];
      const newEntry: AuditLogEntry = {
        id: `demo-log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        monthKey,
        action,
        summary,
        actorUid: actorOverride?.uid ?? prev.mess.managerUid,
        actorName: actorOverride?.name ?? prev.mess.managerName,
        createdAt: Date.now(),
      };
      return {
        ...prev.logsByMonth,
        [monthKey]: [newEntry, ...existing],
      };
    },
    [],
  );

  const assertManagerWrite = useCallback((): boolean => {
    if (realRole !== "manager" || !isManagerEffective) {
      pushToast({
        variant: "error",
        title: "Read-only Member access",
        description: "Only the Meal Manager can modify mess records.",
      });
      return false;
    }
    return true;
  }, [isManagerEffective, pushToast, realRole]);

  const setActiveMonthKey = useCallback(
    (monthKey: string) => {
      if (isDemoMode) {
        setDemoActiveMonthKey(monthKey);
      } else {
        setLiveActiveMonthKey(monthKey);
      }
    },
    [isDemoMode],
  );

  const switchActiveMess = useCallback(
    async (messId: string) => {
      if (isDemoMode || !user) return;
      const clients = getFirebaseClients();
      if (!clients) return;
      await setActiveMessOnProfile(clients.db, user.uid, messId);
    },
    [isDemoMode, user],
  );

  const lookupContact = useCallback(
    async (rawContact: string) => {
      if (isDemoMode) {
        const parsed = parseContactLookupInput(rawContact);
        if (!parsed) {
          throw new Error(
            "Enter a valid email address or phone number (e.g. name@example.com or 01712345678).",
          );
        }
        const entry =
          demoState.demoContacts.find(
            (c) => c.contactKey === parsed.contactKey,
          ) ?? null;
        return { parsed, entry };
      }
      const clients = getFirebaseClients();
      if (!clients) {
        throw new Error("Firebase is not initialized.");
      }
      return fsLookupContactInDirectory(clients.db, rawContact);
    },
    [demoState.demoContacts, isDemoMode],
  );

  const createMess = useCallback(
    async (params: {
      name: string;
      currency: CurrencySymbol;
      initialMemberNames?: string[];
      initialRoommates?: InitialRoommateInput[];
    }) => {
      if (isDemoMode) {
        const check = assertUserNotInMess({
          activeMessId: demoState.mess.id,
          activeMessName: demoState.mess.name,
          actionLabel: "create another Mess",
        });
        if (!check.ok) {
          throw new Error(check.reason);
        }
        return null;
      }
      if (!user) return null;
      const activeName =
        messRefs.find((r) => r.messId === activeMessId)?.messName ??
        mess?.name ??
        null;
      const lockCheck = assertUserNotInMess({
        activeMessId,
        activeMessName: activeName,
        actionLabel: "create a new Mess",
      });
      if (!lockCheck.ok) {
        throw new Error(lockCheck.reason);
      }
      const clients = getFirebaseClients();
      if (!clients) return null;
      const result = await fsCreateMessWorkspace(clients.db, {
        uid: user.uid,
        managerName:
          user.displayName || user.email?.split("@")[0] || "Mess Manager",
        managerEmail: user.email,
        managerPhone: user.phoneNumber,
        ...params,
      });
      pushToast({
        variant: result.warnings.length > 0 ? "info" : "success",
        title: "Mess workspace created",
        description:
          result.warnings.length > 0
            ? `${params.name} is live, though some links reported: ${result.warnings.join(" • ")}`
            : `${params.name} is ready for meal tracking.`,
      });
      return result;
    },
    [
      activeMessId,
      demoState.mess.id,
      demoState.mess.name,
      isDemoMode,
      mess?.name,
      messRefs,
      pushToast,
      user,
    ],
  );

  const joinByInviteCode = useCallback(
    async (inviteCode: string) => {
      if (isDemoMode) {
        const check = assertUserNotInMess({
          activeMessId: demoState.mess.id,
          activeMessName: demoState.mess.name,
          actionLabel: "join another Mess",
        });
        if (!check.ok) {
          throw new Error(check.reason);
        }
        return;
      }
      if (!user) return;
      const activeName =
        messRefs.find((r) => r.messId === activeMessId)?.messName ??
        mess?.name ??
        null;
      const lockCheck = assertUserNotInMess({
        activeMessId,
        activeMessName: activeName,
        actionLabel: "join another Mess",
      });
      if (!lockCheck.ok) {
        throw new Error(lockCheck.reason);
      }
      const clients = getFirebaseClients();
      if (!clients) return;
      const res = await fsJoinMessByInviteCode(clients.db, {
        uid: user.uid,
        displayName:
          user.displayName || user.email?.split("@")[0] || "Mess Member",
        inviteCode,
      });
      pushToast({
        variant: "success",
        title: `Joined ${res.messName}`,
        description: "You have real-time read-only access to the mess ledger.",
      });
    },
    [
      activeMessId,
      demoState.mess.id,
      demoState.mess.name,
      isDemoMode,
      mess?.name,
      messRefs,
      pushToast,
      user,
    ],
  );

  const linkSelfMember = useCallback(
    async (memberId: string) => {
      if (isDemoMode) {
        const targetUid =
          demoActorRole === "manager" ? "demo-manager-uid" : "demo-member-uid";
        setDemoState((prev) => ({
          ...prev,
          memberships: prev.memberships.map((m) =>
            m.uid === targetUid ? { ...m, linkedMemberId: memberId } : m,
          ),
        }));
        pushToast({
          variant: "success",
          title: "Profile linked",
          description: "Your personal summary card is now synced to this row.",
        });
        return;
      }
      if (!user || !mess) return;
      const clients = getFirebaseClients();
      if (!clients) return;
      await fsLinkSelfMemberRow(clients.db, {
        messId: mess.id,
        uid: user.uid,
        memberId,
      });
      pushToast({
        variant: "success",
        title: "Profile linked",
        description: "Your personal summary card is now synced to this row.",
      });
    },
    [demoActorRole, isDemoMode, mess, pushToast, user],
  );

  const createMonth = useCallback(
    async (year: number, month: number) => {
      if (!assertManagerWrite() || !mess) return;
      const monthKey = formatMonthKey(year, month);
      const label = formatMonthLabel(year, month);

      if (isDemoMode) {
        setDemoState((prev) => {
          if (prev.months.some((m) => m.monthKey === monthKey)) {
            return prev;
          }
          const daysInMonth = getDaysInMonth(year, month);
          const emptyDays: MealDaysMap = {};
          for (let d = 1; d <= daysInMonth; d += 1) {
            emptyDays[String(d)] = { l: 0, d: 0 };
          }
          const newMeals: Record<string, MealDaysMap> = {};
          prev.members
            .filter((m) => m.status === "active")
            .forEach((m) => {
              newMeals[m.id] = { ...emptyDays };
            });

          const newMonth: MonthDocument = {
            monthKey,
            year,
            month,
            label,
            managerUid: prev.mess.managerUid,
            managerName: prev.mess.managerName,
            utilityConfig: {
              ...DEFAULT_UTILITY,
              activeMemberIds: prev.members
                .filter((m) => m.status === "active")
                .map((m) => m.id),
            },
            isLocked: false,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          };
          return {
            ...prev,
            months: [newMonth, ...prev.months].sort((a, b) =>
              b.monthKey.localeCompare(a.monthKey),
            ),
            mealsByMonth: { ...prev.mealsByMonth, [monthKey]: newMeals },
            bazarByMonth: { ...prev.bazarByMonth, [monthKey]: [] },
            depositsByMonth: { ...prev.depositsByMonth, [monthKey]: [] },
            logsByMonth: appendDemoLog(
              prev,
              monthKey,
              "month_created",
              `Initialized month ${label}`,
            ),
          };
        });
        setDemoActiveMonthKey(monthKey);
        pushToast({ variant: "success", title: `Created ${label}` });
        return;
      }

      if (!user) return;
      const clients = getFirebaseClients();
      if (!clients) return;
      await fsCreateMonthDocument(clients.db, {
        messId: mess.id,
        year,
        month,
        members,
        actorUid: user.uid,
        actorName: myMembership?.displayName ?? user.displayName ?? "Manager",
      });
      setLiveActiveMonthKey(monthKey);
      pushToast({ variant: "success", title: `Switched to ${label}` });
    },
    [
      appendDemoLog,
      assertManagerWrite,
      isDemoMode,
      members,
      mess,
      myMembership?.displayName,
      pushToast,
      user,
    ],
  );

  const commitMealWrite = useCallback(
    async (params: {
      memberId: string;
      memberName: string;
      day: number;
      mealType: MealType;
      oldValue: number;
      newValue: number;
      existingMemberDays: MealDaysMap;
    }) => {
      if (!assertManagerWrite() || !activeMonth || !mess) return;
      const mealLabel = params.mealType === "l" ? "Lunch" : "Dinner";

      if (isDemoMode) {
        setDemoState((prev) => {
          const monthMeals = prev.mealsByMonth[activeMonth.monthKey] ?? {};
          const memberDays = { ...(monthMeals[params.memberId] ?? {}) };
          const currentSlot = memberDays[String(params.day)] ?? { l: 0, d: 0 };
          memberDays[String(params.day)] = {
            ...currentSlot,
            [params.mealType]: params.newValue,
          };

          return {
            ...prev,
            mealsByMonth: {
              ...prev.mealsByMonth,
              [activeMonth.monthKey]: {
                ...monthMeals,
                [params.memberId]: memberDays,
              },
            },
            logsByMonth: appendDemoLog(
              prev,
              activeMonth.monthKey,
              "meal_updated",
              `Updated ${params.memberName}'s Day ${params.day} ${mealLabel}: ${params.oldValue} → ${params.newValue}`,
            ),
          };
        });
      } else {
        if (!user) return;
        const clients = getFirebaseClients();
        if (!clients) return;
        await fsUpdateMealCell(clients.db, {
          messId: mess.id,
          monthKey: activeMonth.monthKey,
          year: activeMonth.year,
          month: activeMonth.month,
          memberId: params.memberId,
          memberName: params.memberName,
          day: params.day,
          mealType: params.mealType,
          oldValue: params.oldValue,
          newValue: params.newValue,
          actorUid: user.uid,
          actorName: myMembership?.displayName ?? user.displayName ?? "Manager",
          existingDays: params.existingMemberDays,
        });
      }
    },
    [
      activeMonth,
      appendDemoLog,
      assertManagerWrite,
      isDemoMode,
      mess,
      myMembership?.displayName,
      user,
    ],
  );

  const updateMealCell = useCallback(
    async (params: {
      memberId: string;
      memberName: string;
      day: number;
      mealType: MealType;
      newValue: number;
      skipUndoToast?: boolean;
    }) => {
      if (!assertManagerWrite() || !activeMonth || !mess) return;
      const cleanNew = Math.max(0, Math.min(50, Math.floor(params.newValue)));
      const existingMemberDays = mealsByMember[params.memberId] ?? {};
      const oldValue =
        existingMemberDays[String(params.day)]?.[params.mealType] ?? 0;
      if (oldValue === cleanNew) return;

      const mealLabel = params.mealType === "l" ? "Lunch" : "Dinner";

      await commitMealWrite({
        memberId: params.memberId,
        memberName: params.memberName,
        day: params.day,
        mealType: params.mealType,
        oldValue,
        newValue: cleanNew,
        existingMemberDays,
      });

      if (!params.skipUndoToast) {
        pushToast({
          variant: "success",
          title: `Updated ${params.memberName} (Day ${params.day} ${mealLabel})`,
          description: `${oldValue} → ${cleanNew}`,
          action: {
            label: "Undo",
            onClick: () =>
              commitMealWrite({
                memberId: params.memberId,
                memberName: params.memberName,
                day: params.day,
                mealType: params.mealType,
                oldValue: cleanNew,
                newValue: oldValue,
                existingMemberDays: {
                  ...existingMemberDays,
                  [String(params.day)]: {
                    ...(existingMemberDays[String(params.day)] ?? {
                      l: 0,
                      d: 0,
                    }),
                    [params.mealType]: cleanNew,
                  },
                },
              }),
          },
        });
      }
    },
    [
      activeMonth,
      assertManagerWrite,
      commitMealWrite,
      mealsByMember,
      mess,
      pushToast,
    ],
  );

  const commitDeleteBazar = useCallback(
    async (entry: BazarEntry) => {
      if (!activeMonth || !mess) return;
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          bazarByMonth: {
            ...prev.bazarByMonth,
            [activeMonth.monthKey]: (
              prev.bazarByMonth[activeMonth.monthKey] ?? []
            ).filter((b) => b.id !== entry.id),
          },
          logsByMonth: appendDemoLog(
            prev,
            activeMonth.monthKey,
            "bazar_deleted",
            `Removed Day ${entry.day} ${entry.kind === "deduction" ? "Bazar Deduction" : "Bazar"} ${entry.kind === "deduction" ? "-" : ""}${mess.currency}${entry.amount.toFixed(2)} (${entry.items})`,
          ),
        }));
        return;
      }

      if (!user) return;
      const clients = getFirebaseClients();
      if (!clients) return;
      await fsDeleteBazarEntry(clients.db, {
        messId: mess.id,
        monthKey: activeMonth.monthKey,
        entryId: entry.id,
        day: entry.day,
        amount: entry.amount,
        kind: entry.kind,
        items: entry.items,
        currency: mess.currency,
        actorUid: user.uid,
        actorName: myMembership?.displayName ?? user.displayName ?? "Manager",
      });
    },
    [
      activeMonth,
      appendDemoLog,
      isDemoMode,
      mess,
      myMembership?.displayName,
      user,
    ],
  );

  const commitAddBazar = useCallback(
    async (params: {
      day: number;
      amount: number;
      kind?: BazarEntryKind;
      items: string;
      shopperMemberId: string | null;
      shopperName: string;
    }): Promise<BazarEntry | null> => {
      if (!activeMonth || !mess) return null;
      const entryKind: BazarEntryKind = params.kind ?? "expense";
      const cleanAmount = Number(params.amount.toFixed(2));
      const dateIso = formatDateIso(
        activeMonth.year,
        activeMonth.month,
        params.day,
      );

      if (isDemoMode) {
        const newId = `demo-bazar-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const created: BazarEntry = {
          id: newId,
          monthKey: activeMonth.monthKey,
          day: params.day,
          dateIso,
          amount: cleanAmount,
          kind: entryKind,
          items: params.items.trim(),
          shopperMemberId: params.shopperMemberId,
          shopperName: params.shopperName.trim(),
          createdByUid: "demo-manager-uid",
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        setDemoState((prev) => {
          const list = prev.bazarByMonth[activeMonth.monthKey] ?? [];
          return {
            ...prev,
            bazarByMonth: {
              ...prev.bazarByMonth,
              [activeMonth.monthKey]: [created, ...list],
            },
            logsByMonth: appendDemoLog(
              prev,
              activeMonth.monthKey,
              entryKind === "deduction" ? "bazar_deducted" : "bazar_added",
              entryKind === "deduction"
                ? `Deducted ${mess.currency}${cleanAmount.toFixed(2)} from Day ${params.day} bazar (${params.items.trim()})`
                : `Added Bazar ${mess.currency}${cleanAmount.toFixed(2)} (Day ${params.day}): ${params.items.trim()}`,
            ),
          };
        });
        return created;
      }

      if (!user) return null;
      const clients = getFirebaseClients();
      if (!clients) return null;
      const createdId = await fsAddBazarEntry(clients.db, {
        messId: mess.id,
        monthKey: activeMonth.monthKey,
        year: activeMonth.year,
        month: activeMonth.month,
        day: params.day,
        amount: cleanAmount,
        kind: entryKind,
        items: params.items,
        shopperMemberId: params.shopperMemberId,
        shopperName: params.shopperName,
        currency: mess.currency,
        actorUid: user.uid,
        actorName: myMembership?.displayName ?? user.displayName ?? "Manager",
      });

      return {
        id: createdId,
        monthKey: activeMonth.monthKey,
        day: params.day,
        dateIso,
        amount: cleanAmount,
        kind: entryKind,
        items: params.items.trim(),
        shopperMemberId: params.shopperMemberId,
        shopperName: params.shopperName.trim(),
        createdByUid: user.uid,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
    },
    [
      activeMonth,
      appendDemoLog,
      isDemoMode,
      mess,
      myMembership?.displayName,
      user,
    ],
  );

  const addBazar = useCallback(
    async (params: {
      day: number;
      amount: number;
      kind?: BazarEntryKind;
      items: string;
      shopperMemberId: string | null;
      shopperName: string;
      skipUndoToast?: boolean;
    }) => {
      if (!assertManagerWrite() || !activeMonth || !mess) return;
      const created = await commitAddBazar(params);
      if (!created) return;

      const isDeduction = created.kind === "deduction";
      if (isDeduction && !params.skipUndoToast) {
        pushToast({
          variant: "info",
          title: `Deducted ${mess.currency}${created.amount.toFixed(2)} from Bazar`,
          description: `Day ${created.day}: ${created.items}`,
          action: {
            label: "Undo",
            onClick: () => commitDeleteBazar(created),
          },
        });
      } else if (!params.skipUndoToast) {
        pushToast({
          variant: "success",
          title: isDeduction
            ? "Bazar deduction logged"
            : "Bazar expense logged",
        });
      }
    },
    [
      activeMonth,
      assertManagerWrite,
      commitAddBazar,
      commitDeleteBazar,
      mess,
      pushToast,
    ],
  );

  const editBazar = useCallback(
    async (params: {
      entryId: string;
      day: number;
      amount: number;
      kind?: BazarEntryKind;
      items: string;
      shopperMemberId: string | null;
      shopperName: string;
    }) => {
      if (!assertManagerWrite() || !activeMonth || !mess) return;
      const entryKind: BazarEntryKind = params.kind ?? "expense";
      const cleanAmount = Number(params.amount.toFixed(2));

      if (isDemoMode) {
        setDemoState((prev) => {
          const list = prev.bazarByMonth[activeMonth.monthKey] ?? [];
          return {
            ...prev,
            bazarByMonth: {
              ...prev.bazarByMonth,
              [activeMonth.monthKey]: list.map((b) =>
                b.id === params.entryId
                  ? {
                      ...b,
                      day: params.day,
                      dateIso: formatDateIso(
                        activeMonth.year,
                        activeMonth.month,
                        params.day,
                      ),
                      amount: cleanAmount,
                      kind: entryKind,
                      items: params.items.trim(),
                      shopperMemberId: params.shopperMemberId,
                      shopperName: params.shopperName.trim(),
                      updatedAt: Date.now(),
                    }
                  : b,
              ),
            },
            logsByMonth: appendDemoLog(
              prev,
              activeMonth.monthKey,
              "bazar_updated",
              `Updated Day ${params.day} ${entryKind === "deduction" ? "Bazar Deduction" : "Bazar"} to ${entryKind === "deduction" ? "-" : ""}${mess.currency}${cleanAmount.toFixed(2)}: ${params.items.trim()}`,
            ),
          };
        });
        pushToast({ variant: "success", title: "Bazar entry updated" });
        return;
      }

      if (!user) return;
      const clients = getFirebaseClients();
      if (!clients) return;
      await fsUpdateBazarEntry(clients.db, {
        messId: mess.id,
        monthKey: activeMonth.monthKey,
        year: activeMonth.year,
        month: activeMonth.month,
        ...params,
        kind: entryKind,
        currency: mess.currency,
        actorUid: user.uid,
        actorName: myMembership?.displayName ?? user.displayName ?? "Manager",
      });
      pushToast({ variant: "success", title: "Bazar entry updated" });
    },
    [
      activeMonth,
      appendDemoLog,
      assertManagerWrite,
      isDemoMode,
      mess,
      myMembership?.displayName,
      pushToast,
      user,
    ],
  );

  const removeBazar = useCallback(
    async (entry: BazarEntry, options?: { skipUndoToast?: boolean }) => {
      if (!assertManagerWrite() || !activeMonth || !mess) return;
      await commitDeleteBazar(entry);

      if (!options?.skipUndoToast) {
        pushToast({
          variant: "info",
          title:
            entry.kind === "deduction"
              ? "Bazar deduction deleted"
              : "Bazar entry deleted",
          description: `Day ${entry.day} • ${entry.items}`,
          action: {
            label: "Undo",
            onClick: async () => {
              await commitAddBazar({
                day: entry.day,
                amount: entry.amount,
                kind: entry.kind,
                items: entry.items,
                shopperMemberId: entry.shopperMemberId,
                shopperName: entry.shopperName,
              });
            },
          },
        });
      }
    },
    [
      activeMonth,
      assertManagerWrite,
      commitAddBazar,
      commitDeleteBazar,
      mess,
      pushToast,
    ],
  );

  const commitDeleteDeposit = useCallback(
    async (entry: DepositEntry) => {
      if (!activeMonth || !mess) return;
      const memberName =
        members.find((m) => m.id === entry.memberId)?.displayName ?? "Member";

      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          depositsByMonth: {
            ...prev.depositsByMonth,
            [activeMonth.monthKey]: (
              prev.depositsByMonth[activeMonth.monthKey] ?? []
            ).filter((d) => d.id !== entry.id),
          },
          logsByMonth: appendDemoLog(
            prev,
            activeMonth.monthKey,
            "deposit_deleted",
            `Deleted ${entry.installmentLabel} ${entry.kind === "refund" ? "-" : ""}${mess.currency}${entry.amount.toFixed(2)} for ${memberName}`,
          ),
        }));
        return;
      }

      if (!user) return;
      const clients = getFirebaseClients();
      if (!clients) return;
      await fsDeleteDepositEntry(clients.db, {
        messId: mess.id,
        monthKey: activeMonth.monthKey,
        depositId: entry.id,
        memberName,
        installmentLabel: entry.installmentLabel,
        amount: entry.amount,
        kind: entry.kind,
        currency: mess.currency,
        actorUid: user.uid,
        actorName: myMembership?.displayName ?? user.displayName ?? "Manager",
      });
    },
    [
      activeMonth,
      appendDemoLog,
      isDemoMode,
      members,
      mess,
      myMembership?.displayName,
      user,
    ],
  );

  const commitAddDeposit = useCallback(
    async (params: {
      memberId: string;
      installmentLabel: string;
      amount: number;
      kind?: DepositEntryKind;
      day: number;
      note: string;
    }): Promise<DepositEntry | null> => {
      if (!activeMonth || !mess) return null;
      const memberName =
        members.find((m) => m.id === params.memberId)?.displayName ?? "Member";
      const entryKind: DepositEntryKind = params.kind ?? "deposit";
      const cleanAmount = Number(params.amount.toFixed(2));

      if (isDemoMode) {
        const created: DepositEntry = {
          id: `demo-dep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          monthKey: activeMonth.monthKey,
          memberId: params.memberId,
          installmentLabel: params.installmentLabel.trim(),
          amount: cleanAmount,
          kind: entryKind,
          day: params.day,
          note: params.note.trim(),
          createdByUid: "demo-manager-uid",
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        setDemoState((prev) => {
          const list = prev.depositsByMonth[activeMonth.monthKey] ?? [];
          return {
            ...prev,
            depositsByMonth: {
              ...prev.depositsByMonth,
              [activeMonth.monthKey]: [...list, created],
            },
            logsByMonth: appendDemoLog(
              prev,
              activeMonth.monthKey,
              entryKind === "refund" ? "deposit_refunded" : "deposit_added",
              entryKind === "refund"
                ? `Refunded/deducted ${mess.currency}${cleanAmount.toFixed(2)} from ${memberName}'s deposit (${params.installmentLabel.trim()})`
                : `Recorded ${params.installmentLabel} ${mess.currency}${cleanAmount.toFixed(2)} for ${memberName}`,
            ),
          };
        });
        return created;
      }

      if (!user) return null;
      const clients = getFirebaseClients();
      if (!clients) return null;
      const createdId = await fsAddDepositEntry(clients.db, {
        messId: mess.id,
        monthKey: activeMonth.monthKey,
        memberId: params.memberId,
        memberName,
        installmentLabel: params.installmentLabel,
        amount: cleanAmount,
        kind: entryKind,
        day: params.day,
        note: params.note,
        currency: mess.currency,
        actorUid: user.uid,
        actorName: myMembership?.displayName ?? user.displayName ?? "Manager",
      });

      return {
        id: createdId,
        monthKey: activeMonth.monthKey,
        memberId: params.memberId,
        installmentLabel: params.installmentLabel.trim(),
        amount: cleanAmount,
        kind: entryKind,
        day: params.day,
        note: params.note.trim(),
        createdByUid: user.uid,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
    },
    [
      activeMonth,
      appendDemoLog,
      isDemoMode,
      members,
      mess,
      myMembership?.displayName,
      user,
    ],
  );

  const addDeposit = useCallback(
    async (params: {
      memberId: string;
      installmentLabel: string;
      amount: number;
      kind?: DepositEntryKind;
      day: number;
      note: string;
      skipUndoToast?: boolean;
    }) => {
      if (!assertManagerWrite() || !activeMonth || !mess) return;
      const memberName =
        members.find((m) => m.id === params.memberId)?.displayName ?? "Member";
      const created = await commitAddDeposit(params);
      if (!created) return;

      const isRefund = created.kind === "refund";
      if (isRefund && !params.skipUndoToast) {
        pushToast({
          variant: "info",
          title: `Refunded ${mess.currency}${created.amount.toFixed(2)} from ${memberName}`,
          description: created.installmentLabel,
          action: {
            label: "Undo",
            onClick: () => commitDeleteDeposit(created),
          },
        });
      } else if (!params.skipUndoToast) {
        pushToast({
          variant: "success",
          title: `Deposit recorded for ${memberName}`,
        });
      }
    },
    [
      activeMonth,
      assertManagerWrite,
      commitAddDeposit,
      commitDeleteDeposit,
      members,
      mess,
      pushToast,
    ],
  );

  const editDeposit = useCallback(
    async (params: {
      depositId: string;
      memberId: string;
      installmentLabel: string;
      amount: number;
      kind?: DepositEntryKind;
      day: number;
      note: string;
    }) => {
      if (!assertManagerWrite() || !activeMonth || !mess) return;
      const memberName =
        members.find((m) => m.id === params.memberId)?.displayName ?? "Member";
      const entryKind: DepositEntryKind = params.kind ?? "deposit";
      const cleanAmount = Number(params.amount.toFixed(2));

      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          depositsByMonth: {
            ...prev.depositsByMonth,
            [activeMonth.monthKey]: (
              prev.depositsByMonth[activeMonth.monthKey] ?? []
            ).map((d) =>
              d.id === params.depositId
                ? {
                    ...d,
                    memberId: params.memberId,
                    installmentLabel: params.installmentLabel.trim(),
                    amount: cleanAmount,
                    kind: entryKind,
                    day: params.day,
                    note: params.note.trim(),
                    updatedAt: Date.now(),
                  }
                : d,
            ),
          },
          logsByMonth: appendDemoLog(
            prev,
            activeMonth.monthKey,
            "deposit_updated",
            `Updated ${memberName}'s ${params.installmentLabel.trim()} to ${entryKind === "refund" ? "-" : ""}${mess.currency}${cleanAmount.toFixed(2)}`,
          ),
        }));
        pushToast({
          variant: "success",
          title: `Updated deposit for ${memberName}`,
        });
        return;
      }

      if (!user) return;
      const clients = getFirebaseClients();
      if (!clients) return;
      await fsUpdateDepositEntry(clients.db, {
        messId: mess.id,
        monthKey: activeMonth.monthKey,
        depositId: params.depositId,
        memberId: params.memberId,
        memberName,
        installmentLabel: params.installmentLabel,
        amount: cleanAmount,
        kind: entryKind,
        day: params.day,
        note: params.note,
        currency: mess.currency,
        actorUid: user.uid,
        actorName: myMembership?.displayName ?? user.displayName ?? "Manager",
      });
      pushToast({
        variant: "success",
        title: `Updated deposit for ${memberName}`,
      });
    },
    [
      activeMonth,
      appendDemoLog,
      assertManagerWrite,
      isDemoMode,
      members,
      mess,
      myMembership?.displayName,
      pushToast,
      user,
    ],
  );

  const removeDeposit = useCallback(
    async (entry: DepositEntry, options?: { skipUndoToast?: boolean }) => {
      if (!assertManagerWrite() || !activeMonth || !mess) return;
      const memberName =
        members.find((m) => m.id === entry.memberId)?.displayName ?? "Member";
      await commitDeleteDeposit(entry);

      if (!options?.skipUndoToast) {
        pushToast({
          variant: "info",
          title:
            entry.kind === "refund" ? "Refund entry deleted" : "Deposit deleted",
          description: `${memberName} • ${entry.installmentLabel}`,
          action: {
            label: "Undo",
            onClick: async () => {
              await commitAddDeposit({
                memberId: entry.memberId,
                installmentLabel: entry.installmentLabel,
                amount: entry.amount,
                kind: entry.kind,
                day: entry.day,
                note: entry.note,
              });
            },
          },
        });
      }
    },
    [
      activeMonth,
      assertManagerWrite,
      commitAddDeposit,
      commitDeleteDeposit,
      members,
      mess,
      pushToast,
    ],
  );

  const saveUtilityConfig = useCallback(
    async (utilityConfig: UtilityConfig) => {
      if (!assertManagerWrite() || !activeMonth || !mess) return;
      const total =
        utilityConfig.gasBill +
        utilityConfig.khalaBill +
        utilityConfig.otherBill;

      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          months: prev.months.map((m) =>
            m.monthKey === activeMonth.monthKey
              ? { ...m, utilityConfig, updatedAt: Date.now() }
              : m,
          ),
          logsByMonth: appendDemoLog(
            prev,
            activeMonth.monthKey,
            "bills_updated",
            `Updated Utility Bills (${utilityConfig.splitMode} split, total ${mess.currency}${total.toFixed(2)})`,
          ),
        }));
        pushToast({ variant: "success", title: "Utility bills updated" });
        return;
      }

      if (!user) return;
      const clients = getFirebaseClients();
      if (!clients) return;
      await fsUpdateUtilityConfig(clients.db, {
        messId: mess.id,
        monthKey: activeMonth.monthKey,
        utilityConfig,
        currency: mess.currency,
        actorUid: user.uid,
        actorName: myMembership?.displayName ?? user.displayName ?? "Manager",
      });
      pushToast({ variant: "success", title: "Utility bills updated" });
    },
    [
      activeMonth,
      appendDemoLog,
      assertManagerWrite,
      isDemoMode,
      mess,
      myMembership?.displayName,
      pushToast,
      user,
    ],
  );

  const addMember = useCallback(
    async (params: {
      displayName: string;
      emailInvite?: string;
      phoneInvite?: string;
      registeredUid?: string;
    }) => {
      if (!assertManagerWrite() || !activeMonth || !mess) return;
      if (isDemoMode) {
        if (params.registeredUid) {
          const contactMatch = demoState.demoContacts.find(
            (c) => c.uid === params.registeredUid,
          );
          if (contactMatch) {
            const check = canAddRegisteredUserToMess(contactMatch, mess.id);
            if (!check.ok) {
              throw new Error(check.reason);
            }
          }
        }
        const lowerEmail = params.emailInvite?.trim().toLowerCase() || "";
        const normPhone = params.phoneInvite?.trim()
          ? normalizePhoneNumber(params.phoneInvite)
          : null;
        setDemoState((prev) => {
          const used = new Set(prev.members.map((m) => m.id));
          const base = slugifyMemberId(params.displayName);
          let memberId = base;
          let idx = 2;
          while (used.has(memberId)) {
            memberId = `${base}-${idx}`;
            idx += 1;
          }
          const newMember: RosterMember = {
            id: memberId,
            displayName: params.displayName.trim(),
            avatarColor: pickAvatarColor(prev.members.length),
            status: "active",
            sortOrder: prev.members.length,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          };
          const daysInMonth = getDaysInMonth(activeMonth.year, activeMonth.month);
          const emptyDays: MealDaysMap = {};
          for (let d = 1; d <= daysInMonth; d += 1) {
            emptyDays[String(d)] = { l: 0, d: 0 };
          }
          const currentMeals = prev.mealsByMonth[activeMonth.monthKey] ?? {};

          const nextEmailInvites =
            !params.registeredUid && lowerEmail
              ? [
                  ...prev.emailInvites.filter((i) => i.email !== lowerEmail),
                  {
                    email: lowerEmail,
                    memberId,
                    messId: prev.mess.id,
                    messName: prev.mess.name,
                    createdAt: Date.now(),
                  },
                ]
              : prev.emailInvites;

          const nextPhoneInvites =
            !params.registeredUid && normPhone
              ? [
                  ...prev.phoneInvites.filter((i) => i.phoneNumber !== normPhone),
                  {
                    phoneNumber: normPhone,
                    memberId,
                    messId: prev.mess.id,
                    messName: prev.mess.name,
                    createdAt: Date.now(),
                  },
                ]
              : prev.phoneInvites;

          const nextMemberships =
            params.registeredUid &&
            !prev.memberships.some((m) => m.uid === params.registeredUid)
              ? [
                  ...prev.memberships,
                  {
                    uid: params.registeredUid,
                    role: "member" as const,
                    displayName: params.displayName.trim(),
                    linkedMemberId: memberId,
                    joinSource: "manager_added" as const,
                    inviteCodeUsed: null,
                    joinedAt: Date.now(),
                  },
                ]
              : prev.memberships;

          const nextDemoContacts = params.registeredUid
            ? prev.demoContacts.map((c) =>
                c.uid === params.registeredUid
                  ? { ...c, activeMessId: prev.mess.id, updatedAt: Date.now() }
                  : c,
              )
            : prev.demoContacts;

          return {
            ...prev,
            members: [...prev.members, newMember],
            memberships: nextMemberships,
            demoContacts: nextDemoContacts,
            emailInvites: nextEmailInvites,
            phoneInvites: nextPhoneInvites,
            mealsByMonth: {
              ...prev.mealsByMonth,
              [activeMonth.monthKey]: {
                ...currentMeals,
                [memberId]: emptyDays,
              },
            },
            logsByMonth: appendDemoLog(
              prev,
              activeMonth.monthKey,
              "member_added",
              `Added member ${params.displayName.trim()}${params.registeredUid ? " (linked registered account)" : ""}`,
            ),
          };
        });
        pushToast({
          variant: "success",
          title: `Added ${params.displayName.trim()}`,
          description: params.registeredUid
            ? "Registered account attached directly (Demo)."
            : undefined,
        });
        return;
      }

      if (!user) return;
      const clients = getFirebaseClients();
      if (!clients) return;
      await fsAddRosterMember(clients.db, {
        messId: mess.id,
        messName: mess.name,
        monthKey: activeMonth.monthKey,
        year: activeMonth.year,
        month: activeMonth.month,
        displayName: params.displayName,
        emailInvite: params.emailInvite,
        phoneInvite: params.phoneInvite,
        registeredUid: params.registeredUid,
        existingMembers: members,
        actorUid: user.uid,
        actorName: myMembership?.displayName ?? user.displayName ?? "Manager",
      });
      pushToast({
        variant: "success",
        title: `Added ${params.displayName.trim()}`,
        description: params.registeredUid
          ? "Registered account linked immediately."
          : undefined,
      });
    },
    [
      activeMonth,
      appendDemoLog,
      assertManagerWrite,
      demoState.demoContacts,
      isDemoMode,
      members,
      mess,
      myMembership?.displayName,
      pushToast,
      user,
    ],
  );

  const removeMember = useCallback(
    async (member: RosterMember): Promise<boolean> => {
      if (!assertManagerWrite() || !activeMonth || !mess) return false;

      const check = canRemoveMessMember({
        mess,
        targetMemberId: member.id,
        memberships,
      });
      if (!check.ok) {
        pushToast({
          variant: "error",
          title: "Cannot remove active Manager",
          description: check.reason,
        });
        return false;
      }

      if (isDemoMode) {
        const linked = check.linkedMembership;
        setDemoState((prev) => {
          const prevMeals = {
            ...(prev.mealsByMonth[activeMonth.monthKey] ?? {}),
          };
          delete prevMeals[member.id];

          const nextMonths = prev.months.map((mo) => {
            if (mo.monthKey !== activeMonth.monthKey) return mo;
            const nextCustomShares = { ...mo.utilityConfig.customShares };
            delete nextCustomShares[member.id];
            return {
              ...mo,
              utilityConfig: {
                ...mo.utilityConfig,
                activeMemberIds: mo.utilityConfig.activeMemberIds.filter(
                  (id) => id !== member.id,
                ),
                customShares: nextCustomShares,
              },
            };
          });

          return {
            ...prev,
            members: prev.members.filter((m) => m.id !== member.id),
            memberships: linked
              ? prev.memberships.filter((m) => m.uid !== linked.uid)
              : prev.memberships,
            demoContacts: linked
              ? prev.demoContacts.map((c) =>
                  c.uid === linked.uid
                    ? { ...c, activeMessId: null, updatedAt: Date.now() }
                    : c,
                )
              : prev.demoContacts,
            emailInvites: prev.emailInvites.filter(
              (i) => i.memberId !== member.id,
            ),
            phoneInvites: prev.phoneInvites.filter(
              (i) => i.memberId !== member.id,
            ),
            months: nextMonths,
            mealsByMonth: {
              ...prev.mealsByMonth,
              [activeMonth.monthKey]: prevMeals,
            },
            logsByMonth: appendDemoLog(
              prev,
              activeMonth.monthKey,
              "member_removed",
              `Removed member ${member.displayName}${linked ? " and released linked account" : ""}`,
            ),
          };
        });
        pushToast({
          variant: "info",
          title: `Removed ${member.displayName} (Demo)`,
          description: check.linkedMembership
            ? "Linked account is now unlocked to create or join another Mess."
            : undefined,
        });
        return true;
      }

      if (!user) return false;
      const clients = getFirebaseClients();
      if (!clients) return false;
      try {
        const res = await fsRemoveRosterMember(clients.db, {
          messId: mess.id,
          monthKey: activeMonth.monthKey,
          memberId: member.id,
          displayName: member.displayName,
          actorUid: user.uid,
          actorName: myMembership?.displayName ?? user.displayName ?? "Manager",
        });
        pushToast({
          variant: "info",
          title: `Removed ${member.displayName}`,
          description: res.unlinkedUid
            ? "Their account is now free to create or join another Mess."
            : "Roster slot cleared for the current month.",
        });
        return true;
      } catch (err) {
        pushToast({
          variant: "error",
          title: "Could not remove member",
          description:
            err instanceof Error ? err.message : "Permission denied or failed.",
        });
        return false;
      }
    },
    [
      activeMonth,
      appendDemoLog,
      assertManagerWrite,
      isDemoMode,
      memberships,
      mess,
      myMembership,
      pushToast,
      user,
    ],
  );

  const leaveMess = useCallback(async (): Promise<boolean> => {
    if (!mess) return false;
    const actorUid = isDemoMode ? demoActorUid : user?.uid ?? "";
    if (!actorUid) return false;

    const leaveCheck = canLeaveMess({ mess, actorUid });
    if (!leaveCheck.ok) {
      pushToast({
        variant: "error",
        title: "Manager handover required",
        description: leaveCheck.reason,
      });
      return false;
    }

    if (isDemoMode) {
      const cleanName = myMembership?.displayName ?? "Rafiq";
      setDemoState((prev) => ({
        ...prev,
        memberships: prev.memberships.filter((m) => m.uid !== actorUid),
        demoContacts: prev.demoContacts.map((c) =>
          c.uid === actorUid
            ? { ...c, activeMessId: null, updatedAt: Date.now() }
            : c,
        ),
        logsByMonth: activeMonth
          ? appendDemoLog(
              prev,
              activeMonth.monthKey,
              "member_left",
              `${cleanName} left the Mess`,
              { uid: actorUid, name: cleanName },
            )
          : prev.logsByMonth,
      }));
      pushToast({
        variant: "info",
        title: `Left ${mess.name} (Demo)`,
        description:
          "Use 'Reset Demo Data' or switch back to Manager (Sadi) to restore Rafiq.",
      });
      return true;
    }

    if (!user) return false;
    const clients = getFirebaseClients();
    if (!clients) return false;

    userInitiatedLeaveRef.current = true;
    try {
      await fsLeaveCurrentMess(clients.db, {
        messId: mess.id,
        monthKey: activeMonth?.monthKey ?? "",
        uid: user.uid,
        displayName:
          myMembership?.displayName ??
          user.displayName ??
          user.email?.split("@")[0] ??
          "Member",
        email: user.email,
        phoneNumber: user.phoneNumber,
      });
      pushToast({
        variant: "info",
        title: `Left ${mess.name}`,
        description: "You can now create a new Mess or join another group.",
      });
      return true;
    } catch (err) {
      userInitiatedLeaveRef.current = false;
      pushToast({
        variant: "error",
        title: "Could not leave Mess",
        description:
          err instanceof Error ? err.message : "Permission denied or failed.",
      });
      return false;
    }
  }, [
    activeMonth,
    appendDemoLog,
    demoActorUid,
    isDemoMode,
    mess,
    myMembership,
    pushToast,
    user,
  ]);

  const toggleMemberStatus = useCallback(
    async (member: RosterMember) => {
      if (!assertManagerWrite() || !activeMonth || !mess) return;
      const nextStatus: MemberStatus =
        member.status === "active" ? "archived" : "active";

      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          members: prev.members.map((m) =>
            m.id === member.id ? { ...m, status: nextStatus } : m,
          ),
          logsByMonth: appendDemoLog(
            prev,
            activeMonth.monthKey,
            "member_updated",
            `${nextStatus === "archived" ? "Archived" : "Reactivated"} member ${member.displayName}`,
          ),
        }));
        pushToast({
          variant: "info",
          title: `${member.displayName} ${nextStatus}`,
        });
        return;
      }

      if (!user) return;
      const clients = getFirebaseClients();
      if (!clients) return;
      await fsUpdateMemberStatus(clients.db, {
        messId: mess.id,
        monthKey: activeMonth.monthKey,
        memberId: member.id,
        displayName: member.displayName,
        status: nextStatus,
        actorUid: user.uid,
        actorName: myMembership?.displayName ?? user.displayName ?? "Manager",
      });
      pushToast({
        variant: "info",
        title: `${member.displayName} ${nextStatus}`,
      });
    },
    [
      activeMonth,
      appendDemoLog,
      assertManagerWrite,
      isDemoMode,
      mess,
      myMembership?.displayName,
      pushToast,
      user,
    ],
  );

  const sendMemberEmailInvite = useCallback(
    async (memberId: string, email: string) => {
      if (!assertManagerWrite() || !mess) return;
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          emailInvites: [
            ...prev.emailInvites.filter(
              (i) => i.email !== email.trim().toLowerCase(),
            ),
            {
              email: email.trim().toLowerCase(),
              memberId,
              messId: mess.id,
              messName: mess.name,
              createdAt: Date.now(),
            },
          ],
        }));
        pushToast({
          variant: "success",
          title: "Email pre-invite saved (Demo)",
        });
        return;
      }
      const clients = getFirebaseClients();
      if (!clients) return;
      await fsAssignEmailInvite(clients.db, {
        messId: mess.id,
        messName: mess.name,
        memberId,
        email,
      });
      pushToast({
        variant: "success",
        title: "Email pre-invite saved",
        description: `${email.trim().toLowerCase()} will auto-link on sign-in.`,
      });
    },
    [assertManagerWrite, isDemoMode, mess, pushToast],
  );

  const sendMemberPhoneInvite = useCallback(
    async (memberId: string, phoneNumber: string) => {
      if (!assertManagerWrite() || !mess) return;
      const normalized = normalizePhoneNumber(phoneNumber);
      if (!normalized) {
        pushToast({
          variant: "error",
          title: "Invalid phone number",
          description:
            "Use E.164 or local BD format (e.g. 01712345678 or +8801712345678).",
        });
        return;
      }
      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          phoneInvites: [
            ...prev.phoneInvites.filter((i) => i.phoneNumber !== normalized),
            {
              phoneNumber: normalized,
              memberId,
              messId: mess.id,
              messName: mess.name,
              createdAt: Date.now(),
            },
          ],
        }));
        pushToast({
          variant: "success",
          title: "Phone pre-invite saved (Demo)",
        });
        return;
      }
      const clients = getFirebaseClients();
      if (!clients) return;
      await fsAssignPhoneInvite(clients.db, {
        messId: mess.id,
        messName: mess.name,
        memberId,
        phoneNumber: normalized,
      });
      pushToast({
        variant: "success",
        title: "Phone pre-invite saved",
        description: `${normalized} will auto-link when signing in via Phone OTP.`,
      });
    },
    [assertManagerWrite, isDemoMode, mess, pushToast],
  );

  const initiateTransfer = useCallback(
    async (params: {
      targetUid: string | null;
      targetEmail: string | null;
      targetPhone: string | null;
      targetMemberId: string | null;
      targetName: string;
      targetMonthKey: string;
    }): Promise<{ transferId: string; handoverCode: string } | null> => {
      if (!assertManagerWrite() || !mess || !activeMonth) return null;

      const actorUid = isDemoMode ? demoActorUid : user?.uid ?? "";
      const check = canInitiateManagerTransfer({
        mess,
        actorUid,
        targetUid: params.targetUid,
        targetEmail: params.targetEmail,
        targetPhone: params.targetPhone,
        actorEmail: isDemoMode ? "sadi@messledger.demo" : user?.email ?? null,
        actorPhone: isDemoMode
          ? "+8801711111111"
          : user?.phoneNumber ?? null,
      });

      if (!check.ok) {
        pushToast({
          variant: "error",
          title: "Cannot initiate handover",
          description: check.reason,
        });
        return null;
      }

      if (isDemoMode) {
        const handoverCode = generateHandoverCode();
        const transferId = `demo-tr-${Date.now()}`;
        const normEmail = params.targetEmail
          ? params.targetEmail.trim().toLowerCase()
          : null;
        const normPhone = params.targetPhone
          ? normalizePhoneNumber(params.targetPhone)
          : null;

        const newTransfer: ManagerTransfer = {
          id: transferId,
          messId: mess.id,
          messName: mess.name,
          fromUid: actorUid,
          fromName: myMembership?.displayName ?? mess.managerName,
          targetUid: params.targetUid,
          targetEmail: normEmail,
          targetPhone: normPhone,
          targetMemberId: params.targetMemberId,
          targetName: params.targetName.trim(),
          targetMonthKey: params.targetMonthKey,
          handoverCode,
          status: "pending",
          acceptedByUid: null,
          createdAt: Date.now(),
          expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000,
          acceptedAt: null,
        };

        setDemoState((prev) => ({
          ...prev,
          managerTransfers: [newTransfer, ...prev.managerTransfers],
          logsByMonth: appendDemoLog(
            prev,
            activeMonth.monthKey,
            "manager_transfer_initiated",
            `Initiated Manager handover invite for ${params.targetName.trim()} (effective ${params.targetMonthKey})`,
          ),
        }));

        pushToast({
          variant: "success",
          title: "Handover invite created (Demo)",
          description: `Share code ${handoverCode} or switch Demo persona to accept.`,
        });
        return { transferId, handoverCode };
      }

      if (!user) return null;
      const clients = getFirebaseClients();
      if (!clients) return null;

      const res = await fsInitiateManagerTransfer(clients.db, {
        messId: mess.id,
        messName: mess.name,
        fromUid: user.uid,
        fromName: myMembership?.displayName ?? mess.managerName,
        targetUid: params.targetUid,
        targetEmail: params.targetEmail,
        targetPhone: params.targetPhone,
        targetMemberId: params.targetMemberId,
        targetName: params.targetName,
        targetMonthKey: params.targetMonthKey,
        currentMonthKey: activeMonth.monthKey,
      });

      pushToast({
        variant: "success",
        title: "Manager promotion invite sent",
        description: `Share handover code ${res.handoverCode} with ${params.targetName.trim()}.`,
      });
      return res;
    },
    [
      activeMonth,
      appendDemoLog,
      assertManagerWrite,
      demoActorUid,
      isDemoMode,
      mess,
      myMembership?.displayName,
      pushToast,
      user,
    ],
  );

  const cancelTransfer = useCallback(
    async (transfer: ManagerTransfer) => {
      if (!assertManagerWrite() || !mess || !activeMonth) return;

      if (isDemoMode) {
        setDemoState((prev) => ({
          ...prev,
          managerTransfers: prev.managerTransfers.map((tr) =>
            tr.id === transfer.id ? { ...tr, status: "cancelled" } : tr,
          ),
          logsByMonth: appendDemoLog(
            prev,
            activeMonth.monthKey,
            "manager_transfer_cancelled",
            `Cancelled pending Manager handover invite for ${transfer.targetName}`,
          ),
        }));
        pushToast({
          variant: "info",
          title: "Handover invite cancelled",
        });
        return;
      }

      if (!user) return;
      const clients = getFirebaseClients();
      if (!clients) return;

      await fsCancelManagerTransfer(clients.db, {
        messId: mess.id,
        transferId: transfer.id,
        handoverCode: transfer.handoverCode,
        targetName: transfer.targetName,
        monthKey: activeMonth.monthKey,
        actorUid: user.uid,
        actorName: myMembership?.displayName ?? user.displayName ?? "Manager",
      });
      pushToast({
        variant: "info",
        title: "Handover invite cancelled",
      });
    },
    [
      activeMonth,
      appendDemoLog,
      assertManagerWrite,
      isDemoMode,
      mess,
      myMembership?.displayName,
      pushToast,
      user,
    ],
  );

  const acceptTransfer = useCallback(
    async (
      transfer: ManagerTransfer,
      handoverCode?: string,
    ): Promise<boolean> => {
      if (isDemoMode) {
        const actor =
          demoActorUid === "demo-manager-uid"
            ? {
                uid: "demo-manager-uid",
                displayName: myMembership?.displayName ?? "Sadi",
                email: "sadi@messledger.demo",
                emailVerified: true,
                phoneNumber: "+8801711111111",
              }
            : {
                uid: "demo-member-uid",
                displayName: myMembership?.displayName ?? "Rafiq",
                email: "rafiq@messledger.demo",
                emailVerified: true,
                phoneNumber: "+8801722222222",
              };

        try {
          let nextMessName = transfer.messName;
          setDemoState((prev) => {
            const oldName = prev.mess.managerName;
            const transition = applyManagerHandoverTransition({
              mess: prev.mess,
              memberships: prev.memberships,
              months: prev.months,
              transfers: prev.managerTransfers,
              transferId: transfer.id,
              actor,
            });
            nextMessName = transition.mess.name;
            const logMonth = prev.months.some(
              (m) => m.monthKey === transfer.targetMonthKey,
            )
              ? transfer.targetMonthKey
              : activeMonth?.monthKey ?? transfer.targetMonthKey;

            return {
              ...prev,
              mess: transition.mess,
              memberships: transition.memberships,
              months: transition.months,
              managerTransfers: transition.transfers,
              logsByMonth: appendDemoLog(
                prev,
                logMonth,
                "manager_transferred",
                `Manager role transferred from ${oldName} to ${transition.mess.managerName} (${transfer.targetMonthKey})`,
                {
                  uid: actor.uid,
                  name: transition.mess.managerName,
                },
              ),
            };
          });
          setPreviewOverride(false);
          pushToast({
            variant: "success",
            title: `You are now Manager of ${nextMessName}`,
            description:
              "Previous Manager has been atomically demoted to Read-Only Member.",
          });
          return true;
        } catch (err) {
          pushToast({
            variant: "error",
            title: "Handover failed",
            description: err instanceof Error ? err.message : "Could not accept invite.",
          });
          return false;
        }
      }

      if (!user) return false;
      if (activeMessId && activeMessId !== transfer.messId) {
        pushToast({
          variant: "error",
          title: "One-Mess-Per-User Limit",
          description:
            "You are already active in another Mess. Leave your current Mess before accepting Manager promotion here.",
        });
        return false;
      }
      const clients = getFirebaseClients();
      if (!clients) return false;

      try {
        const res = await fsAcceptManagerTransfer(clients.db, {
          messId: transfer.messId,
          transferId: transfer.id,
          handoverCode,
          fallbackMonthKey:
            mess?.id === transfer.messId ? activeMonth?.monthKey : undefined,
          actor: {
            uid: user.uid,
            displayName:
              user.displayName?.trim() ||
              user.email?.split("@")[0] ||
              transfer.targetName ||
              "New Manager",
            email: user.email,
            emailVerified: user.emailVerified,
            phoneNumber: user.phoneNumber,
          },
        });
        await refreshPendingTransfers();
        if (authPortal === "manager") {
          setPreviewOverride(false);
        }
        pushToast({
          variant: "success",
          title: `Promoted to Manager of ${res.messName}`,
          description:
            "Previous Manager was atomically demoted to Read-Only Member.",
        });
        return true;
      } catch (err) {
        pushToast({
          variant: "error",
          title: "Handover failed",
          description:
            err instanceof Error ? err.message : "Could not accept promotion.",
        });
        return false;
      }
    },
    [
      activeMessId,
      activeMonth,
      appendDemoLog,
      authPortal,
      demoActorUid,
      isDemoMode,
      mess,
      myMembership?.displayName,
      pushToast,
      refreshPendingTransfers,
      user,
    ],
  );

  const acceptTransferByCode = useCallback(
    async (handoverCode: string): Promise<boolean> => {
      const clean = handoverCode.trim().toUpperCase();
      if (!clean) return false;
      if (isDemoMode) {
        const found = demoState.managerTransfers.find(
          (tr) =>
            tr.handoverCode.toUpperCase() === clean && tr.status === "pending",
        );
        if (!found) {
          pushToast({
            variant: "error",
            title: "Invalid handover code",
            description: "No active Demo handover matches this code.",
          });
          return false;
        }
        return acceptTransfer(found, clean);
      }

      const clients = getFirebaseClients();
      if (!clients || !user) return false;
      try {
        const found = await fsFindManagerTransferByCode(clients.db, clean);
        return await acceptTransfer(found, clean);
      } catch (err) {
        pushToast({
          variant: "error",
          title: "Invalid handover code",
          description:
            err instanceof Error ? err.message : "Check the code with the Manager.",
        });
        return false;
      }
    },
    [acceptTransfer, demoState.managerTransfers, isDemoMode, pushToast, user],
  );

  const saveMessSettings = useCallback(
    async (params: {
      name: string;
      currency: CurrencySymbol;
      inviteActive: boolean;
      rotateInviteCode: boolean;
    }) => {
      if (!assertManagerWrite() || !activeMonth || !mess) return;
      if (isDemoMode) {
        const nextCode = params.rotateInviteCode
          ? generateInviteCode()
          : mess.inviteCode;
        setDemoState((prev) => ({
          ...prev,
          mess: {
            ...prev.mess,
            name: params.name.trim(),
            currency: params.currency,
            inviteActive: params.inviteActive,
            inviteCode: nextCode,
            updatedAt: Date.now(),
          },
          logsByMonth: appendDemoLog(
            prev,
            activeMonth.monthKey,
            "settings_updated",
            `Updated mess settings (${params.name.trim()}, ${params.currency})`,
          ),
        }));
        pushToast({ variant: "success", title: "Mess settings saved" });
        return;
      }

      if (!user) return;
      const clients = getFirebaseClients();
      if (!clients) return;
      await fsUpdateMessSettings(clients.db, {
        mess,
        monthKey: activeMonth.monthKey,
        ...params,
        actorUid: user.uid,
        actorName: myMembership?.displayName ?? user.displayName ?? "Manager",
      });
      pushToast({ variant: "success", title: "Mess settings saved" });
    },
    [
      activeMonth,
      appendDemoLog,
      assertManagerWrite,
      isDemoMode,
      mess,
      myMembership?.displayName,
      pushToast,
      user,
    ],
  );

  const importCsv = useCallback(
    async (parsed: ParsedMessCsv) => {
      if (!assertManagerWrite() || !activeMonth || !mess) return;

      if (isDemoMode) {
        setDemoState((prev) => {
          const nextMembers = [...prev.members];
          const byName = new Map(
            nextMembers.map((m) => [m.displayName.toLowerCase(), m]),
          );
          const usedIds = new Set(nextMembers.map((m) => m.id));
          const nextMeals = {
            ...(prev.mealsByMonth[activeMonth.monthKey] ?? {}),
          };
          const nextDeposits = [
            ...(prev.depositsByMonth[activeMonth.monthKey] ?? []),
          ];
          const idByParsedName = new Map<string, string>();

          for (const pm of parsed.members) {
            const existing = byName.get(pm.displayName.toLowerCase());
            let memberId = existing?.id;
            if (!memberId) {
              const base = slugifyMemberId(pm.displayName);
              memberId = base;
              let s = 2;
              while (usedIds.has(memberId)) {
                memberId = `${base}-${s}`;
                s += 1;
              }
              usedIds.add(memberId);
              const created: RosterMember = {
                id: memberId,
                displayName: pm.displayName,
                avatarColor: pickAvatarColor(nextMembers.length),
                status: "active",
                sortOrder: nextMembers.length,
                createdAt: Date.now(),
                updatedAt: Date.now(),
              };
              nextMembers.push(created);
              byName.set(pm.displayName.toLowerCase(), created);
            }
            idByParsedName.set(pm.displayName, memberId);
            nextMeals[memberId] = pm.days;

            pm.deposits.forEach((dep, idx) => {
              nextDeposits.push({
                id: `csv-dep-${memberId}-${idx}-${Date.now()}`,
                monthKey: activeMonth.monthKey,
                memberId: memberId!,
                installmentLabel: dep.installmentLabel,
                amount: dep.amount,
                day: Math.min(idx * 10 + 1, getDaysInMonth(activeMonth.year, activeMonth.month)),
                note: "Imported from CSV",
                createdByUid: "demo-manager-uid",
                createdAt: Date.now(),
                updatedAt: Date.now(),
              });
            });
          }

          const nextBazar: BazarEntry[] = [
            ...(prev.bazarByMonth[activeMonth.monthKey] ?? []),
            ...parsed.bazarEntries.map((b, idx) => ({
              id: `csv-bazar-${idx}-${Date.now()}`,
              monthKey: activeMonth.monthKey,
              day: b.day,
              dateIso: b.dateIso,
              amount: b.amount,
              items: b.items,
              shopperMemberId: null,
              shopperName: b.shopperName,
              createdByUid: "demo-manager-uid",
              createdAt: Date.now() + idx,
              updatedAt: Date.now() + idx,
            })),
          ];

          const mappedCustom: Record<string, number> = {};
          for (const [name, amt] of Object.entries(
            parsed.utilityConfig.customShares,
          )) {
            const id = idByParsedName.get(name);
            if (id) mappedCustom[id] = amt;
          }

          const updatedMonths = prev.months.map((m) =>
            m.monthKey === activeMonth.monthKey
              ? {
                  ...m,
                  utilityConfig: {
                    ...parsed.utilityConfig,
                    activeMemberIds: Array.from(idByParsedName.values()),
                    customShares: mappedCustom,
                  },
                  updatedAt: Date.now(),
                }
              : m,
          );

          return {
            ...prev,
            members: nextMembers,
            months: updatedMonths,
            mealsByMonth: {
              ...prev.mealsByMonth,
              [activeMonth.monthKey]: nextMeals,
            },
            bazarByMonth: {
              ...prev.bazarByMonth,
              [activeMonth.monthKey]: nextBazar,
            },
            depositsByMonth: {
              ...prev.depositsByMonth,
              [activeMonth.monthKey]: nextDeposits,
            },
            logsByMonth: appendDemoLog(
              prev,
              activeMonth.monthKey,
              "csv_imported",
              `Imported CSV: ${parsed.members.length} members and ${parsed.bazarEntries.length} daily bazar entries`,
            ),
          };
        });
        pushToast({
          variant: "success",
          title: "Spreadsheet imported",
          description: `Imported ${parsed.members.length} members & ${parsed.bazarEntries.length} bazar records.`,
        });
        return;
      }

      if (!user) return;
      const clients = getFirebaseClients();
      if (!clients) return;
      await fsImportCsvIntoMonth(clients.db, {
        messId: mess.id,
        monthKey: activeMonth.monthKey,
        year: activeMonth.year,
        month: activeMonth.month,
        parsed,
        existingMembers: members,
        actorUid: user.uid,
        actorName: myMembership?.displayName ?? user.displayName ?? "Manager",
      });
      pushToast({
        variant: "success",
        title: "Spreadsheet imported",
        description: `Imported ${parsed.members.length} members & ${parsed.bazarEntries.length} bazar records.`,
      });
    },
    [
      activeMonth,
      appendDemoLog,
      assertManagerWrite,
      isDemoMode,
      members,
      mess,
      myMembership?.displayName,
      pushToast,
      user,
    ],
  );

  const resetDemoData = useCallback(() => {
    setDemoState(createInitialDemoState());
    setDemoActiveMonthKey("2026-12");
    pushToast({ variant: "info", title: "Demo sandbox reset to defaults" });
  }, [pushToast]);

  return (
    <MessContext.Provider
      value={{
        loading: isDemoMode ? false : liveLoading,
        isDemoMode,
        mess,
        myMembership,
        memberships,
        realRole,
        effectiveRole,
        isManagerEffective,
        previewAsMember,
        setPreviewAsMember,
        members,
        emailInvites,
        phoneInvites,
        managerTransfers,
        pendingTransfersForMe,
        months,
        activeMonth,
        activeMonthKey: activeMonth?.monthKey ?? "",
        setActiveMonthKey,
        bazarEntries,
        depositEntries,
        logs,
        ledger,
        linkedMember,
        switchActiveMess,
        lookupContact,
        createMess,
        joinByInviteCode,
        linkSelfMember,
        createMonth,
        updateMealCell,
        addBazar,
        editBazar,
        removeBazar,
        addDeposit,
        editDeposit,
        removeDeposit,
        saveUtilityConfig,
        addMember,
        removeMember,
        leaveMess,
        toggleMemberStatus,
        sendMemberEmailInvite,
        sendMemberPhoneInvite,
        initiateTransfer,
        cancelTransfer,
        acceptTransfer,
        acceptTransferByCode,
        saveMessSettings,
        importCsv,
        resetDemoData,
      }}
    >
      {children}
    </MessContext.Provider>
  );
}

export function useMessWorkspace() {
  const ctx = useContext(MessContext);
  if (!ctx) {
    throw new Error(
      "useMessWorkspace must be used within a MessWorkspaceProvider",
    );
  }
  return ctx;
}
