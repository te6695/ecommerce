import { useEffect, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import TwoFactorSettings from "../../components/TwoFactorSettings";
import api from "../../api/axios";
import {
  User as UserIcon,
  Mail,
  Phone,
  MapPin,
  Lock,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Eye,
  EyeOff,
  ShieldCheck,
  Send, // <--- ADDED
} from "lucide-react";

export default function Profile() {
  const { user, refreshMe } = useAuth();

  const lockedFields: string[] = (user as any)?.locked_fields || [];
  const phoneLocked = lockedFields.includes("phone");
  const locationLocked = lockedFields.includes("location");

  // --- Profile form ---
  const [form, setForm] = useState({
    full_name: user?.full_name || "",
    phone: user?.phone || "",
    location: user?.location || "",
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileErr, setProfileErr] = useState("");
  const [profileSuccess, setProfileSuccess] = useState("");

  // --- Telegram state ---
  const [telegramLink, setTelegramLink] = useState("");
  const [telegramLoading, setTelegramLoading] = useState(false);

  useEffect(() => {
    setForm({
      full_name: user?.full_name || "",
      phone: user?.phone || "",
      location: user?.location || "",
    });
  }, [user]);

  // --- Password form ---
  const [pwForm, setPwForm] = useState({
    old_password: "",
    new_password: "",
    confirm_password: "",
  });
  const [savingPw, setSavingPw] = useState(false);
  const [pwErr, setPwErr] = useState("");
  const [pwSuccess, setPwSuccess] = useState("");

  // Show/hide password toggles
  const [showOld, setShowOld] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileErr("");
    setProfileSuccess("");
    setSavingProfile(true);

    try {
      const payload: any = {};
      if (form.full_name !== (user?.full_name || "")) payload.full_name = form.full_name;
      if (!phoneLocked && form.phone !== (user?.phone || "")) payload.phone = form.phone;
      if (!locationLocked && form.location !== (user?.location || "")) payload.location = form.location;

      if (Object.keys(payload).length === 0) {
        setProfileSuccess("No changes to save.");
        return;
      }

      const { data } = await api.patch("/auth/profile/", payload);

      if (data.errors) {
        setProfileErr(Object.values(data.errors).join(" ") || "Could not save.");
        return;
      }

      await refreshMe();
      setProfileSuccess("Profile updated successfully.");
      setTimeout(() => setProfileSuccess(""), 3000);
    } catch (e: any) {
      const d = e.response?.data;
      setProfileErr(
        d?.errors
          ? Object.values(d.errors).join(" ")
          : d?.error || "Could not save profile."
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const savePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwErr("");
    setPwSuccess("");

    if (pwForm.new_password !== pwForm.confirm_password) {
      setPwErr("New passwords do not match.");
      return;
    }
    if (pwForm.new_password.length < 6) {
      setPwErr("New password must be at least 6 characters.");
      return;
    }

    setSavingPw(true);
    try {
      await api.post("/auth/password/change/", {
        old_password: pwForm.old_password,
        new_password: pwForm.new_password,
      });
      setPwForm({ old_password: "", new_password: "", confirm_password: "" });
      setPwSuccess("Password changed successfully.");
      setTimeout(() => setPwSuccess(""), 3000);
    } catch (e: any) {
      setPwErr(
        e.response?.data?.error ||
          e.response?.data?.detail ||
          "Could not change password."
      );
    } finally {
      setSavingPw(false);
    }
  };

  // --- Telegram linking ---
  const handleConnectTelegram = async () => {
    setTelegramLoading(true);
    try {
      const { data } = await api.post("/auth/telegram/link/");
      setTelegramLink(data.link);
      window.open(data.link, "_blank");
    } catch (e) {
      alert("Could not generate Telegram link.");
    } finally {
      setTelegramLoading(false);
    }
  };

  return (
    <div className="w-full max-w-3xl mx-auto px-3 sm:px-4 md:px-0">
      <h1 className="text-sm md:text-base font-bold mb-3 md:mb-4">
        Profile settings
      </h1>

      {/* ---- Profile details ---- */}
      <section className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg p-3 md:p-5 mb-3 md:mb-4">
        <h2 className="text-[11px] md:text-xs font-semibold text-gray-800 dark:text-gray-200 mb-2 md:mb-3 flex items-center gap-2">
          <UserIcon className="w-3.5 h-3.5" /> Profile details
        </h2>

        {profileErr && (
          <p className="text-red-600 dark:text-red-400 text-[11px] mb-2 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded p-2 flex items-center gap-2">
            <AlertCircle className="w-3 h-3 shrink-0" /> {profileErr}
          </p>
        )}
        {profileSuccess && (
          <p className="text-green-600 dark:text-green-400 text-[11px] mb-2 bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-900 rounded p-2 flex items-center gap-2">
            <CheckCircle2 className="w-3 h-3 shrink-0" /> {profileSuccess}
          </p>
        )}

        <form onSubmit={saveProfile} className="space-y-2.5 md:space-y-3">
          <Field
            icon={<Mail className="w-3.5 h-3.5" />}
            label="Email"
            value={user?.email || ""}
            onChange={() => {}}
            disabled
            hint="Email cannot be changed. Contact support if you need to update it."
          />

          <Field
            icon={<UserIcon className="w-3.5 h-3.5" />}
            label="Full name"
            value={form.full_name}
            onChange={(v) => setForm({ ...form, full_name: v })}
          />

          <Field
            icon={<Phone className="w-3.5 h-3.5" />}
            label="Phone number"
            value={form.phone}
            onChange={(v) => setForm({ ...form, phone: v })}
            disabled={phoneLocked}
            hint={
              phoneLocked
                ? "You have an active order in shipping. Phone cannot be changed until all orders are delivered or canceled."
                : undefined
            }
          />

          <Field
            icon={<MapPin className="w-3.5 h-3.5" />}
            label="Shipping address"
            value={form.location}
            onChange={(v) => setForm({ ...form, location: v })}
            disabled={locationLocked}
            hint={
              locationLocked
                ? "You have an active order in shipping. Address cannot be changed until all orders are delivered or canceled."
                : undefined
            }
          />

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="submit"
              disabled={savingProfile}
              className="bg-blue-600 text-white px-3 py-1.5 rounded text-xs font-medium hover:bg-blue-700 disabled:opacity-50 flex items-center gap-1.5"
            >
              {savingProfile ? (
                <>
                  <Loader2 className="w-3 h-3 animate-spin" /> Saving…
                </>
              ) : (
                "Save changes"
              )}
            </button>
            {(phoneLocked || locationLocked) && (
              <span className="text-[10px] text-amber-600 dark:text-amber-400 flex items-center gap-1">
                <AlertCircle className="w-3 h-3 shrink-0" /> Some fields are locked due to active shipping
              </span>
            )}
          </div>
        </form>
      </section>

      {/* ---- Change password ---- */}
      <section className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg p-3 md:p-5 mb-3 md:mb-4">
        <h2 className="text-[11px] md:text-xs font-semibold text-gray-800 dark:text-gray-200 mb-2 md:mb-3 flex items-center gap-2">
          <Lock className="w-3.5 h-3.5" /> Change password
        </h2>

        {pwErr && (
          <p className="text-red-600 dark:text-red-400 text-[11px] mb-2 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded p-2 flex items-center gap-2">
            <AlertCircle className="w-3 h-3 shrink-0" /> {pwErr}
          </p>
        )}
        {pwSuccess && (
          <p className="text-green-600 dark:text-green-400 text-[11px] mb-2 bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-900 rounded p-2 flex items-center gap-2">
            <CheckCircle2 className="w-3 h-3 shrink-0" /> {pwSuccess}
          </p>
        )}

        <form onSubmit={savePassword} className="space-y-2.5 md:space-y-3">
          <PasswordField
            label="Current password"
            value={pwForm.old_password}
            onChange={(v) => setPwForm({ ...pwForm, old_password: v })}
            show={showOld}
            onToggleShow={() => setShowOld((v) => !v)}
          />
          <PasswordField
            label="New password"
            value={pwForm.new_password}
            onChange={(v) => setPwForm({ ...pwForm, new_password: v })}
            show={showNew}
            onToggleShow={() => setShowNew((v) => !v)}
          />
          <PasswordField
            label="Confirm new password"
            value={pwForm.confirm_password}
            onChange={(v) => setPwForm({ ...pwForm, confirm_password: v })}
            show={showConfirm}
            onToggleShow={() => setShowConfirm((v) => !v)}
          />

          <button
            type="submit"
            disabled={savingPw}
            className="bg-blue-600 text-white px-3 py-1.5 rounded text-xs font-medium hover:bg-blue-700 disabled:opacity-50 flex items-center gap-1.5"
          >
            {savingPw ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin" /> Updating…
              </>
            ) : (
              "Update password"
            )}
          </button>
        </form>
      </section>

      {/* ---- Two-factor authentication ---- */}
      <section className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg p-3 md:p-5 mb-3 md:mb-4">
        <h2 className="text-[11px] md:text-xs font-semibold text-gray-800 dark:text-gray-200 mb-2 md:mb-3 flex items-center gap-2">
          <ShieldCheck className="w-3.5 h-3.5" /> Two-factor authentication
        </h2>
        <div className="text-xs">
          <TwoFactorSettings />
        </div>
      </section>

      {/* ---- Telegram Integration ---- */}
      <section className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg p-3 md:p-5 mb-3 md:mb-4">
        <h2 className="text-[11px] md:text-xs font-semibold text-gray-800 dark:text-gray-200 mb-2 md:mb-3 flex items-center gap-2">
          <Send className="w-3.5 h-3.5" /> Telegram Notifications
        </h2>
        <p className="text-[11px] text-gray-500 mb-3">
          Connect your Telegram account to get real-time updates on your orders and chat with support.
        </p>
        
        {!telegramLink ? (
          <button
            onClick={handleConnectTelegram}
            disabled={telegramLoading}
            className="bg-[#229ED9] text-white px-3 py-1.5 rounded text-xs font-medium hover:bg-[#1a7ba8] disabled:opacity-50 flex items-center gap-1.5"
          >
            {telegramLoading ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin" /> Generating...
              </>
            ) : (
              "Connect Telegram"
            )}
          </button>
        ) : (
          <div className="bg-blue-50 dark:bg-blue-950/30 text-blue-800 dark:text-blue-300 p-3 rounded text-[11px]">
            <p>Click the button below to link your account in Telegram:</p>
            <a
              href={telegramLink}
              target="_blank"
              rel="noreferrer"
              className="inline-block mt-2 bg-blue-600 text-white px-3 py-1.5 rounded"
            >
              Open Telegram Bot
            </a>
          </div>
        )}
      </section>

      {/* ---- Account info ---- */}
      <section className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg p-3 md:p-5">
        <h2 className="text-[11px] md:text-xs font-semibold text-gray-800 dark:text-gray-200 mb-2 md:mb-3">
          Account
        </h2>
        <div className="text-[11px] space-y-1.5 text-gray-700 dark:text-gray-300">
          <p><b>Role:</b> {user?.role || "—"}</p>
          <p><b>Profile complete:</b> {user?.is_profile_complete ? "Yes" : "No"}</p>
        </div>
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Plain text field                                                    */
/* ------------------------------------------------------------------ */
function Field({
  icon,
  label,
  value,
  onChange,
  type = "text",
  disabled = false,
  hint,
}: {
  icon?: React.ReactNode;
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  disabled?: boolean;
  hint?: string;
}) {
  return (
    <label className="block">
      <span className="text-[11px] font-medium text-gray-700 dark:text-gray-300 flex items-center gap-1.5">
        {icon} {label}
      </span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className={`mt-1 w-full border rounded px-2.5 py-1.5 text-xs outline-none transition-colors ${
          disabled
            ? "bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 border-gray-200 dark:border-gray-800 cursor-not-allowed"
            : "bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 border-gray-300 dark:border-gray-700 focus:ring-1 focus:ring-blue-500"
        }`}
      />
      {hint && (
        <p
          className={`text-[10px] mt-1 ${
            disabled
              ? "text-amber-600 dark:text-amber-400"
              : "text-gray-500 dark:text-gray-400"
          }`}
        >
          {hint}
        </p>
      )}
    </label>
  );
}

/* ------------------------------------------------------------------ */
/* Password field with show/hide toggle                                */
/* ------------------------------------------------------------------ */
function PasswordField({
  label,
  value,
  onChange,
  show,
  onToggleShow,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  show: boolean;
  onToggleShow: () => void;
}) {
  return (
    <label className="block">
      <span className="text-[11px] font-medium text-gray-700 dark:text-gray-300 flex items-center gap-1.5">
        <Lock className="w-3.5 h-3.5" /> {label}
      </span>
      <div className="relative mt-1">
        <input
          type={show ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full border rounded px-2.5 py-1.5 pr-9 text-xs outline-none bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 border-gray-300 dark:border-gray-700 focus:ring-1 focus:ring-blue-500"
        />
        <button
          type="button"
          onClick={onToggleShow}
          className="absolute inset-y-0 right-0 px-2.5 flex items-center text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
          title={show ? "Hide password" : "Show password"}
          aria-label={show ? "Hide password" : "Show password"}
        >
          {show ? (
            <EyeOff className="w-3.5 h-3.5" />
          ) : (
            <Eye className="w-3.5 h-3.5" />
          )}
        </button>
      </div>
    </label>
  );
}