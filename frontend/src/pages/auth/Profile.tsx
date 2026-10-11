import { useAuth } from "../../context/AuthContext";

export default function Profile() {
  const { user } = useAuth();
  return (
    <div className="p-8 max-w-2xl mx-auto">
      <h1 className="text-2xl font-bold mb-6">My profile</h1>
      <dl className="space-y-3">
        <Row label="Email" value={user?.email} />
        <Row label="Full name" value={user?.full_name} />
        <Row label="Phone" value={user?.phone} />
        <Row label="Location" value={user?.location} />
        <Row label="Role" value={user?.role} />
      </dl>
    </div>
  );
}

function Row({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="flex justify-between border-b py-2">
      <dt className="text-gray-500">{label}</dt>
      <dd>{value || "—"}</dd>
    </div>
  );
}