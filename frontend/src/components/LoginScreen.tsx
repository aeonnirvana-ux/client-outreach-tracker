import React, { useState } from "react";
import { CheckCircle2, Eye, EyeOff, Lock, ShieldCheck } from "lucide-react";
import { loginPassword, setupPassword } from "../api";

interface LoginScreenProps {
  needsSetup: boolean;
  email: string;
  dbEngine: string;
  storageEngine: string;
  onAuthenticated: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  needsSetup,
  email,
  dbEngine,
  storageEngine,
  onAuthenticated,
}) => {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (needsSetup) {
      if (password.trim().length < 6) {
        setError("Please choose a password with at least 6 characters.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Passwords do not match. Please re-enter.");
        return;
      }
    } else if (!password) {
      setError("Please enter your password.");
      return;
    }

    setSubmitting(true);
    try {
      if (needsSetup) {
        await setupPassword(password);
      } else {
        await loginPassword(password);
      }
      onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F5F5F7] px-4 py-10">
      <div className="w-full max-w-md rounded-3xl bg-white p-8 shadow-sm ring-1 ring-slate-200/80">
        <div className="mb-6 flex flex-col items-start gap-3">
          <div className="relative inline-flex items-start">
            <img
              src="/aeon-logo.png"
              alt="AEON"
              className="h-9 w-auto object-contain"
            />
            <span className="-ml-0.5 mt-0.5 text-[10px] font-bold tracking-tight text-blue-900">
              ™
            </span>
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-slate-900">
              {needsSetup ? "Set Your Private Password" : "AEON NIRVANA™ · Outreach Tracker"}
            </h1>
            <p className="text-xs text-slate-500">{email}</p>
          </div>
        </div>

        <p className="mb-6 text-xs leading-relaxed text-slate-600">
          {needsSetup
            ? "Create a private password to protect your clients, emails, and Vault. You only need to sign in once — this browser stays unlocked even after restarting your computer."
            : "Enter your private password to unlock your workspace. Once signed in, this device stays logged in across restarts."}
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">
              {needsSetup ? "Create Password" : "Password"}
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoFocus
                autoComplete={needsSetup ? "new-password" : "current-password"}
                placeholder={needsSetup ? "At least 6 characters" : "Enter password"}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-10 text-sm text-slate-900 outline-none transition focus:border-slate-900 focus:bg-white"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {needsSetup && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700">
                Confirm Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type={showPassword ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  placeholder="Re-enter password"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-4 text-sm text-slate-900 outline-none transition focus:border-slate-900 focus:bg-white"
                />
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 ring-1 ring-rose-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-60"
          >
            <ShieldCheck className="h-4 w-4" />
            <span>
              {submitting
                ? "Unlocking..."
                : needsSetup
                  ? "Set Password & Unlock App"
                  : "Unlock Tracker"}
            </span>
          </button>
        </form>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1 text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Stays signed in (365-day session)
          </span>
          <span>
            {dbEngine} · {storageEngine}
          </span>
        </div>
      </div>
    </div>
  );
};
