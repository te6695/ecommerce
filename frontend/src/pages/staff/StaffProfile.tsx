import { useAuth } from "../../context/AuthContext";
import TwoFactorSettings from "../../components/TwoFactorSettings";
import { User as UserIcon } from "lucide-react";

export default function StaffProfile() {
  const { user } = useAuth();

  return (
    <div className="p-8 max-w-4xl mx-auto space-y-8">
      <div>
        <h1 className="text-2xl font-bold mb-6">My Profile</h1>
        
        {/* Staff Info Card */}
        <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg p-6 mb-8">
          <div className="flex items-center gap-4 mb-4">
            <div className="w-12 h-12 bg-blue-100 dark:bg-blue-900/30 rounded-full flex items-center justify-center">
              <UserIcon className="w-6 h-6 text-blue-600 dark:text-blue-400" />
            </div>
            <div>
              <h2 className="text-lg font-semibold">{user?.full_name || "Staff Member"}</h2>
              <p className="text-sm text-gray-500">{user?.email}</p>
              <span className="inline-block mt-1 text-xs font-medium bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 px-2 py-0.5 rounded uppercase">
                {user?.role}
              </span>
            </div>
          </div>
        </div>

        {/* 2FA Settings */}
        <TwoFactorSettings />
      </div>
    </div>
  );
}