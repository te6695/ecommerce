import { Outlet } from "react-router-dom";
import TopBar from "../components/TopBar";
import AIChatWidget from "../components/AIChatWidget";

export default function CustomerLayout() {
  return (
    <div className="min-h-screen w-full flex flex-col bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100 transition-colors">
      <TopBar />

      <main className="flex-1 w-full bg-gray-50 dark:bg-gray-950">
        <Outlet />
      </main>

      {/* Floating ? widget contains both FAQ and AI Chat */}
      <AIChatWidget />
    </div>
  );
}