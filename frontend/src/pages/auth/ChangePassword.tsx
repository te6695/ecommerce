import { useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../../api/axios";
import { useAuth } from "../../context/AuthContext";

export default function ChangePassword() {
  const navigate = useNavigate();
  const { refreshMe } = useAuth();
  const [old_password, setOld] = useState("");
  const [new_password, setNew] = useState("");
  const [err, setErr] = useState("");

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    try {
      await api.post("/auth/password/change/", { old_password, new_password });
      await refreshMe();
      navigate("/dashboard");
    } catch (e: any) {
      setErr(e.response?.data?.error || "Change failed");
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <form onSubmit={onSubmit} className="bg-white p-8 rounded-xl shadow w-full max-w-sm">
        <h1 className="text-2xl font-bold mb-6">Change password</h1>
        {err && <p className="text-red-600 text-sm mb-3">{err}</p>}

        <label className="block mb-3">
          <span className="text-sm">Current password</span>
          <input
            type="password"
            value={old_password}
            onChange={(e) => setOld(e.target.value)}
            required
            className="mt-1 w-full border rounded px-3 py-2"
          />
        </label>

        <label className="block mb-4">
          <span className="text-sm">New password</span>
          <input
            type="password"
            value={new_password}
            onChange={(e) => setNew(e.target.value)}
            required
            minLength={6}
            className="mt-1 w-full border rounded px-3 py-2"
          />
        </label>

        <button className="w-full bg-blue-600 text-white py-2 rounded hover:bg-blue-700">
          Save
        </button>
      </form>
    </div>
  );
}