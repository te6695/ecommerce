import { Outlet } from "react-router-dom";
import TopBar from "../components/TopBar";
import AIChatWidget from "../components/AIChatWidget";

export default function CustomerLayout() {
  return (
    // Ensures full screen height and sets the uniform base color (White/Light Gray in light mode)
    <div className="min-h-screen w-full flex flex-col bg-gray-50 dark:bg-gray-950 text-gray-900 dark:text-gray-100 transition-colors">
      <TopBar />
      
      {/* The flex-1 ensures the main content pushes the footer (if any) down, filling the screen */}
      <main className="flex-1 w-full bg-gray-50 dark:bg-gray-950">
        <Outlet />
      </main>

      {/* AI Chatbot — visible to customers and guests only */}
      <AIChatWidget />
    </div>
  );
}