import { useState } from "react";
import api from "../api/axios";
import { useAuth } from "../context/AuthContext";
import { ShieldCheck, ShieldAlert, Key } from "lucide-react";

export default function TwoFactorSettings() {
  const { user, refreshMe } = useAuth();
  const [qrCode, setQrCode] = useState("");
  const [secret, setSecret] = useState("");
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [code, setCode] = useState("");
  const [disableCode, setDisableCode] = useState("");
  const [step, setStep] = useState(1);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  const startSetup = async () => {
    setErr("");
    setLoading(true);
    try {
      const { data } = await api.post("/auth/2fa/setup/");
      setQrCode(data.qr_code);
      setSecret(data.secret);
      setBackupCodes(data.backup_codes);
      setStep(2);
    } catch (e: any) {
      setErr(e.response?.data?.error || "Could not start setup.");
    } finally {
      setLoading(false);
    }
  };

  const verifySetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setLoading(true);
    try {
      await api.post("/auth/2fa/verify-setup/", { code });
      await refreshMe();
      setStep(3);
    } catch (e: any) {
      setErr(e.response?.data?.error || "Invalid code.");
    } finally {
      setLoading(false);
    }
  };

  const disable2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setLoading(true);
    try {
      await api.post("/auth/2fa/disable/", { code: disableCode });
      await refreshMe();
      setDisableCode("");
    } catch (e: any) {
      setErr(e.response?.data?.error || "Could not disable 2FA.");
    } finally {
      setLoading(false);
    }
  };

  // ---- Already enabled ----
  if (user?.two_factor_enabled) {
    return (
      <div className="space-y-3">
        <div className="border border-green-200 dark:border-green-900 bg-green-50 dark:bg-green-950/30 rounded-lg p-4 flex items-start gap-3">
          <ShieldCheck className="w-6 h-6 text-green-600 dark:text-green-400 shrink-0" />
          <div>
            <h3 className="text-xs font-semibold text-green-800 dark:text-green-300">
              Two-Factor Authentication is Enabled
            </h3>
            <p className="text-[11px] text-green-700 dark:text-green-400 mt-1">
              Your account is secure. You will need your authenticator app or a
              backup code to log in.
            </p>
          </div>
        </div>

        {err && (
          <p className="text-red-600 text-[11px] bg-red-50 p-2 rounded">
            {err}
          </p>
        )}

        <form onSubmit={disable2FA} className="flex gap-2 items-center">
          <input
            type="text"
            placeholder="Enter 6-digit code to disable"
            value={disableCode}
            onChange={(e) => setDisableCode(e.target.value)}
            required
            className="flex-1 border rounded px-2.5 py-1.5 text-xs dark:bg-gray-800 dark:border-gray-700"
          />
          <button
            type="submit"
            disabled={loading}
            className="bg-red-600 text-white px-3 py-1.5 rounded text-xs font-medium hover:bg-red-700 disabled:opacity-50"
          >
            {loading ? "Disabling…" : "Disable 2FA"}
          </button>
        </form>
      </div>
    );
  }

  // ---- Setup flow ----
  return (
    <div className="border border-gray-200 dark:border-gray-800 rounded-lg p-4 bg-white dark:bg-gray-900">
      <div className="flex items-center gap-2 mb-4">
        <ShieldAlert className="w-5 h-5 text-blue-600" />
        <h2 className="text-sm font-bold">Two-Factor Authentication</h2>
      </div>

      {err && (
        <p className="text-red-600 text-[11px] bg-red-50 p-2 rounded mb-3">
          {err}
        </p>
      )}

      {step === 1 && (
        <div>
          <p className="text-[11px] text-gray-600 dark:text-gray-400 mb-3">
            Add an extra layer of security to your account by requiring a
            6-digit code from your phone when logging in.
          </p>
          <button
            onClick={startSetup}
            disabled={loading}
            className="bg-blue-600 text-white px-3 py-1.5 rounded text-xs font-medium hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? "Starting..." : "Set Up 2FA"}
          </button>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <div>
            <h3 className="text-xs font-semibold mb-1.5">
              1. Scan the QR Code
            </h3>
            <p className="text-[11px] text-gray-500 mb-2">
              Use Google Authenticator, Authy, or any TOTP app.
            </p>
            <img
              src={qrCode}
              alt="QR Code"
              className="border rounded-lg w-40 h-40"
            />
            <p className="text-[10px] text-gray-500 mt-2">
              Or enter this key manually:{" "}
              <code className="font-mono bg-gray-100 dark:bg-gray-800 px-1 py-0.5 rounded">
                {secret}
              </code>
            </p>
          </div>

          <div>
            <h3 className="text-xs font-semibold mb-1.5">
              2. Save Backup Codes
            </h3>
            <p className="text-[11px] text-gray-500 mb-2">
              Save these 8-character codes in a safe place. You will need them
              if you lose your device.
            </p>
            <div className="grid grid-cols-2 gap-1.5 bg-gray-50 dark:bg-gray-800 p-3 rounded border border-gray-200 dark:border-gray-700">
              {backupCodes.map((bc, i) => (
                <code
                  key={i}
                  className="font-mono text-[11px] text-gray-800 dark:text-gray-200"
                >
                  {bc}
                </code>
              ))}
            </div>
          </div>

          <form onSubmit={verifySetup}>
            <h3 className="text-xs font-semibold mb-1.5">3. Verify Code</h3>
            <p className="text-[11px] text-gray-500 mb-2">
              Enter the 6-digit code from your app to finish setup.
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="123456"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
                className="w-28 border rounded px-2.5 py-1.5 text-center tracking-widest text-xs dark:bg-gray-800 dark:border-gray-700"
              />
              <button
                type="submit"
                disabled={loading}
                className="bg-green-600 text-white px-3 py-1.5 rounded text-xs font-medium hover:bg-green-700 disabled:opacity-50"
              >
                {loading ? "Verifying..." : "Enable 2FA"}
              </button>
            </div>
          </form>
        </div>
      )}

      {step === 3 && (
        <div className="text-center py-4">
          <ShieldCheck className="w-10 h-10 text-green-500 mx-auto mb-2" />
          <h3 className="text-sm font-bold text-green-600 mb-1">Success!</h3>
          <p className="text-[11px] text-gray-600 dark:text-gray-400">
            Two-factor authentication is now enabled for your account.
          </p>
        </div>
      )}
    </div>
  );
}