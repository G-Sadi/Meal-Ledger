"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Archive,
  ArrowRightLeft,
  Check,
  Copy,
  Crown,
  Mail,
  Phone,
  RefreshCw,
  RotateCcw,
  Settings2,
  Shield,
  ShieldCheck,
  UserCheck,
  UserPlus,
  XCircle,
} from "lucide-react";
import { ThemeTriStateControl } from "@/components/theme/theme-control";
import {
  Badge,
  Button,
  Card,
  DialogModal,
  Input,
  Label,
  MemberAvatar,
  Switch,
} from "@/components/ui/primitives";
import { formatMonthKey, formatMonthLabel, parseMonthKey } from "@/lib/meal-math";
import { maskPhoneNumber, normalizePhoneNumber } from "@/lib/phone";
import {
  CURRENCY_OPTIONS,
  handoverCodeSchema,
  managerTransferInitiateSchema,
  memberInputSchema,
} from "@/lib/schemas";
import type {
  CurrencySymbol,
  EmailInvite,
  ManagerTransfer,
  MessMembership,
  MessWorkspace,
  MonthDocument,
  PhoneInvite,
  RosterMember,
} from "@/types/mess";

export function MessSettingsTab({
  mess,
  members,
  memberships,
  emailInvites,
  phoneInvites,
  managerTransfers,
  pendingTransfersForMe,
  months,
  activeMonthKey,
  canEdit,
  isDemoMode,
  linkedMemberId,
  onAddMember,
  onToggleMemberStatus,
  onSendEmailInvite,
  onSendPhoneInvite,
  onInitiateTransfer,
  onCancelTransfer,
  onAcceptTransfer,
  onAcceptTransferByCode,
  onSaveMessSettings,
  onLinkSelfMember,
  onResetDemoData,
}: {
  mess: MessWorkspace;
  members: RosterMember[];
  memberships: MessMembership[];
  emailInvites: EmailInvite[];
  phoneInvites: PhoneInvite[];
  managerTransfers: ManagerTransfer[];
  pendingTransfersForMe: ManagerTransfer[];
  months: MonthDocument[];
  activeMonthKey: string;
  canEdit: boolean;
  isDemoMode: boolean;
  linkedMemberId: string | null;
  onAddMember: (params: {
    displayName: string;
    emailInvite?: string;
    phoneInvite?: string;
  }) => Promise<void>;
  onToggleMemberStatus: (member: RosterMember) => Promise<void>;
  onSendEmailInvite: (memberId: string, email: string) => Promise<void>;
  onSendPhoneInvite: (memberId: string, phoneNumber: string) => Promise<void>;
  onInitiateTransfer: (params: {
    targetUid: string | null;
    targetEmail: string | null;
    targetPhone: string | null;
    targetMemberId: string | null;
    targetName: string;
    targetMonthKey: string;
  }) => Promise<{ transferId: string; handoverCode: string } | null>;
  onCancelTransfer: (transfer: ManagerTransfer) => Promise<void>;
  onAcceptTransfer: (
    transfer: ManagerTransfer,
    handoverCode?: string,
  ) => Promise<boolean>;
  onAcceptTransferByCode: (handoverCode: string) => Promise<boolean>;
  onSaveMessSettings: (params: {
    name: string;
    currency: CurrencySymbol;
    inviteActive: boolean;
    rotateInviteCode: boolean;
  }) => Promise<void>;
  onLinkSelfMember: (memberId: string) => Promise<void>;
  onResetDemoData: () => void;
}) {
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [memberError, setMemberError] = useState<string | null>(null);
  const [addingMember, setAddingMember] = useState(false);

  const [messName, setMessName] = useState(mess.name);
  const [currency, setCurrency] = useState<CurrencySymbol>(mess.currency);
  const [inviteActive, setInviteActive] = useState(mess.inviteActive);
  const [savingSettings, setSavingSettings] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const [assigning, setAssigning] = useState<{
    memberId: string;
    type: "email" | "phone";
  } | null>(null);
  const [assignEmailValue, setAssignEmailValue] = useState("");
  const [assignPhoneValue, setAssignPhoneValue] = useState("");
  const [assignError, setAssignError] = useState<string | null>(null);

  // Manager Handover states
  const eligibleMemberships = useMemo(
    () => memberships.filter((m) => m.uid !== mess.managerUid),
    [memberships, mess.managerUid],
  );

  const monthChoices = useMemo(() => {
    const base = activeMonthKey
      ? parseMonthKey(activeMonthKey)
      : { year: new Date().getFullYear(), month: new Date().getMonth() + 1 };
    const choices = new Map<string, string>();
    for (const m of months) {
      choices.set(m.monthKey, m.label);
    }
    for (let offset = 0; offset <= 3; offset += 1) {
      const totalMonths = base.year * 12 + (base.month - 1) + offset;
      const y = Math.floor(totalMonths / 12);
      const mo = (totalMonths % 12) + 1;
      const key = formatMonthKey(y, mo);
      if (!choices.has(key)) {
        choices.set(key, `${formatMonthLabel(y, mo)} (Upcoming)`);
      }
    }
    return Array.from(choices.entries()).map(([key, label]) => ({
      key,
      label,
    }));
  }, [activeMonthKey, months]);

  const defaultNextMonthKey = useMemo(() => {
    if (!activeMonthKey) return formatMonthKey(2027, 1);
    const { year, month } = parseMonthKey(activeMonthKey);
    const nextTotal = year * 12 + (month - 1) + 1;
    return formatMonthKey(Math.floor(nextTotal / 12), (nextTotal % 12) + 1);
  }, [activeMonthKey]);

  const [nomineeMode, setNomineeMode] = useState<"joined" | "contact">(
    eligibleMemberships.length > 0 ? "joined" : "contact",
  );
  const [selectedTargetUid, setSelectedTargetUid] = useState(
    eligibleMemberships[0]?.uid ?? "",
  );
  const [nomineeName, setNomineeName] = useState("");
  const [nomineeEmail, setNomineeEmail] = useState("");
  const [nomineePhone, setNomineePhone] = useState("");
  const [nomineeMemberId, setNomineeMemberId] = useState("");
  const [targetMonthKey, setTargetMonthKey] = useState(defaultNextMonthKey);
  const [transferError, setTransferError] = useState<string | null>(null);
  const [confirmTransferOpen, setConfirmTransferOpen] = useState(false);
  const [pendingPayload, setPendingPayload] = useState<{
    targetUid: string | null;
    targetEmail: string | null;
    targetPhone: string | null;
    targetMemberId: string | null;
    targetName: string;
    targetMonthKey: string;
  } | null>(null);
  const [submittingTransfer, setSubmittingTransfer] = useState(false);
  const [copiedHandoverId, setCopiedHandoverId] = useState<string | null>(null);

  const [claimCode, setClaimCode] = useState("");
  const [claimCodeError, setClaimCodeError] = useState<string | null>(null);
  const [claiming, setClaiming] = useState(false);

  const emailInviteByMemberId = new Map(
    emailInvites.map((inv) => [inv.memberId, inv.email]),
  );
  const phoneInviteByMemberId = new Map(
    phoneInvites.map((inv) => [inv.memberId, inv.phoneNumber]),
  );

  const pendingOutgoingTransfers = managerTransfers.filter(
    (tr) => tr.status === "pending" && tr.messId === mess.id,
  );

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = memberInputSchema.safeParse({
      displayName: newName,
      emailInvite: newEmail,
      phoneInvite: newPhone,
    });
    if (!parsed.success) {
      setMemberError(parsed.error.issues[0]?.message ?? "Invalid member input");
      return;
    }
    setAddingMember(true);
    setMemberError(null);
    try {
      await onAddMember({
        displayName: parsed.data.displayName,
        emailInvite: parsed.data.emailInvite || undefined,
        phoneInvite: parsed.data.phoneInvite || undefined,
      });
      setNewName("");
      setNewEmail("");
      setNewPhone("");
    } catch (err) {
      setMemberError(
        err instanceof Error ? err.message : "Failed to add member",
      );
    } finally {
      setAddingMember(false);
    }
  };

  const handleCopyText = async (value: string, handoverId?: string) => {
    try {
      await navigator.clipboard.writeText(value);
      if (handoverId) {
        setCopiedHandoverId(handoverId);
        setTimeout(() => setCopiedHandoverId(null), 1800);
      } else {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 1800);
      }
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleSaveSettings = async (rotateInviteCode = false) => {
    if (!messName.trim()) return;
    setSavingSettings(true);
    try {
      await onSaveMessSettings({
        name: messName.trim(),
        currency,
        inviteActive,
        rotateInviteCode,
      });
    } finally {
      setSavingSettings(false);
    }
  };

  const handlePrepareTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    setTransferError(null);

    let candidate: {
      targetUid: string | null;
      targetEmail: string | null;
      targetPhone: string | null;
      targetMemberId: string | null;
      targetName: string;
      targetMonthKey: string;
    };

    if (nomineeMode === "joined") {
      const picked = eligibleMemberships.find(
        (m) => m.uid === selectedTargetUid,
      );
      if (!picked) {
        setTransferError("Select an eligible joined member account.");
        return;
      }
      candidate = {
        targetUid: picked.uid,
        targetEmail: null,
        targetPhone: null,
        targetMemberId: picked.linkedMemberId,
        targetName: picked.displayName,
        targetMonthKey,
      };
    } else {
      const normalizedEmail = nomineeEmail.trim()
        ? nomineeEmail.trim().toLowerCase()
        : null;
      const normalizedPhone = nomineePhone.trim()
        ? normalizePhoneNumber(nomineePhone)
        : null;
      if (nomineePhone.trim() && !normalizedPhone) {
        setTransferError(
          "Enter a valid phone number (e.g. 01712345678 or +8801712345678).",
        );
        return;
      }
      candidate = {
        targetUid: null,
        targetEmail: normalizedEmail,
        targetPhone: normalizedPhone,
        targetMemberId: nomineeMemberId || null,
        targetName: nomineeName.trim(),
        targetMonthKey,
      };
    }

    const parsed = managerTransferInitiateSchema.safeParse(candidate);
    if (!parsed.success) {
      setTransferError(
        parsed.error.issues[0]?.message ?? "Invalid handover details",
      );
      return;
    }

    setPendingPayload(parsed.data);
    setConfirmTransferOpen(true);
  };

  const handleConfirmTransfer = async () => {
    if (!pendingPayload) return;
    setSubmittingTransfer(true);
    try {
      const res = await onInitiateTransfer(pendingPayload);
      if (res) {
        setConfirmTransferOpen(false);
        setPendingPayload(null);
        setNomineeName("");
        setNomineeEmail("");
        setNomineePhone("");
      }
    } finally {
      setSubmittingTransfer(false);
    }
  };

  const handleClaimByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = handoverCodeSchema.safeParse({ handoverCode: claimCode });
    if (!parsed.success) {
      setClaimCodeError(parsed.error.issues[0]?.message ?? "Invalid code");
      return;
    }
    setClaimCodeError(null);
    setClaiming(true);
    try {
      const ok = await onAcceptTransferByCode(parsed.data.handoverCode);
      if (ok) setClaimCode("");
    } finally {
      setClaiming(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Left: Roster Members & Invites */}
      <Card className="p-4 sm:p-5 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Mess Members Directory
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {members.filter((m) => m.status === "active").length} active •{" "}
              {members.filter((m) => m.status === "archived").length} archived
            </p>
          </div>
          {!canEdit ? (
            <Badge tone="neutral">Read-Only Directory</Badge>
          ) : null}
        </div>

        {/* Member Self-Link Selector */}
        {!canEdit || !linkedMemberId ? (
          <div className="mt-4 rounded-xl border border-indigo-200/80 bg-indigo-50/50 p-3 dark:border-indigo-900/50 dark:bg-indigo-950/25">
            <div className="flex items-center gap-2 text-xs font-semibold text-indigo-800 dark:text-indigo-300">
              <UserCheck className="h-4 w-4" />
              Link Your Account to a Roster Member
            </div>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              Highlights your row in the 31-day matrix and powers your personal
              mobile summary card.
            </p>
            <select
              aria-label="Select your roster identity"
              value={linkedMemberId ?? ""}
              onChange={(e) => {
                if (e.target.value) void onLinkSelfMember(e.target.value);
              }}
              className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
            >
              <option value="" disabled>
                Choose your name...
              </option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.displayName}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {canEdit ? (
          <form
            onSubmit={(e) => void handleAddMember(e)}
            className="mt-4 grid grid-cols-1 gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 sm:grid-cols-12 dark:border-slate-800 dark:bg-slate-950/60"
          >
            <div className="sm:col-span-4">
              <Input
                type="text"
                placeholder="Name (e.g. Tariq)"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                aria-label="New member display name"
                required
              />
            </div>
            <div className="sm:col-span-3">
              <Input
                type="email"
                placeholder="Email invite (optional)"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                aria-label="Optional member email invite"
              />
            </div>
            <div className="sm:col-span-3">
              <Input
                type="tel"
                placeholder="Phone 017... (opt)"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                aria-label="Optional member phone invite"
              />
            </div>
            <div className="sm:col-span-2">
              <Button
                type="submit"
                variant="primary"
                className="w-full"
                disabled={addingMember}
              >
                <UserPlus className="h-3.5 w-3.5" />
                Add
              </Button>
            </div>
            {memberError ? (
              <p className="text-xs text-rose-600 sm:col-span-12">
                {memberError}
              </p>
            ) : null}
          </form>
        ) : null}

        <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800/80">
          {members.map((member) => {
            const invitedEmail = emailInviteByMemberId.get(member.id);
            const invitedPhone = phoneInviteByMemberId.get(member.id);
            const isLinkedToMe = linkedMemberId === member.id;
            return (
              <div key={member.id} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <MemberAvatar
                      name={member.displayName}
                      color={member.avatarColor}
                    />
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {member.displayName}
                        </span>
                        {isLinkedToMe ? (
                          <Badge tone="indigo">You</Badge>
                        ) : null}
                        <Badge
                          tone={
                            member.status === "active" ? "emerald" : "neutral"
                          }
                        >
                          {member.status}
                        </Badge>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        {invitedEmail ? (
                          <span className="flex items-center gap-1">
                            <Mail className="h-3 w-3" />
                            {invitedEmail}
                          </span>
                        ) : null}
                        {invitedPhone ? (
                          <span className="flex items-center gap-1 font-mono">
                            <Phone className="h-3 w-3" />
                            {maskPhoneNumber(invitedPhone)}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  {canEdit ? (
                    <div className="flex flex-wrap items-center gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setAssignError(null);
                          if (
                            assigning?.memberId === member.id &&
                            assigning.type === "email"
                          ) {
                            setAssigning(null);
                          } else {
                            setAssignEmailValue(invitedEmail ?? "");
                            setAssigning({ memberId: member.id, type: "email" });
                          }
                        }}
                      >
                        <Mail className="h-3.5 w-3.5" />
                        Email
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setAssignError(null);
                          if (
                            assigning?.memberId === member.id &&
                            assigning.type === "phone"
                          ) {
                            setAssigning(null);
                          } else {
                            setAssignPhoneValue(invitedPhone ?? "");
                            setAssigning({ memberId: member.id, type: "phone" });
                          }
                        }}
                      >
                        <Phone className="h-3.5 w-3.5" />
                        Phone
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void onToggleMemberStatus(member)}
                      >
                        <Archive className="h-3.5 w-3.5" />
                        {member.status === "active" ? "Archive" : "Activate"}
                      </Button>
                    </div>
                  ) : null}
                </div>

                {canEdit && assigning?.memberId === member.id ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      setAssignError(null);
                      if (assigning.type === "email") {
                        if (!assignEmailValue.trim()) return;
                        void onSendEmailInvite(member.id, assignEmailValue).then(
                          () => setAssigning(null),
                        );
                      } else {
                        const norm = normalizePhoneNumber(assignPhoneValue);
                        if (!norm) {
                          setAssignError(
                            "Enter valid phone (e.g. 01712345678 or +8801712345678).",
                          );
                          return;
                        }
                        void onSendPhoneInvite(member.id, norm).then(() =>
                          setAssigning(null),
                        );
                      }
                    }}
                    className="mt-2.5 flex flex-wrap items-center gap-2 pl-9"
                  >
                    {assigning.type === "email" ? (
                      <Input
                        type="email"
                        placeholder="roommate@gmail.com"
                        value={assignEmailValue}
                        onChange={(e) => setAssignEmailValue(e.target.value)}
                        className="flex-1"
                        required
                      />
                    ) : (
                      <Input
                        type="tel"
                        placeholder="01712345678 or +8801712345678"
                        value={assignPhoneValue}
                        onChange={(e) => setAssignPhoneValue(e.target.value)}
                        className="flex-1 font-mono"
                        required
                      />
                    )}
                    <Button type="submit" size="sm" variant="primary">
                      Save Invite
                    </Button>
                    {assignError ? (
                      <p className="w-full text-xs text-rose-600">{assignError}</p>
                    ) : null}
                  </form>
                ) : null}
              </div>
            );
          })}
        </div>
      </Card>

      {/* Right: Manager Rotation, Workspace Settings, Invite Code & Appearance */}
      <div className="space-y-4 lg:col-span-5">
        {/* Monthly Manager Rotation & Handover Card */}
        <Card className="border-indigo-200/90 p-4 sm:p-5 dark:border-indigo-900/60">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ArrowRightLeft className="h-4 w-4 text-indigo-500" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Monthly Manager Rotation
              </h2>
            </div>
            <Badge tone="indigo" className="gap-1">
              <Crown className="h-3 w-3" />
              {mess.managerName}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Strict single-active-manager governance. Handing over atomically
            demotes the outgoing Manager to Read-Only Member.
          </p>

          {pendingTransfersForMe.length > 0 ? (
            <div className="mt-3 space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-900/60 dark:bg-emerald-950/30">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                <ShieldCheck className="h-4 w-4" />
                Incoming Manager Promotion Invite
              </div>
              {pendingTransfersForMe.map((tr) => (
                <div
                  key={tr.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-white px-2.5 py-2 dark:border-emerald-900 dark:bg-slate-900"
                >
                  <div className="text-xs">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      From {tr.fromName}
                    </div>
                    <div className="text-slate-500">
                      Effective month:{" "}
                      <span className="font-mono font-semibold">
                        {tr.targetMonthKey}
                      </span>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="emerald"
                    onClick={() => void onAcceptTransfer(tr)}
                  >
                    Accept & Take Over
                  </Button>
                </div>
              ))}
            </div>
          ) : null}

          {canEdit ? (
            <div className="mt-4 space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-950">
                <button
                  type="button"
                  onClick={() => {
                    setTransferError(null);
                    setNomineeMode("joined");
                  }}
                  className={`rounded-lg py-1.5 text-xs font-semibold transition cursor-pointer ${
                    nomineeMode === "joined"
                      ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100"
                      : "text-slate-500"
                  }`}
                >
                  Joined Member
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTransferError(null);
                    setNomineeMode("contact");
                  }}
                  className={`rounded-lg py-1.5 text-xs font-semibold transition cursor-pointer ${
                    nomineeMode === "contact"
                      ? "bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100"
                      : "text-slate-500"
                  }`}
                >
                  By Email / Phone
                </button>
              </div>

              <form onSubmit={handlePrepareTransfer} className="space-y-3">
                {nomineeMode === "joined" ? (
                  <div>
                    <Label htmlFor="handover-joined-select">
                      Select Next Manager Account
                    </Label>
                    {eligibleMemberships.length === 0 ? (
                      <p className="mt-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
                        No other joined user accounts yet. Switch to{" "}
                        <strong>By Email / Phone</strong> to nominate anyone by
                        Email or Phone number.
                      </p>
                    ) : (
                      <select
                        id="handover-joined-select"
                        value={selectedTargetUid}
                        onChange={(e) => setSelectedTargetUid(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
                      >
                        {eligibleMemberships.map((m) => (
                          <option key={m.uid} value={m.uid}>
                            {m.displayName} (
                            {m.linkedMemberId
                              ? `linked: ${m.linkedMemberId}`
                              : "unlinked member"}
                            )
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div>
                      <Label htmlFor="handover-nominee-name">
                        Nominee Name
                      </Label>
                      <Input
                        id="handover-nominee-name"
                        value={nomineeName}
                        onChange={(e) => setNomineeName(e.target.value)}
                        placeholder="e.g. Rafiq"
                        className="mt-1"
                        required
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <Label htmlFor="handover-email">Email (optional)</Label>
                        <Input
                          id="handover-email"
                          type="email"
                          value={nomineeEmail}
                          onChange={(e) => setNomineeEmail(e.target.value)}
                          placeholder="rafiq@gmail.com"
                          className="mt-1"
                        />
                      </div>
                      <div>
                        <Label htmlFor="handover-phone">Phone (optional)</Label>
                        <Input
                          id="handover-phone"
                          type="tel"
                          value={nomineePhone}
                          onChange={(e) => setNomineePhone(e.target.value)}
                          placeholder="01712345678"
                          className="mt-1 font-mono"
                        />
                      </div>
                    </div>
                    <div>
                      <Label htmlFor="handover-roster-link">
                        Link Roster Row (optional)
                      </Label>
                      <select
                        id="handover-roster-link"
                        value={nomineeMemberId}
                        onChange={(e) => setNomineeMemberId(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
                      >
                        <option value="">Auto-match or select later</option>
                        {members.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.displayName}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                <div>
                  <Label htmlFor="handover-month-select">
                    Effective Month for Handover
                  </Label>
                  <select
                    id="handover-month-select"
                    value={targetMonthKey}
                    onChange={(e) => setTargetMonthKey(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
                  >
                    {monthChoices.map((mc) => (
                      <option key={mc.key} value={mc.key}>
                        {mc.label} ({mc.key})
                      </option>
                    ))}
                  </select>
                </div>

                {transferError ? (
                  <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
                    {transferError}
                  </p>
                ) : null}

                <Button
                  type="submit"
                  variant="primary"
                  className="w-full"
                  disabled={
                    nomineeMode === "joined" && eligibleMemberships.length === 0
                  }
                >
                  <ArrowRightLeft className="h-3.5 w-3.5" />
                  Initiate Manager Handover
                </Button>
              </form>

              {pendingOutgoingTransfers.length > 0 ? (
                <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Pending Handover Invites ({pendingOutgoingTransfers.length})
                  </div>
                  {pendingOutgoingTransfers.map((tr) => (
                    <div
                      key={tr.id}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs dark:border-slate-800 dark:bg-slate-950"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {tr.targetName}
                          </span>{" "}
                          <span className="text-slate-500">
                            ({tr.targetMonthKey})
                          </span>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => void onCancelTransfer(tr)}
                        >
                          <XCircle className="h-3.5 w-3.5 text-rose-500" />
                          Cancel
                        </Button>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <code className="rounded bg-white px-2 py-0.5 font-mono text-[11px] font-bold tracking-wider text-indigo-700 dark:bg-slate-900 dark:text-indigo-300">
                          {tr.handoverCode}
                        </code>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            void handleCopyText(tr.handoverCode, tr.id)
                          }
                        >
                          {copiedHandoverId === tr.id ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-500" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              Copy Handover Code
                            </>
                          )}
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : (
            <form
              onSubmit={(e) => void handleClaimByCode(e)}
              className="mt-4 space-y-2 border-t border-slate-100 pt-4 dark:border-slate-800"
            >
              <Label htmlFor="settings-claim-handover-code">
                Have a Manager Promotion Handover Code?
              </Label>
              <div className="flex items-center gap-2">
                <Input
                  id="settings-claim-handover-code"
                  value={claimCode}
                  onChange={(e) => setClaimCode(e.target.value.toUpperCase())}
                  placeholder="HM-XXXXXX"
                  className="font-mono text-xs uppercase tracking-wider"
                />
                <Button
                  type="submit"
                  size="sm"
                  variant="primary"
                  disabled={claiming || !claimCode.trim()}
                >
                  {claiming ? "Verifying..." : "Claim"}
                </Button>
              </div>
              {claimCodeError ? (
                <p className="text-xs text-rose-600">{claimCodeError}</p>
              ) : null}
            </form>
          )}
        </Card>

        <Card className="p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-indigo-500" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Invite Code & Access
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Share this code with roommates for instant read-only member access.
          </p>

          <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950">
            <code className="font-mono text-base font-bold tracking-widest text-slate-900 dark:text-slate-100">
              {mess.inviteCode}
            </code>
            <div className="flex items-center gap-1.5">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleCopyText(mess.inviteCode)}
              >
                {copiedCode ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy
                  </>
                )}
              </Button>
              {canEdit ? (
                <Button
                  variant="ghost"
                  size="icon"
                  title="Rotate invite code"
                  aria-label="Rotate invite code"
                  onClick={() => void handleSaveSettings(true)}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </Button>
              ) : null}
            </div>
          </div>

          {canEdit ? (
            <div className="mt-4 space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Accepting Invite Joins
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Pause anytime to lock membership
                  </div>
                </div>
                <Switch
                  checked={inviteActive}
                  onCheckedChange={setInviteActive}
                  aria-label="Toggle invite code active status"
                />
              </div>

              <div>
                <Label htmlFor="mess-name-input">Mess Name</Label>
                <Input
                  id="mess-name-input"
                  value={messName}
                  onChange={(e) => setMessName(e.target.value)}
                  className="mt-1"
                />
              </div>

              <div>
                <Label htmlFor="mess-currency-select">Display Currency</Label>
                <select
                  id="mess-currency-select"
                  value={currency}
                  onChange={(e) =>
                    setCurrency(e.target.value as CurrencySymbol)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
                >
                  {CURRENCY_OPTIONS.map((sym) => (
                    <option key={sym} value={sym}>
                      {sym}{" "}
                      {sym === "৳"
                        ? "(BDT Taka)"
                        : sym === "$"
                          ? "(USD)"
                          : sym === "₹"
                            ? "(INR)"
                            : sym === "€"
                              ? "(EUR)"
                              : "(GBP)"}
                    </option>
                  ))}
                </select>
              </div>

              <Button
                variant="primary"
                className="w-full"
                disabled={savingSettings}
                onClick={() => void handleSaveSettings(false)}
              >
                {savingSettings ? "Saving..." : "Save Mess Settings"}
              </Button>
            </div>
          ) : null}
        </Card>

        <Card className="p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <Settings2 className="h-4 w-4 text-slate-500" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Appearance & Sandbox
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Follows your OS color scheme by default or override below.
          </p>
          <div className="mt-3">
            <ThemeTriStateControl />
          </div>

          {isDemoMode ? (
            <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
              <Button
                variant="secondary"
                size="sm"
                onClick={onResetDemoData}
                className="w-full"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Demo Sandbox Dataset
              </Button>
            </div>
          ) : null}
        </Card>
      </div>
      {/* Irreversible Manager Handover Confirmation Modal */}
      <DialogModal
        open={confirmTransferOpen}
        onOpenChange={setConfirmTransferOpen}
        title="Confirm Manager Handover"
        description="Please review this permission transfer carefully."
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="space-y-1">
                <p className="font-bold">Irreversible Until Promoted Back</p>
                <p>
                  Once <strong>{pendingPayload?.targetName}</strong> accepts for{" "}
                  <span className="font-mono font-semibold">
                    {pendingPayload?.targetMonthKey}
                  </span>
                  , they gain full Manager authority and{" "}
                  <strong>
                    your account will be atomically demoted to Read-Only Member
                  </strong>
                  . You cannot make yourself Manager again unless the new
                  Manager promotes you.
                </p>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setConfirmTransferOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              disabled={submittingTransfer}
              onClick={() => void handleConfirmTransfer()}
            >
              {submittingTransfer
                ? "Sending Invite..."
                : "Confirm & Send Handover Invite"}
            </Button>
          </div>
        </div>
      </DialogModal>
    </div>
  );
}
