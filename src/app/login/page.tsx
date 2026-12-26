"use client";

import React, { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthForm } from "@/components/AuthModal";

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const errorCode = searchParams.get("error");

  return (
    <div className="max-w-md mx-auto py-8 sm:py-14">
      {errorCode && (
        <div className="mb-4 p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200 text-center">
          Authentication could not be completed. Please try signing in again.
        </div>
      )}
      <div className="glass-panel rounded-3xl p-6 sm:p-8 shadow-2xl border border-white/15">
        <AuthForm
          onSuccess={() => router.push("/")}
          onGuest={() => router.push("/")}
        />
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-md mx-auto py-14">
          <div className="h-[460px] glass-panel rounded-3xl animate-pulse" />
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
