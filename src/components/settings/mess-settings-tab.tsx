"use client";

import React, { useState } from "react";
import {
  Archive,
  Check,
  Copy,
  Mail,
  RefreshCw,
  RotateCcw,
  Settings2,
  Shield,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { ThemeTriStateControl } from "@/components/theme/theme-control";
import {
  Badge,
  Button,
  Card,
  Input,
  Label,
  MemberAvatar,
  Switch,
} from "@/components/ui/primitives";
import { CURRENCY_OPTIONS, memberInputSchema } from "@/lib/schemas";
import type {
  CurrencySymbol,
  EmailInvite,
  MessWorkspace,
  RosterMember,
} from "@/types/mess";

export function MessSettingsTab({
  mess,
  members,
  emailInvites,
  canEdit,
  isDemoMode,
  linkedMemberId,
  onAddMember,
  onToggleMemberStatus,
  onSendEmailInvite,
  onSaveMessSettings,
  onLinkSelfMember,
  onResetDemoData,
}: {
  mess: MessWorkspace;
  members: RosterMember[];
  emailInvites: EmailInvite[];
  canEdit: boolean;
  isDemoMode: boolean;
  linkedMemberId: string | null;
  onAddMember: (params: {
    displayName: string;
    emailInvite?: string;
  }) => Promise<void>;
  onToggleMemberStatus: (member: RosterMember) => Promise<void>;
  onSendEmailInvite: (memberId: string, email: string) => Promise<void>;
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
  const [memberError, setMemberError] = useState<string | null>(null);
  const [addingMember, setAddingMember] = useState(false);

  const [messName, setMessName] = useState(mess.name);
  const [currency, setCurrency] = useState<CurrencySymbol>(mess.currency);
  const [inviteActive, setInviteActive] = useState(mess.inviteActive);
  const [savingSettings, setSavingSettings] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const [assigningMemberId, setAssigningMemberId] = useState<string | null>(
    null,
  );
  const [assignEmailValue, setAssignEmailValue] = useState("");

  const inviteByMemberId = new Map(
    emailInvites.map((inv) => [inv.memberId, inv.email]),
  );

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = memberInputSchema.safeParse({
      displayName: newName,
      emailInvite: newEmail,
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
      });
      setNewName("");
      setNewEmail("");
    } catch (err) {
      setMemberError(
        err instanceof Error ? err.message : "Failed to add member",
      );
    } finally {
      setAddingMember(false);
    }
  };

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(mess.inviteCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Ignore clipboard failures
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
            <div className="sm:col-span-5">
              <Input
                type="text"
                placeholder="Member name (e.g. Tariq)"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                aria-label="New member display name"
                required
              />
            </div>
            <div className="sm:col-span-5">
              <Input
                type="email"
                placeholder="Email invite (optional)"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                aria-label="Optional member email invite"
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
            const invitedEmail = inviteByMemberId.get(member.id);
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
                      {invitedEmail ? (
                        <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                          <Mail className="h-3 w-3" />
                          Pre-invited: {invitedEmail}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  {canEdit ? (
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          if (assigningMemberId === member.id) {
                            setAssigningMemberId(null);
                          } else {
                            setAssignEmailValue(invitedEmail ?? "");
                            setAssigningMemberId(member.id);
                          }
                        }}
                      >
                        <Mail className="h-3.5 w-3.5" />
                        Email Invite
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

                {canEdit && assigningMemberId === member.id ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!assignEmailValue.trim()) return;
                      void onSendEmailInvite(member.id, assignEmailValue).then(
                        () => setAssigningMemberId(null),
                      );
                    }}
                    className="mt-2.5 flex items-center gap-2 pl-9"
                  >
                    <Input
                      type="email"
                      placeholder="roommate@gmail.com"
                      value={assignEmailValue}
                      onChange={(e) => setAssignEmailValue(e.target.value)}
                      required
                    />
                    <Button type="submit" size="sm" variant="primary">
                      Save Invite
                    </Button>
                  </form>
                ) : null}
              </div>
            );
          })}
        </div>
      </Card>

      {/* Right: Workspace Settings, Invite Code & Appearance */}
      <div className="space-y-4 lg:col-span-5">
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
                onClick={() => void handleCopyInvite()}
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
    </div>
  );
}
