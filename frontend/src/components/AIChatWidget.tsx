import React, { useState, useRef, useEffect } from "react";
import { MessageCircle, X, Send, Bot, User, Image as ImageIcon, MessageCircleQuestionMarkIcon } from "lucide-react";
import api from "../api/axios"; 
import { useAuth } from "../context/AuthContext";

type Message = {
  id: string;
  sender: "bot" | "user";
  text: string;
  imagePreview?: string; 
};

export default function AIChatWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    { id: "1", sender: "bot", text: "Hi there! I'm your AI assistant. How can I help you today?" }
  ]);
  const [input, setInput] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { user } = useAuth();

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isLoading]);

  // Handle File Selection (Just Preview, No API Call)
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
      setImagePreview(URL.createObjectURL(file));
    }
  };

  const clearImage = () => {
    setSelectedFile(null);
    setImagePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const fileToGenerativePart = async (file: File) => {
    return new Promise<{ inlineData: { data: string; mimeType: string } }>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64Data = (reader.result as string).split(",")[1];
        resolve({
          inlineData: { data: base64Data, mimeType: file.type },
        });
      };
      reader.readAsDataURL(file);
    });
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!input.trim() && !selectedFile) || isLoading) return;

    const userMsg = input.trim() || "What should I do on this page?";
    setInput("");
    
    // Add user message to UI
    setMessages((prev) => [...prev, { 
      id: Date.now().toString(), 
      sender: "user", 
      text: userMsg, 
      imagePreview: imagePreview || undefined 
    }]);
    
    setIsLoading(true);
    const fileToProcess = selectedFile;
    
    // Clear the pending attachments immediately
    clearImage(); 

    try {
      if (fileToProcess) {
        // --- IMAGE HANDLING (Gemini) ---
        const imagePart = await fileToGenerativePart(fileToProcess);
        const apiKey = import.meta.env.VITE_GEMINI_API_KEY;

        if (!apiKey) throw new Error("Gemini API key is missing.");

        const promptText = `
          You are a helpful e-commerce shopping assistant. 
          The user has uploaded a screenshot of our store. 
          Analyze the image and guide them on what to click next (e.g., "Add to Cart", "Buy Now", "Checkout").
          
          IMPORTANT RULES:
          1. If the user's question is in Amharic, you MUST reply in Amharic.
          2. If the user's question is in English, reply in English.
          3. Be concise and direct.
          
          User's question: "${userMsg}"
        `;

        const payload = {
          contents: [{ parts: [{ text: promptText }, imagePart] }]
        };

        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${apiKey}`,
          { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }
        );

        const data = await response.json();
        if (!response.ok) throw new Error(data.error?.message || "Failed to reach Gemini");

        const botReply = data.candidates?.[0]?.content?.parts?.[0]?.text || "No response.";
        setMessages((prev) => [...prev, { id: Date.now().toString(), sender: "bot", text: botReply }]);

      } else {
        // --- TEXT ONLY HANDLING (Django / FastAPI) ---
        const { data } = await api.post("/auth/chat/", { message: userMsg });
        setMessages((prev) => [...prev, { id: Date.now().toString(), sender: "bot", text: data.reply }]);
      }
    } catch (error: any) {
      console.error("Chat Error:", error);
      setMessages((prev) => [...prev, { 
        id: Date.now().toString(), 
        sender: "bot", 
        text: `Error: ${error.message}` 
      }]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed bottom-6 right-6 z-50 flex flex-col items-end">
      {isOpen && (
        <div className="mb-4 w-80 sm:w-96 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col h-[500px]">
          
          {/* Header */}
          <div className="bg-blue-600 p-4 flex items-center justify-between text-white">
            <div className="flex items-center gap-2">
              <Bot size={20} />
              <h3 className="font-semibold">AI Assistant</h3>
            </div>
            <button onClick={() => setIsOpen(false)} className="hover:bg-blue-700 p-1 rounded">
              <X size={20} />
            </button>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-gray-50 dark:bg-gray-900/50">
            {messages.map((msg) => (
              <div key={msg.id} className={`flex gap-2 ${msg.sender === "user" ? "justify-end" : "justify-start"}`}>
                {msg.sender === "bot" && <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center shrink-0"><Bot size={16} className="text-blue-600" /></div>}
                <div className={`max-w-[80%] rounded-2xl px-4 py-2 text-sm ${msg.sender === "user" ? "bg-blue-600 text-white rounded-br-none" : "bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-200 rounded-bl-none shadow-sm"}`}>
                  {msg.imagePreview && <img src={msg.imagePreview} alt="Upload" className="w-full rounded-md mb-2 max-h-40 object-cover" />}
                  {msg.text}
                </div>
              </div>
            ))}
            {isLoading && <div className="text-sm text-gray-500 animate-pulse">AI is thinking...</div>}
            <div ref={messagesEndRef} />
          </div>

          {/* Pending Image Preview */}
          {imagePreview && (
            <div className="px-3 pt-3 pb-1 bg-white dark:bg-gray-900 border-t flex items-center justify-between">
              <div className="relative">
                <img src={imagePreview} alt="Preview" className="h-12 w-12 object-cover rounded border" />
                <button onClick={clearImage} className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full p-0.5"><X size={12}/></button>
              </div>
              <span className="text-xs text-gray-500">Image attached</span>
            </div>
          )}

          {/* Input Area */}
          <form onSubmit={handleSend} className="p-3 bg-white dark:bg-gray-900 flex gap-2 items-center">
            <input type="file" accept="image/*" ref={fileInputRef} onChange={handleFileSelect} className="hidden" />
            
            <button type="button" onClick={() => fileInputRef.current?.click()} className={`p-2 rounded-full transition-colors ${imagePreview ? 'text-blue-600 bg-blue-50' : 'text-gray-500 hover:text-blue-600'}`}>
              <ImageIcon size={20} />
            </button>

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Type a question..."
              className="flex-1 bg-gray-100 dark:bg-gray-800 rounded-full px-4 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-500/50"
            />
            
            <button 
              type="submit" 
              disabled={(!input.trim() && !selectedFile) || isLoading} 
              className="p-2 bg-blue-600 text-white rounded-full hover:bg-blue-700 disabled:opacity-50 transition"
            >
              <Send size={18} />
            </button>
          </form>
        </div>
      )}
      <button onClick={() => setIsOpen(!isOpen)} className="w-10 h-10 bg-yellow-600 text-white rounded-full shadow-lg flex items-center justify-center hover:scale-105 transition-transform">
        {isOpen ? <X size={24} /> : <MessageCircleQuestionMarkIcon size={24} />}
      </button>
    </div>
  );
}