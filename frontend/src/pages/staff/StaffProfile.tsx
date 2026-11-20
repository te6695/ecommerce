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
} from "lucide-react";

type EmailStep = "enter-email" | "enter-code" | "done";

interface EmailModalState {
  open: boolean;
  step: EmailStep;
  newEmail: string;
  code: string;
  maskedSentTo: string;
  maskedTarget: string;
  error: string;
  loading: boolean;
}

const initialEmailModal: EmailModalState = {
  open: false,
  step: "enter-email",
  newEmail: "",
  code: "",
  maskedSentTo: "",
  maskedTarget: "",
  error: "",
  loading: false,
};

export default function StaffProfile() {
  const { t } = useTranslation();
  const { user, refreshMe } = useAuth();

  const isAdmin = user?.role === "admin";

  // ---------- Profile form ----------
  const [form, setForm] = useState({
    full_name: user?.full_name || "",
    phone: user?.phone || "",
    location: user?.location || "",
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileErr, setProfileErr] = useState("");
  const [profileSuccess, setProfileSuccess] = useState("");

  useEffect(() => {
    setForm({
      full_name: user?.full_name || "",
      phone: user?.phone || "",
      location: user?.location || "",
    });
  }, [user]);

  // ---------- Password form ----------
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

  // ---------- Email change modal ----------
  const [emailModal, setEmailModal] =
    useState<EmailModalState>(initialEmailModal);

  const openEmailModal = () => {
    setEmailModal({ ...initialEmailModal, open: true });
  };
  const closeEmailModal = () => {
    setEmailModal(initialEmailModal);
  };

  // ---------- Save profile (name/phone/location only) ----------
  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileErr("");
    setProfileSuccess("");
    setSavingProfile(true);

    try {
      const payload: Record<string, string> = {};

      if (form.full_name !== (user?.full_name || ""))
        payload.full_name = form.full_name;
      if (form.phone !== (user?.phone || "")) payload.phone = form.phone;
      if (form.location !== (user?.location || ""))
        payload.location = form.location;

      if (Object.keys(payload).length === 0) {
        setProfileSuccess(t("profile.no_changes"));
        return;
      }

      const { data } = await api.patch("/auth/staff/profile/", payload);

      if (data.errors) {
        setProfileErr(
          Object.values(data.errors).join(" ") ||
            t("profile.could_not_save_field")
        );
        return;
      }

      await refreshMe();
      setProfileSuccess(t("profile.updated_success"));
      setTimeout(() => setProfileSuccess(""), 4000);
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

  // ---------- Change password ----------
  const savePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwErr("");
    setPwSuccess("");

    if (pwForm.new_password !== pwForm.confirm_password) {
      setPwErr(t("profile.new_passwords_dont_match"));
      return;
    }
    if (pwForm.new_password.length < 8) {
      setPwErr(t("profile.password_too_short"));
      return;
    }

    setSavingPw(true);
    try {
      await api.post("/auth/staff/change-password/", {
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

  // ---------- Email change: step 1 ----------
  const requestEmailChange = async () => {
    setEmailModal((m) => ({ ...m, loading: true, error: "" }));
    try {
      const { data } = await api.post("/auth/staff/email/request/", {
        new_email: emailModal.newEmail.trim(),
      });
      setEmailModal((m) => ({
        ...m,
        loading: false,
        step: "enter-code",
        maskedSentTo: user?.email || "",
        maskedTarget: data.pending_email || m.newEmail,
      }));
    } catch (e: any) {
      setEmailModal((m) => ({
        ...m,
        loading: false,
        error:
          e.response?.data?.errors?.new_email ||
          e.response?.data?.error ||
          t(
            "profile.email_request_failed",
            "Could not send confirmation code."
          ),
      }));
    }
  };

  // ---------- Email change: step 2 ----------
  const confirmEmailChange = async () => {
    setEmailModal((m) => ({ ...m, loading: true, error: "" }));
    try {
      await api.post("/auth/staff/email/confirm/", {
        code: emailModal.code.trim(),
      });
      await refreshMe();
      setEmailModal((m) => ({ ...m, loading: false, step: "done" }));
      setProfileSuccess(
        t(
          "profile.email_updated_login_hint",
          "Email updated. Use the new address next time you log in."
        )
      );
      setTimeout(() => setProfileSuccess(""), 5000);
      setTimeout(() => closeEmailModal(), 1500);
    } catch (e: any) {
      setEmailModal((m) => ({
        ...m,
        loading: false,
        error:
          e.response?.data?.errors?.code ||
          e.response?.data?.error ||
          t("profile.invalid_code", "Invalid code."),
      }));
    }
  };

  return (
    <div className="w-full max-w-3xl mx-auto px-3 sm:px-4 md:px-0">
      <h3 className="text-sm md:text-base font-bold mb-3 md:mb-4">
        {t("profile.title")}
      </h3>

      {/* ================= PROFILE DETAILS ================= */}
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
          {/* Email — read-only display + Change button for admins */}
          <div className="block">
            <span className="text-[11px] font-medium text-gray-700 dark:text-gray-300 flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5" /> {t("profile.email")}
            </span>
            <div className="mt-1 flex items-center gap-2">
              <input
                type="email"
                value={user?.email || ""}
                disabled
                className="w-full border rounded px-2.5 py-1.5 text-xs bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 border-gray-200 dark:border-gray-800 cursor-not-allowed"
              />
              {isAdmin && (
                <button
                  type="button"
                  onClick={openEmailModal}
                  className="whitespace-nowrap text-[11px] px-2.5 py-1.5 rounded border border-gray-300 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800"
                >
                  {t("profile.change_email", "Change")}
                </button>
              )}
            </div>
            <p className="text-[10px] mt-1 text-gray-500 dark:text-gray-400">
              {isAdmin
                ? t(
                    "profile.email_admin_change_hint",
                    "A confirmation code will be sent to your current email."
                  )
                : t("auth.email_cannot_change")}
            </p>
          </div>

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
          />

          <Field
            icon={<MapPin className="w-3.5 h-3.5" />}
            label={t("profile.location")}
            value={form.location}
            onChange={(v) => setForm({ ...form, location: v })}
          />

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="submit"
              disabled={savingProfile}
              className="bg-blue-600 text-white px-3 py-1.5 rounded text-xs font-medium hover:bg-blue-700 disabled:opacity-50 flex items-center gap-1.5"
            >
              {savingProfile ? (
                <>
                  <Loader2 className="w-3 h-3 animate-spin" />{" "}
                  {t("profile.saving")}
                </>
              ) : (
                t("profile.save_changes")
              )}
            </button>
          </div>
        </form>
      </section>

      {/* ================= CHANGE PASSWORD ================= */}
      <section className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg p-3 md:p-5 mb-3 md:mb-4">
        <h3 className="text-[11px] md:text-xs font-semibold text-gray-800 dark:text-gray-200 mb-2 md:mb-3 flex items-center gap-2">
          <Lock className="w-3.5 h-3.5" /> {t("profile.change_password")}
        </h3>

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
                <Loader2 className="w-3 h-3 animate-spin" />{" "}
                {t("profile.updating")}
              </>
            ) : (
              t("profile.update_password")
            )}
          </button>
        </form>
      </section>

      {/* ================= 2FA ================= */}
      <section className="border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 rounded-lg p-3 md:p-5 mb-3 md:mb-4">
        <h3 className="text-[11px] md:text-xs font-semibold text-gray-800 dark:text-gray-200 mb-2 md:mb-3 flex items-center gap-2">
          <ShieldCheck className="w-3.5 h-3.5" /> {t("profile.two_factor")}
        </h3>
        <div className="text-xs">
          <TwoFactorSettings />
        </div>
      </section>

      {/* ================= EMAIL CHANGE MODAL ================= */}
      {emailModal.open && (
        <EmailChangeModal
          state={emailModal}
          currentEmail={user?.email || ""}
          onClose={closeEmailModal}
          onNewEmailChange={(v) =>
            setEmailModal((m) => ({ ...m, newEmail: v, error: "" }))
          }
          onCodeChange={(v) =>
            setEmailModal((m) => ({
              ...m,
              code: v.replace(/\D/g, "").slice(0, 6),
              error: "",
            }))
          }
          onRequest={requestEmailChange}
          onConfirm={confirmEmailChange}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Email change modal                                                  */
/* ------------------------------------------------------------------ */
function EmailChangeModal({
  state,
  currentEmail,
  onClose,
  onNewEmailChange,
  onCodeChange,
  onRequest,
  onConfirm,
}: {
  state: EmailModalState;
  currentEmail: string;
  onClose: () => void;
  onNewEmailChange: (v: string) => void;
  onCodeChange: (v: string) => void;
  onRequest: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-gray-900 rounded-lg border border-gray-200 dark:border-gray-800 shadow-xl p-4 md:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
          <Mail className="w-4 h-4" />
          {state.step === "done"
            ? t("profile.email_updated", "Email updated")
            : t("profile.change_email", "Change email")}
        </h3>

        {state.error && (
          <p className="text-red-600 dark:text-red-400 text-[11px] mb-3 flex items-center gap-1">
            <AlertCircle className="w-3 h-3 shrink-0" /> {state.error}
          </p>
        )}

        {state.step === "enter-email" && (
          <>
            <label className="block">
              <span className="text-[11px] font-medium">
                {t("profile.new_email", "New email")}
              </span>
              <input
                type="email"
                value={state.newEmail}
                onChange={(e) => onNewEmailChange(e.target.value)}
                className="mt-1 w-full border rounded px-2.5 py-1.5 text-xs bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-700 focus:ring-1 focus:ring-blue-500 outline-none"
                placeholder="new@example.com"
                autoFocus
              />
            </label>
            <p className="text-[10px] text-gray-500 mt-2">
              {t(
                "profile.email_change_sends_to_current",
                "A 6-digit code will be sent to your current email to confirm."
              )}{" "}
              <strong>{currentEmail}</strong>
            </p>
            <div className="flex gap-2 mt-4">
              <button
                onClick={onRequest}
                disabled={state.loading || !state.newEmail.trim()}
                className="bg-blue-600 text-white px-3 py-1.5 rounded text-xs font-medium disabled:opacity-50 flex items-center gap-1.5"
              >
                {state.loading && (
                  <Loader2 className="w-3 h-3 animate-spin" />
                )}
                {t("profile.send_code", "Send code")}
              </button>
              <button
                onClick={onClose}
                className="px-3 py-1.5 rounded text-xs border border-gray-300 dark:border-gray-700"
              >
                {t("common.cancel", "Cancel")}
              </button>
            </div>
          </>
        )}

        {state.step === "enter-code" && (
          <>
            <p className="text-[11px] text-gray-600 dark:text-gray-400">
              {t(
                "profile.enter_code_sent_to",
                "Enter the 6-digit code sent to"
              )}{" "}
              <strong>{state.maskedSentTo}</strong>.
            </p>
            <p className="text-[11px] text-gray-600 dark:text-gray-400 mt-1">
              {t("profile.email_will_become", "Your email will become")}{" "}
              <strong>{state.maskedTarget}</strong>.
            </p>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={state.code}
              onChange={(e) => onCodeChange(e.target.value)}
              className="mt-3 w-full border rounded px-2.5 py-2 text-base tracking-[0.4em] text-center bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-700 focus:ring-1 focus:ring-blue-500 outline-none"
              placeholder="••••••"
              autoFocus
            />
            <div className="flex flex-wrap gap-2 mt-4">
              <button
                onClick={onConfirm}
                disabled={state.loading || state.code.length !== 6}
                className="bg-blue-600 text-white px-3 py-1.5 rounded text-xs font-medium disabled:opacity-50 flex items-center gap-1.5"
              >
                {state.loading && (
                  <Loader2 className="w-3 h-3 animate-spin" />
                )}
                {t("profile.confirm", "Confirm")}
              </button>
              <button
                onClick={onRequest}
                disabled={state.loading}
                className="px-3 py-1.5 rounded text-xs border border-gray-300 dark:border-gray-700"
              >
                {t("profile.resend_code", "Resend code")}
              </button>
              <button
                onClick={onClose}
                className="px-3 py-1.5 rounded text-xs border border-gray-300 dark:border-gray-700"
              >
                {t("common.cancel", "Cancel")}
              </button>
            </div>
          </>
        )}

        {state.step === "done" && (
          <p className="text-green-600 dark:text-green-400 text-[11px] flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" />
            {t(
              "profile.email_updated_login_hint",
              "Email updated. Use the new address next time you log in."
            )}
          </p>
        )}
      </div>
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
        <p className="text-[10px] mt-1 text-gray-500 dark:text-gray-400">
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