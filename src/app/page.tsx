"use client";

import React from "react";
import {
  AuthScreen,
  ManagerPortalGuardScreen,
  MessOnboardingScreen,
} from "@/components/auth/auth-and-onboarding";
import { MessDashboard } from "@/components/dashboard/mess-dashboard";
import { useAuth } from "@/hooks/use-auth";
import { useMessWorkspace } from "@/hooks/use-mess-workspace";

export default function HomePage() {
  const { mode, authPortal, activeMessId, profileLoaded } = useAuth();
  const { isDemoMode, mess, loading, realRole } = useMessWorkspace();

  if (
    mode === "loading" ||
    (!isDemoMode &&
      mode === "live" &&
      (!profileLoaded || (Boolean(activeMessId) && loading && !mess)))
  ) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
      </div>
    );
  }

  if (mode === "auth") {
    return <AuthScreen />;
  }

  if (!isDemoMode && (!activeMessId || (!loading && !mess))) {
    return <MessOnboardingScreen />;
  }

  if (!isDemoMode && authPortal === "manager" && realRole === "member") {
    return <ManagerPortalGuardScreen />;
  }

  return <MessDashboard />;
}
