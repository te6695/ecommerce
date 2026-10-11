import { useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../../api/axios";
import { useAuth } from "../../context/AuthContext";

export default function CompleteProfile() {
  const navigate = useNavigate();
  const { user, refreshMe } = useAuth();
  const [form, setForm] = useState({
    full_name: user?.full_name || "",
    phone: user?.phone || "",
    location: user?.location || "",
  });
  const [err, setErr] = useState("");

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    try {
      await api.post("/auth/profile/complete/", form);
      await refreshMe();
      navigate("/dashboard");
    } catch (e: any) {
      setErr(e.response?.data?.error || "Failed to save profile");
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <form onSubmit={onSubmit} className="bg-white p-8 rounded-xl shadow w-full max-w-md">
        <h1 className="text-2xl font-bold mb-2">Complete your profile</h1>
        <p className="text-sm text-gray-500 mb-6">
          We need these details before you can shop.
        </p>

        {err && <p className="text-red-600 text-sm mb-3">{err}</p>}

        {[
          ["full_name", "Full name"],
          ["phone", "Phone number"],
          ["location", "Location (city / address)"],
        ].map(([key, label]) => (
          <label key={key} className="block mb-3">
            <span className="text-sm text-gray-700">{label}</span>
            <input
              value={(form as any)[key]}
              onChange={(e) => setForm({ ...form, [key]: e.target.value })}
              required
              className="mt-1 w-full border rounded px-3 py-2"
            />
          </label>
        ))}

        <button className="w-full bg-blue-600 text-white py-2 rounded hover:bg-blue-700">
          Save & continue
        </button>
      </form>
    </div>
  );
}