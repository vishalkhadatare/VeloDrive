import { useState } from "react";
import {
  Calendar,
  Check,
  Edit3,
  LogOut,
  Mail,
  MapPin,
  Phone,
  Shield,
  User,
  UserCheck,
  X,
} from "lucide-react";
import { useStorageStore } from "@/store/useStorageStore";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatBytes, formatDate } from "@/lib/utils";
import type { AccountRole } from "@/types/storage";

const ROLES: AccountRole[] = ["Personal", "Developer", "Administrator", "Power User"];

/**
 * Displays all account details entered during account creation, edit controls, and session metrics.
 */
export function ProfilePage() {
  const {
    user,
    openAuthModal,
    updateUserProfile,
    signOut,
    authLoading,
    authError,
    scanHistory,
    cleanupHistory,
  } = useStorageStore();

  const [editing, setEditing] = useState(false);
  const [fullName, setFullName] = useState(user?.fullName || "");
  const [phone, setPhone] = useState(user?.phone || "");
  const [accountRole, setAccountRole] = useState<AccountRole>(user?.accountRole || "Personal");
  const [location, setLocation] = useState(user?.location || "");
  const [bio, setBio] = useState(user?.bio || "");
  const [savedNotice, setSavedNotice] = useState(false);

  if (!user) {
    return (
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Account Profile</CardTitle>
            <CardDescription>
              Sign in or create an account to view and manage your profile details.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="primary" onClick={() => openAuthModal("signin")}>
              Sign In / Create Account
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const initials = user.fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("") || "VD";

  const totalReclaimedBytes = cleanupHistory.reduce(
    (sum, item) => sum + (item.reclaimedBytes || 0),
    0
  );

  const startEditing = () => {
    setFullName(user.fullName);
    setPhone(user.phone || "");
    setAccountRole(user.accountRole || "Personal");
    setLocation(user.location || "");
    setBio(user.bio || "");
    setSavedNotice(false);
    setEditing(true);
  };

  const handleSave = async () => {
    try {
      await updateUserProfile({
        fullName: fullName.trim(),
        phone: phone.trim(),
        accountRole,
        location: location.trim(),
        bio: bio.trim(),
      });
      setEditing(false);
      setSavedNotice(true);
    } catch {
      // handled by store authError
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-text-primary">
            User Profile
          </h1>
          <p className="mt-1 text-xs text-text-secondary">
            Account details entered during sign up and stored securely in MongoDB Atlas.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!editing ? (
            <Button variant="outline" size="sm" onClick={startEditing}>
              <Edit3 className="h-3.5 w-3.5" />
              Edit Profile
            </Button>
          ) : (
            <>
              <Button variant="outline" size="sm" onClick={() => setEditing(false)}>
                <X className="h-3.5 w-3.5" />
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={authLoading}
                onClick={() => void handleSave()}
              >
                <Check className="h-3.5 w-3.5" />
                {authLoading ? "Saving..." : "Save Changes"}
              </Button>
            </>
          )}

          <Button variant="outline" size="sm" onClick={signOut}>
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </Button>
        </div>
      </div>

      {savedNotice && (
        <div className="rounded-2xl border border-[#34A853]/35 bg-[#34A853]/10 px-4 py-2.5 text-xs text-text-primary">
          Profile changes saved to MongoDB Atlas.
        </div>
      )}

      {authError && (
        <div className="rounded-2xl border border-[#EA4335]/35 bg-[#EA4335]/10 px-4 py-2.5 text-xs text-text-primary">
          {authError}
        </div>
      )}

      {/* Hero Identity Card */}
      <Card>
        <CardContent className="p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="rounded-full p-[2px] aurora-border-pill">
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-bg-card text-lg font-bold text-text-primary">
                  {initials}
                </div>
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-semibold text-text-primary">{user.fullName}</h2>
                  <span className="rounded-full border border-border bg-bg-secondary px-2.5 py-0.5 text-[11px] font-medium text-text-primary">
                    {user.accountRole}
                  </span>
                </div>
                <p className="text-xs font-mono text-text-secondary">@{user.username}</p>
                <p className="mt-1 text-xs text-text-muted">{user.email}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-right sm:text-left">
              <div className="rounded-2xl border border-border bg-bg-secondary/70 px-4 py-2.5">
                <p className="text-[11px] text-text-muted">Recorded Scans</p>
                <p className="text-base font-semibold tabular-nums text-text-primary">
                  {scanHistory.length}
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-bg-secondary/70 px-4 py-2.5">
                <p className="text-[11px] text-text-muted">Space Reclaimed</p>
                <p className="text-base font-semibold tabular-nums text-text-primary">
                  {formatBytes(totalReclaimedBytes)}
                </p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Complete Registration Details Grid */}
      <Card>
        <CardHeader>
          <CardTitle>Registration &amp; Account Details</CardTitle>
          <CardDescription>
            Every field submitted during account creation is persisted and editable below.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-border bg-bg-secondary/60 p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-[11px] font-medium text-text-muted">
              <User className="h-3.5 w-3.5" />
              <span>Full Name</span>
            </div>
            {editing ? (
              <Input value={fullName} onChange={(e) => setFullName(e.target.value)} className="h-8 text-xs" />
            ) : (
              <p className="text-sm font-medium text-text-primary">{user.fullName}</p>
            )}
          </div>

          <div className="rounded-2xl border border-border bg-bg-secondary/60 p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-[11px] font-medium text-text-muted">
              <UserCheck className="h-3.5 w-3.5" />
              <span>Username</span>
            </div>
            <p className="text-sm font-mono font-medium text-text-primary">@{user.username}</p>
          </div>

          <div className="rounded-2xl border border-border bg-bg-secondary/60 p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-[11px] font-medium text-text-muted">
              <Mail className="h-3.5 w-3.5" />
              <span>Email Address</span>
            </div>
            <p className="text-sm font-medium text-text-primary">{user.email}</p>
          </div>

          <div className="rounded-2xl border border-border bg-bg-secondary/60 p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-[11px] font-medium text-text-muted">
              <Phone className="h-3.5 w-3.5" />
              <span>Phone Number</span>
            </div>
            {editing ? (
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Not provided" className="h-8 text-xs" />
            ) : (
              <p className="text-sm font-medium text-text-primary">
                {user.phone || "Not provided"}
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-border bg-bg-secondary/60 p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-[11px] font-medium text-text-muted">
              <Shield className="h-3.5 w-3.5" />
              <span>Account Role</span>
            </div>
            {editing ? (
              <select
                value={accountRole}
                onChange={(e) => setAccountRole(e.target.value as AccountRole)}
                className="flex h-8 w-full rounded-lg border border-border bg-bg-card px-2.5 text-xs text-text-primary"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            ) : (
              <p className="text-sm font-medium text-text-primary">{user.accountRole}</p>
            )}
          </div>

          <div className="rounded-2xl border border-border bg-bg-secondary/60 p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-[11px] font-medium text-text-muted">
              <MapPin className="h-3.5 w-3.5" />
              <span>Location / City</span>
            </div>
            {editing ? (
              <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Not provided" className="h-8 text-xs" />
            ) : (
              <p className="text-sm font-medium text-text-primary">
                {user.location || "Not provided"}
              </p>
            )}
          </div>

          <div className="sm:col-span-2 rounded-2xl border border-border bg-bg-secondary/60 p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-[11px] font-medium text-text-muted">
              <Edit3 className="h-3.5 w-3.5" />
              <span>Bio / Workstation Note</span>
            </div>
            {editing ? (
              <Input value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Add device or profile bio..." className="h-8 text-xs" />
            ) : (
              <p className="text-sm font-medium text-text-primary">
                {user.bio || "No workstation note provided."}
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-border bg-bg-secondary/60 p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-[11px] font-medium text-text-muted">
              <Calendar className="h-3.5 w-3.5" />
              <span>Account Created</span>
            </div>
            <p className="text-sm font-medium text-text-primary">
              {formatDate(new Date(user.createdAt).getTime())}
            </p>
          </div>

          <div className="rounded-2xl border border-border bg-bg-secondary/60 p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-[11px] font-medium text-text-muted">
              <Calendar className="h-3.5 w-3.5" />
              <span>Last Sign-In</span>
            </div>
            <p className="text-sm font-medium text-text-primary">
              {formatDate(new Date(user.lastLoginAt).getTime())}
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
