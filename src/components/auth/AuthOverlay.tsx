import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  Cpu,
  Database,
  Eye,
  EyeOff,
  HardDrive,
  Lock,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Sparkles,
  User,
  UserCheck,
  X,
} from "lucide-react";
import { useStorageStore } from "@/store/useStorageStore";
import { VeloDriveLogo } from "@/components/brand/VeloDriveLogo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AccountRole } from "@/types/storage";

const ROLES: AccountRole[] = ["Personal", "Developer", "Administrator", "Power User"];

/**
 * Full-featured Sign In / Sign Up glassmorphic login portal harmonized with VeloDrive's Light/Dark surfaces.
 */
export function AuthOverlay() {
  const {
    authModalOpen,
    authMode,
    authLoading,
    authError,
    openAuthModal,
    closeAuthModal,
    clearAuthError,
    signIn,
    signUp,
  } = useStorageStore();

  const [showPassword, setShowPassword] = useState(false);

  // Sign In fields
  const [identifier, setIdentifier] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  // Sign Up fields
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [accountRole, setAccountRole] = useState<AccountRole>("Personal");
  const [location, setLocation] = useState("");
  const [bio, setBio] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    setLocalError(null);
    clearAuthError();
  }, [authMode, authModalOpen]);

  if (!authModalOpen) return null;

  const displayedError = localError || authError;

  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!identifier.trim() || !loginPassword) {
      setLocalError("Please enter your email or username and password.");
      return;
    }
    try {
      await signIn({ identifier: identifier.trim(), password: loginPassword });
    } catch {
      // error tracked in store authError
    }
  };

  const handleSignUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (fullName.trim().length < 2) {
      setLocalError("Full name must be at least 2 characters.");
      return;
    }
    if (username.trim().length < 3) {
      setLocalError("Username must be at least 3 characters.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setLocalError("Please enter a valid email address.");
      return;
    }
    if (signupPassword.length < 6) {
      setLocalError("Password must be at least 6 characters.");
      return;
    }
    if (signupPassword !== confirmPassword) {
      setLocalError("Passwords do not match.");
      return;
    }
    try {
      await signUp({
        fullName: fullName.trim(),
        username: username.trim(),
        email: email.trim(),
        phone: phone.trim(),
        accountRole,
        location: location.trim(),
        bio: bio.trim(),
        password: signupPassword,
      });
    } catch {
      // error tracked in store authError
    }
  };

  const inputSurfaceClass =
    "rounded-xl border-border bg-bg-secondary/70 text-text-primary placeholder:text-text-muted/80 focus:bg-bg-card transition-colors";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-bg-main/85 backdrop-blur-md p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="VeloDrive Authentication"
    >
      {/* Subtle radial atmosphere matching VeloDrive's light alabaster & obsidian dark surfaces */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div
          className="absolute left-1/4 top-1/4 h-96 w-96 rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(66,133,244,0.11) 0%, transparent 70%)",
          }}
        />
        <div
          className="absolute right-1/4 bottom-1/4 h-96 w-96 rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(52,168,83,0.09) 0%, transparent 70%)",
          }}
        />
      </div>

      {/* Outer hairline iridescent frame + inner glass card */}
      <div className="relative w-full max-w-4xl rounded-3xl p-[1px] aurora-shell-scanning vd-page-enter my-auto">
        <div className="overflow-hidden rounded-[23px] bg-bg-card vd-card-glass grid grid-cols-1 md:grid-cols-[276px_1fr]">
          {/* Left Identity & Feature Showcase Column */}
          <aside className="relative hidden md:flex flex-col justify-between border-r border-border bg-bg-secondary/65 p-7">
            <div className="space-y-6">
              <div className="flex items-center gap-3">
                <VeloDriveLogo size="md" />
                <div>
                  <div className="text-[15px] font-semibold tracking-tight text-text-primary">
                    VeloDrive
                  </div>
                  <div className="text-[11px] text-text-muted">
                    Intelligent Disk Engine
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-bg-card/85 px-2.5 py-1 text-[10px] font-medium text-text-secondary">
                  <Sparkles className="h-3 w-3 text-[#4285F4]" />
                  <span>Personal Storage Cloud</span>
                </div>
                <h3 className="text-base font-semibold leading-snug tracking-tight text-text-primary">
                  Precision disk diagnostics, protected by your profile.
                </h3>
                <p className="text-xs leading-relaxed text-text-secondary">
                  Sign in once to inspect multi-drive usage, find safe duplicates, and track recovery history.
                </p>
              </div>

              <div className="space-y-3 pt-1">
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-bg-card text-text-primary">
                    <HardDrive className="h-3.5 w-3.5 stroke-[1.75]" />
                  </div>
                  <div>
                    <div className="text-xs font-medium text-text-primary">
                      Dual-Drive Scanner
                    </div>
                    <div className="text-[11px] text-text-muted">
                      C:\ and D:\ real-time indexing
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-bg-card text-text-primary">
                    <Cpu className="h-3.5 w-3.5 stroke-[1.75]" />
                  </div>
                  <div>
                    <div className="text-xs font-medium text-text-primary">
                      Driver-Safe Shield
                    </div>
                    <div className="text-[11px] text-text-muted">
                      Windows &amp; OS folders protected
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-bg-card text-text-primary">
                    <Database className="h-3.5 w-3.5 stroke-[1.75]" />
                  </div>
                  <div>
                    <div className="text-xs font-medium text-text-primary">
                      MongoDB Atlas Sync
                    </div>
                    <div className="text-[11px] text-text-muted">
                      Profile &amp; cleanup audit saved
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-bg-card/75 px-3.5 py-2.5 text-[11px] text-text-secondary">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full aurora-4color" />
                <span className="font-medium text-text-primary">Local-First Privacy</span>
              </div>
              <p className="mt-1 text-[10px] leading-relaxed text-text-muted">
                Personal file contents remain strictly on your device.
              </p>
            </div>
          </aside>

          {/* Right Form Area */}
          <div className="relative flex flex-col justify-between bg-bg-card px-6 py-6 sm:px-8 sm:py-7 text-text-primary">
            <div>
              {/* Top Header + Close */}
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="md:hidden">
                    <VeloDriveLogo size="sm" />
                  </div>
                  <div>
                    <h2 className="text-xl font-semibold tracking-tight text-text-primary">
                      {authMode === "signin"
                        ? "Sign in to VeloDrive"
                        : "Create your account"}
                    </h2>
                    <p className="mt-0.5 text-xs text-text-secondary">
                      {authMode === "signin"
                        ? "Access drive scanning, duplicate cleanup, and your profile."
                        : "All details entered below are saved to your Profile section."}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={closeAuthModal}
                  aria-label="Close login modal"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-transparent text-text-muted hover:border-border hover:bg-bg-hover hover:text-text-primary transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Clean Segmented Mode Switcher */}
              <div className="mt-5 grid grid-cols-2 rounded-full border border-border bg-bg-secondary/90 p-1">
                <button
                  type="button"
                  onClick={() => openAuthModal("signin")}
                  className={`rounded-full py-2 text-xs font-semibold transition-all ${
                    authMode === "signin"
                      ? "bg-bg-card text-text-primary shadow-sm ring-1 ring-border"
                      : "text-text-secondary hover:text-text-primary"
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => openAuthModal("signup")}
                  className={`rounded-full py-2 text-xs font-semibold transition-all ${
                    authMode === "signup"
                      ? "bg-bg-card text-text-primary shadow-sm ring-1 ring-border"
                      : "text-text-secondary hover:text-text-primary"
                  }`}
                >
                  Sign Up (Create Account)
                </button>
              </div>

              {displayedError && (
                <div className="mt-4 flex items-center gap-2 rounded-2xl border border-[#EA4335]/35 bg-[#EA4335]/10 px-3.5 py-2.5 text-xs text-text-primary">
                  <AlertCircle className="h-4 w-4 shrink-0 text-[#EA4335]" />
                  <span>{displayedError}</span>
                </div>
              )}

              {authMode === "signin" ? (
                <form
                  onSubmit={(e) => void handleSignInSubmit(e)}
                  className="mt-6 space-y-4"
                >
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-text-secondary">
                      Email or Username
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
                      <Input
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="you@example.com or username"
                        className={`pl-10 h-10 ${inputSurfaceClass}`}
                        autoFocus
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-text-secondary">
                      Password
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
                      <Input
                        type={showPassword ? "text" : "password"}
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="Enter your password"
                        className={`pl-10 pr-10 h-10 ${inputSurfaceClass}`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary"
                        aria-label="Toggle password visibility"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="pt-1">
                    <Button
                      type="submit"
                      variant="primary"
                      disabled={authLoading}
                      className="w-full h-10 rounded-full text-xs font-semibold shadow-sm"
                    >
                      <ShieldCheck className="h-4 w-4" />
                      {authLoading ? "Signing in..." : "Sign In"}
                    </Button>
                  </div>

                  <p className="pt-1 text-center text-xs text-text-secondary">
                    New to VeloDrive?{" "}
                    <button
                      type="button"
                      onClick={() => openAuthModal("signup")}
                      className="font-semibold text-text-primary underline underline-offset-4 hover:opacity-80"
                    >
                      Create an account
                    </button>
                  </p>
                </form>
              ) : (
                <form
                  onSubmit={(e) => void handleSignUpSubmit(e)}
                  className="mt-5 space-y-3.5"
                >
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-text-secondary">
                        Full Name *
                      </label>
                      <div className="relative">
                        <User className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted" />
                        <Input
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="Vishal Khadatare"
                          className={`pl-9 h-9 text-xs ${inputSurfaceClass}`}
                          autoFocus
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-text-secondary">
                        Username *
                      </label>
                      <div className="relative">
                        <UserCheck className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted" />
                        <Input
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          placeholder="vishal_dev"
                          className={`pl-9 h-9 text-xs ${inputSurfaceClass}`}
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-text-secondary">
                        Email Address *
                      </label>
                      <div className="relative">
                        <Mail className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted" />
                        <Input
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="vishal@example.com"
                          className={`pl-9 h-9 text-xs ${inputSurfaceClass}`}
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-text-secondary">
                        Phone Number
                      </label>
                      <div className="relative">
                        <Phone className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted" />
                        <Input
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+91 98765 43210"
                          className={`pl-9 h-9 text-xs ${inputSurfaceClass}`}
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-text-secondary">
                        Account Role
                      </label>
                      <select
                        value={accountRole}
                        onChange={(e) =>
                          setAccountRole(e.target.value as AccountRole)
                        }
                        className="flex h-9 w-full rounded-xl border border-border bg-bg-secondary/70 px-3 text-xs text-text-primary focus:bg-bg-card focus:outline-none focus:ring-2 focus:ring-border transition-colors"
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-text-secondary">
                        Location / City
                      </label>
                      <div className="relative">
                        <MapPin className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-muted" />
                        <Input
                          value={location}
                          onChange={(e) => setLocation(e.target.value)}
                          placeholder="Pune, India"
                          className={`pl-9 h-9 text-xs ${inputSurfaceClass}`}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-text-secondary">
                      Bio / Workstation Note
                    </label>
                    <Input
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder="Windows 11 laptop (C: & D: NVMe SSDs)"
                      className={`h-9 text-xs ${inputSurfaceClass}`}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-text-secondary">
                        Password * (min 6 chars)
                      </label>
                      <Input
                        type={showPassword ? "text" : "password"}
                        value={signupPassword}
                        onChange={(e) => setSignupPassword(e.target.value)}
                        placeholder="Create password"
                        className={`h-9 text-xs ${inputSurfaceClass}`}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-text-secondary">
                        Confirm Password *
                      </label>
                      <div className="relative">
                        <Input
                          type={showPassword ? "text" : "password"}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Repeat password"
                          className={`h-9 pr-9 text-xs ${inputSurfaceClass}`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary"
                          aria-label="Toggle password visibility"
                        >
                          {showPassword ? (
                            <EyeOff className="h-3.5 w-3.5" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="pt-1">
                    <Button
                      type="submit"
                      variant="primary"
                      disabled={authLoading}
                      className="w-full h-10 rounded-full text-xs font-semibold shadow-sm"
                    >
                      <ShieldCheck className="h-4 w-4" />
                      {authLoading
                        ? "Creating Account..."
                        : "Create Account & Sign In"}
                    </Button>
                  </div>

                  <p className="text-center text-xs text-text-secondary">
                    Already have an account?{" "}
                    <button
                      type="button"
                      onClick={() => openAuthModal("signin")}
                      className="font-semibold text-text-primary underline underline-offset-4 hover:opacity-80"
                    >
                      Sign In
                    </button>
                  </p>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
