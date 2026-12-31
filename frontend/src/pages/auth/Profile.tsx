import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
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
  Send,
  Unlink,
} from "lucide-react";

export default function Profile() {
  const { t } = useTranslation();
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
  const [telegramUnlinking, setTelegramUnlinking] = useState(false);
  const [tgError, setTgError] = useState("");
  const [showLinkBox, setShowLinkBox] = useState(false);

  const isTelegramConnected = !!(user as any)?.telegram_chat_id;

  useEffect(() => {
    setForm({
      full_name: user?.full_name || "",
      phone: user?.phone || "",
      location: user?.location || "",
    });

    if (isTelegramConnected) {
      localStorage.removeItem("tg_link");
      setTelegramLink("");
      setShowLinkBox(false);
    }
  }, [user, isTelegramConnected]);

  // --- Password form ---
  const [pwForm, setPwForm] = useState({
    old_password: "",
    new_password: "",
    confirm_password: "",
  });
  const [savingPw, setSavingPw] = useState(false);
  const [pwErr, setPwErr] = useState("");
  const [pwSuccess, setPwSuccess] = useState("");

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
        setProfileSuccess(t("profile.no_changes"));
        return;
      }

      const { data } = await api.patch("/auth/profile/", payload);

      if (data.errors) {
        setProfileErr(Object.values(data.errors).join(" ") || t("profile.could_not_save_field"));
        return;
      }

      await refreshMe();
      setProfileSuccess(t("profile.updated_success"));
      setTimeout(() => setProfileSuccess(""), 3000);
    } catch (e: any) {
      const d = e.response?.data;
      setProfileErr(
        d?.errors
          ? Object.values(d.errors).join(" ")
          : d?.error || t("profile.could_not_save")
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
      setPwErr(t("profile.new_passwords_dont_match"));
      return;
    }
    if (pwForm.new_password.length < 6) {
      setPwErr(t("profile.password_too_short"));
      return;
    }

    setSavingPw(true);
    try {
      await api.post("/auth/password/change/", {
        old_password: pwForm.old_password,
        new_password: pwForm.new_password,
      });
      setPwForm({ old_password: "", new_password: "", confirm_password: "" });
      setPwSuccess(t("profile.password_changed"));
      setTimeout(() => setPwSuccess(""), 3000);
    } catch (e: any) {
      setPwErr(
        e.response?.data?.error ||
          e.response?.data?.detail ||
          t("profile.could_not_change_password")
      );
    } finally {
      setSavingPw(false);
    }
  };

  // --- Telegram linking ---
  const handleConnectTelegram = async () => {
    setTgError("");
    setTelegramLoading(true);
    try {
      const { data } = await api.post("/auth/telegram/link/");

      if (!data.link || data.link.endsWith("?start=")) {
        throw new Error("Invalid link received from server. Please try again.");
      }

      setTelegramLink(data.link);
      setShowLinkBox(true);
      localStorage.setItem("tg_link", data.link);
      window.open(data.link, "_blank");
    } catch (e: any) {
      setTgError(e?.response?.data?.error || e.message || t("profile.telegram_link_failed"));
    } finally {
      setTelegramLoading(false);
    }
  };

  // --- Telegram unlinking ---
  const handleUnlinkTelegram = async () => {
    if (!window.confirm("Are you sure you want to disconnect Telegram? You will no longer receive order updates there.")) return;

    setTgError("");
    setTelegramUnlinking(true);
    try {
      await api.post("/auth/telegram/unlink/");
      await refreshMe();
      localStorage.removeItem("tg_link");
      setTelegramLink("");
      setShowLinkBox(false);
    } catch (e: any) {
      setTgError(e?.response?.data?.error || "Failed to unlink Telegram. Please try again.");
    } finally {
      setTelegramUnlinking(false);
    }
  };

  // Check live connection status
  const isConnected = !!user?.telegram_chat_id;

  return (
    <div className="w-full max-w-3xl mx-auto px-3 sm:px-4 md:px-0">
      <h4 className="text-sm md:text-base font-bold mb-3 md:mb-4">
        {t("profile.title")}
      </h4>

      {/* ---- Profile details ---- */}
      <section className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg p-3 md:p-5 mb-3 md:mb-4">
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
            label={t("profile.email")}
            value={user?.email || ""}
            onChange={() => {}}
            disabled
            hint={t("auth.email_cannot_change")}
          />

          <Field
            icon={<UserIcon className="w-3.5 h-3.5" />}
            label={t("profile.full_name")}
            value={form.full_name}
            onChange={(v) => setForm({ ...form, full_name: v })}
          />

          <Field
            icon={<Phone className="w-3.5 h-3.5" />}
            label={t("profile.phone")}
            value={form.phone}
            onChange={(v) => setForm({ ...form, phone: v })}
            disabled={phoneLocked}
            hint={phoneLocked ? t("profile.phone_locked") : undefined}
          />

          <Field
            icon={<MapPin className="w-3.5 h-3.5" />}
            label={t("profile.shipping_address")}
            value={form.location}
            onChange={(v) => setForm({ ...form, location: v })}
            disabled={locationLocked}
            hint={locationLocked ? t("profile.address_locked") : undefined}
          />

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="submit"
              disabled={savingProfile}
              className="bg-blue-600 text-white px-3 py-1.5 rounded text-xs font-medium hover:bg-blue-700 disabled:opacity-50 flex items-center gap-1.5"
            >
              {savingProfile ? (
                <>
                  <Loader2 className="w-3 h-3 animate-spin" /> {t("profile.saving")}
                </>
              ) : (
                t("profile.save_changes")
              )}
            </button>
            {(phoneLocked || locationLocked) && (
              <span className="text-[10px] text-amber-600 dark:text-amber-400 flex items-center gap-1">
                <AlertCircle className="w-3 h-3 shrink-0" /> {t("profile.fields_locked_notice")}
              </span>
            )}
          </div>
        </form>
      </section>

      {/* ---- Change password ---- */}
      <section className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg p-3 md:p-5 mb-3 md:mb-4">
        <h4 className="text-[11px] md:text-xs font-semibold text-gray-800 dark:text-gray-200 mb-2 md:mb-3 flex items-center gap-2">
          {t("profile.change_password")}
        </h4>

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
            label={t("auth.current_password")}
            value={pwForm.old_password}
            onChange={(v) => setPwForm({ ...pwForm, old_password: v })}
            show={showOld}
            onToggleShow={() => setShowOld((v) => !v)}
          />
          <PasswordField
            label={t("auth.new_password")}
            value={pwForm.new_password}
            onChange={(v) => setPwForm({ ...pwForm, new_password: v })}
            show={showNew}
            onToggleShow={() => setShowNew((v) => !v)}
          />
          <PasswordField
            label={t("auth.confirm_new_password")}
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
                <Loader2 className="w-3 h-3 animate-spin" /> {t("profile.updating")}
              </>
            ) : (
              t("profile.update_password")
            )}
          </button>
        </form>
      </section>

      {/* ---- Two-factor authentication ---- */}
      <section className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg p-3 md:p-5 mb-3 md:mb-4">
        <h4 className="text-[11px] md:text-xs font-semibold text-gray-800 dark:text-gray-200 mb-2 md:mb-3 flex items-center gap-2">
          <ShieldCheck className="w-3.5 h-3.5" /> {t("profile.two_factor")}
        </h4>
        <div className="text-xs">
          <TwoFactorSettings />
        </div>
      </section>

      {/* ---- Telegram Integration ---- */}
      <section className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg p-3 md:p-5 mb-3 md:mb-4">
        <h4 className="text-[11px] md:text-xs font-semibold text-gray-800 dark:text-gray-200 mb-2 md:mb-3 flex items-center gap-2">
          <Send className="w-3.5 h-3.5" /> Telegram Notifications
        </h4>
        <p className="text-[11px] text-gray-500 mb-3">
          Link your account to get instant order updates, OTPs, and support directly in Telegram.
        </p>

        {tgError && (
          <p className="text-red-600 dark:text-red-400 text-[11px] mb-2 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded p-2 flex items-center gap-2">
            <AlertCircle className="w-3 h-3 shrink-0" /> {tgError}
          </p>
        )}

        {isConnected ? (
          <div className="bg-green-50 dark:bg-green-950/30 text-green-800 dark:text-green-300 p-3 rounded text-[11px]">
            <p className="flex items-center gap-2 font-medium mb-2">
              <CheckCircle2 className="w-4 h-4" /> Successfully Connected!
            </p>
            <p className="mb-3 opacity-90">You will receive order updates and can use /status in the bot.</p>
            <button
              onClick={handleUnlinkTelegram}
              disabled={telegramUnlinking}
              className="border border-green-300 dark:border-green-800 text-green-700 dark:text-green-400 px-3 py-1.5 rounded hover:bg-green-100 dark:hover:bg-green-900/50 disabled:opacity-50 flex items-center gap-1.5"
            >
              {telegramUnlinking ? (
                <><Loader2 className="w-3 h-3 animate-spin" /> Disconnecting...</>
              ) : (
                <><Unlink className="w-3 h-3" /> Disconnect Telegram</>
              )}
            </button>
          </div>
        ) : !telegramLink ? (
          <button
            onClick={handleConnectTelegram}
            disabled={telegramLoading}
            className="bg-[#229ED9] text-white px-3 py-1.5 rounded text-xs font-medium hover:bg-[#1a7ba8] disabled:opacity-50 flex items-center gap-1.5"
          >
            {telegramLoading ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin" /> {t("profile.generating")}
              </>
            ) : (
              t("profile.connect_telegram")
            )}
          </button>
        ) : (
          <div className="bg-blue-50 dark:bg-blue-950/30 text-blue-800 dark:text-blue-300 p-3 rounded text-[11px]">
            <p>Click the link below to open the Telegram bot and finish linking your account.</p>
            <div className="flex items-center gap-2 mt-2">
              <a
                href={telegramLink}
                target="_blank"
                rel="noreferrer"
                className="inline-block bg-blue-600 text-white px-3 py-1.5 rounded flex items-center gap-1.5 w-fit"
              >
                <Send className="w-3 h-3" /> {t("profile.open_telegram_bot")}
              </a>
              <button
                onClick={() => { setTelegramLink(""); localStorage.removeItem("tg_link"); setShowLinkBox(false); }}
                className="text-xs text-gray-500 underline"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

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
  const { t } = useTranslation();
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
          title={show ? t("auth.hide_password") : t("auth.show_password")}
          aria-label={show ? t("auth.hide_password") : t("auth.show_password")}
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