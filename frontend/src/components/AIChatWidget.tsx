import React, { useState, useRef, useEffect } from "react";
import {
  X,
  Send,
  Bot,
  Image as ImageIcon,
  MessageCircleQuestionMarkIcon,
  ChevronDown,
  Search,
  Languages,
} from "lucide-react";
import api from "../api/axios";

type Message = {
  id: string;
  sender: "bot" | "user";
  text: string;
  imagePreview?: string;
};

type FAQItem = {
  key: string;
  question_en: string;
  question_am: string;
  answer_en: string;
  answer_am: string;
};

const isAmharic = (text: string) => /[\u1200-\u137F]/.test(text);

const FALLBACK_FAQS: FAQItem[] = [
  {
    key: "shipping_fee",
    question_en: "How much is shipping / delivery?",
    question_am: "የማድረሻ ክፍያ ስንት ነው?",
    answer_en:
      "Delivery fees depend on your Delivery Zone. The exact fee is calculated automatically at checkout once you select your location.",
    answer_am:
      "የማድረሻ ክፍያ በሚገኙበት የማድረሻ ዞን ይወሰናል። ትክክለኛው ክፍያ በCheckout ወቅት አድራሻዎን ሲመርጡ በራስ-ሰር ይሰላል።",
  },
  {
    key: "shipping_time",
    question_en: "How long does delivery take?",
    question_am: "ማድረሻ ምን ያህል ጊዜ ይወስዳል?",
    answer_en:
      "Standard delivery inside Addis Ababa usually takes 1–3 business days. Regional deliveries take 3–7 business days depending on the zone.",
    answer_am:
      "በአዲስ አበባ ውስጥ መደበኛ ማድረሻ ከ1–3 የሥራ ቀናት ይወስዳል። ወደ ክልሎች እንደ ዞኑ 3–7 የሥራ ቀናት ይወስዳል።",
  },
  {
    key: "return_policy",
    question_en: "What is the return / refund policy?",
    question_am: "የመመለሻ ፖሊሲ ምንድነው?",
    answer_en:
      "You can request a return or refund from your Orders page while the order is eligible. Refund requests are reviewed by an Order Manager and processed after pickup/verification.",
    answer_am:
      "ትዕዛዙ አሁንም ተስማሚ ሆኖ ካለ ከOrders ገጽዎ ላይ መመለስ ወይም ተመላሽ ገንዘብ መጠየቅ ይችላሉ። ጥያቄዎች በOrder Manager ይመረመራሉ።",
  },
  {
    key: "warranty_policy",
    question_en: "What is the warranty policy?",
    question_am: "የዋስትና ፖሊሲ ምንድነው?",
    answer_en:
      "Electronics come with a 1-week (7 days) warranty after delivery. Other categories have a 24-hour warranty after delivery.",
    answer_am:
      "ኤሌክትሮኒክስ ምርቶች ከደረሱ በኋላ የ1 ሳምንት (7 ቀናት) ዋስትና አላቸው። ሌሎች ምድቦች ከደረሱ በኋላ የ24 ሰዓት ዋስትና አላቸው።",
  },
  {
    key: "payment_methods",
    question_en: "What payment methods do you accept?",
    question_am: "የክፍያ ዘዴዎች ምን ምን ናቸው?",
    answer_en:
      "We accept Chapa (Telebirr, CBE Birr, and bank cards) through our secure checkout.",
    answer_am:
      "በChapa (ቴሌብር፣ ሲቢኢ ብር እና የባንክ ካርዶች) በአስተማማኝ የCheckout ገጽ እንቀበላለን።",
  },
  {
    key: "account_blocked_faq",
    question_en: "Why is my account blocked?",
    question_am: "መለያዬ ለምን ተዘጋ?",
    answer_en:
      "An account is blocked when a policy violation or unresolved issue is flagged. Check the block reason shown on your account, or submit an appeal from the login/account page for review.",
    answer_am:
      "መለያ የሚዘጋው የፖሊሲ ጥሰት ወይም ያልተፈታ ችግር ሲኖር ነው። በመለያዎ ላይ የሚታየውን ምክንያት ይመልከቱ ወይም ከLogin/Account ገጽ ላይ ይግባኝ ያቀርቡ።",
  },
  {
    key: "how_to_order",
    question_en: "How do I place an order?",
    question_am: "እንዴት ትዕዛዝ ማዘዝ እችላለሁ?",
    answer_en:
      "Browse or search for a product, select color/size if available, click Add to Cart, then go to Checkout, enter your delivery address, and pay.",
    answer_am:
      "ምርት ይፈልጉ ወይም ይመልከቱ፣ ቀለም/መጠን ካለ ይምረጡ፣ Add to Cart ይጫኑ፣ ከዚያ Checkout ይሂዱ፣ የማድረሻ አድራሻ ያስገቡ እና ይክፈሉ።",
  },
  {
    key: "contact_info",
    question_en: "How can I contact support?",
    question_am: "ድጋፍን እንዴት ማግኘት እችላለሁ?",
    answer_en:
      "You can reach us at support@aistore.local or use the Contact page. For order-specific issues, include your order number.",
    answer_am:
      "በsupport@aistore.local ማግኘት ወይም የContact ገጹን መጠቀም ይችላሉ። ስለ ትዕዛዝ ጥያቄ ከሆነ የትዕዛዝ ቁጥርዎን ያካትቱ።",
  },
];

export default function AIChatWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"faq" | "chat">("faq");
  const [lang, setLang] = useState<"en" | "am">("en");

  const [messages, setMessages] = useState<Message[]>([
    {
      id: "1",
      sender: "bot",
      text: "Hi there! I'm your AI assistant. How can I help you today?",
    },
  ]);
  const [input, setInput] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const [faqs, setFaqs] = useState<FAQItem[]>(FALLBACK_FAQS);
  const [openFaqKey, setOpenFaqKey] = useState<string | null>("shipping_fee");
  const [faqSearch, setFaqSearch] = useState("");

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isAm = lang === "am";

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isLoading, activeTab]);

  useEffect(() => {
    const loadFaqs = async () => {
      try {
        const res = await fetch("http://localhost:8001/api/v1/faqs");
        if (res.ok) {
          const data = await res.json();
          if (data.faqs?.length) setFaqs(data.faqs);
        }
      } catch {
        // keep fallback
      }
    };
    loadFaqs();
  }, []);

  const toggleLanguage = () => {
    setLang((prev) => {
      const next = prev === "en" ? "am" : "en";
      setMessages((msgs) => {
        if (msgs.length === 1 && msgs[0].id === "1") {
          return [
            {
              id: "1",
              sender: "bot",
              text:
                next === "am"
                  ? "ሰላም! እኔ የእርስዎ AI ረዳት ነኝ። ዛሬ እንዴት ልርዳዎት?"
                  : "Hi there! I'm your AI assistant. How can I help you today?",
            },
          ];
        }
        return msgs;
      });
      return next;
    });
  };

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
        resolve({ inlineData: { data: base64Data, mimeType: file.type } });
      };
      reader.readAsDataURL(file);
    });
  };

  const sendToAI = async (userMsg: string, fileToProcess?: File | null) => {
    if (!userMsg.trim() && !fileToProcess) return;

    const normalized = userMsg.trim().toLowerCase();
    const wordCount = normalized.split(/\s+/).length;

    // Only jump to FAQ if the user typed an EXACT FAQ question (3+ words, no file)
    // Short messages like "hi", "hello", "price" stay in AI chat
    const matchedFaq =
      !fileToProcess && wordCount >= 3
        ? faqs.find(
            (f) =>
              f.question_en.toLowerCase().trim() === normalized ||
              f.question_am.trim() === userMsg.trim()
          )
        : undefined;

    if (matchedFaq) {
      setActiveTab("faq");
      setOpenFaqKey(matchedFaq.key);
      if (isAmharic(userMsg)) setLang("am");
      setInput("");
      return;
    }

    // Otherwise stay on Ask AI tab and send message to backend
    setActiveTab("chat");
    setMessages((prev) => [
      ...prev,
      {
        id: `${Date.now()}-u`,
        sender: "user",
        text: userMsg,
        imagePreview: imagePreview || undefined,
      },
    ]);

    setInput("");
    setIsLoading(true);
    clearImage();

    try {
      if (fileToProcess) {
        const imagePart = await fileToGenerativePart(fileToProcess);
        const apiKey = import.meta.env.VITE_GEMINI_API_KEY;
        if (!apiKey) throw new Error("Gemini API key is missing.");

        const promptText = `
          You are a helpful e-commerce shopping assistant.
          The user has uploaded a screenshot of our store.
          Analyze the image and guide them on what to click next.

          RULES:
          1. If the user's question is in Amharic, reply in Amharic.
          2. If the user's question is in English, reply in English.
          3. Be concise.

          User's question: "${userMsg}"
        `;

        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${apiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ contents: [{ parts: [{ text: promptText }, imagePart] }] }),
          }
        );

        const data = await response.json();
        if (!response.ok) throw new Error(data.error?.message || "Failed to reach Gemini");

        const botReply = data.candidates?.[0]?.content?.parts?.[0]?.text || "No response.";
        setMessages((prev) => [
          ...prev,
          { id: Date.now().toString(), sender: "bot", text: botReply },
        ]);
      } else {
        const { data } = await api.post("/auth/chat/", { message: userMsg });
        setMessages((prev) => [
          ...prev,
          { id: Date.now().toString(), sender: "bot", text: data.reply },
        ]);
      }
    } catch (error: any) {
      console.error("Chat Error:", error);
      setMessages((prev) => [
        ...prev,
        {
          id: Date.now().toString(),
          sender: "bot",
          text: isAm ? `ስህተት: ${error.message}` : `Error: ${error.message}`,
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleChatSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!input.trim() && !selectedFile) || isLoading) return;
    const userMsg =
      input.trim() ||
      (isAm ? "በዚህ ገጽ ምን ማድረግ አለብኝ?" : "What should I do on this page?");
    const fileToProcess = selectedFile;
    await sendToAI(userMsg, fileToProcess);
  };

  const filteredFaqs = faqs.filter((f) => {
    const q = faqSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      f.question_en.toLowerCase().includes(q) ||
      f.question_am.includes(q) ||
      f.answer_en.toLowerCase().includes(q) ||
      f.answer_am.includes(q)
    );
  });

  return (
    <>
      {isOpen && (
        <div className="fixed top-[72px] bottom-20 right-6 z-40 w-[92vw] sm:w-[440px] md:w-[480px] bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col">
          {/* HEADER WITH EN / AM SWITCH */}
          <div className="bg-blue-600 px-4 py-3 flex items-center justify-between text-white shrink-0">
            <div className="flex items-center gap-2">
              <Bot size={20} />
              <h3 className="font-semibold text-base">
                {isAm ? "የእርዳታ ማዕከል" : "Help Center"}
              </h3>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleLanguage}
                title={isAm ? "Switch to English" : "ወደ አማርኛ ቀይር"}
                className="flex items-center gap-1.5 text-xs font-medium bg-blue-700/80 hover:bg-blue-800 px-2.5 py-1.5 rounded-full border border-blue-400/40 transition"
              >
                <Languages size={14} />
                <span className={!isAm ? "font-bold underline" : "opacity-75"}>EN</span>
                <span className="opacity-50">/</span>
                <span className={isAm ? "font-bold underline" : "opacity-75"}>አማ</span>
              </button>

              <button
                onClick={() => setIsOpen(false)}
                className="hover:bg-blue-700 p-1 rounded"
              >
                <X size={20} />
              </button>
            </div>
          </div>

          {/* TABS */}
          <div className="grid grid-cols-2 border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab("faq")}
              className={`py-2.5 text-sm font-medium transition ${
                activeTab === "faq"
                  ? "text-blue-600 dark:text-blue-400 border-b-2 border-blue-600 dark:border-blue-400 bg-white dark:bg-gray-800"
                  : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
              }`}
            >
              {isAm ? "ተደጋጋሚ ጥያቄዎች" : "FAQs"}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("chat")}
              className={`py-2.5 text-sm font-medium transition ${
                activeTab === "chat"
                  ? "text-blue-600 dark:text-blue-400 border-b-2 border-blue-600 dark:border-blue-400 bg-white dark:bg-gray-800"
                  : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
              }`}
            >
              {isAm ? "AI ጠይቅ" : "Ask AI"}
            </button>
          </div>

          {/* FAQ TAB */}
          {activeTab === "faq" && (
            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-gray-50 dark:bg-gray-900/50">
              <div className="relative">
                <Search
                  size={16}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                />
                <input
                  type="text"
                  value={faqSearch}
                  onChange={(e) => setFaqSearch(e.target.value)}
                  placeholder={
                    isAm ? "በጥያቄዎች ውስጥ ይፈልጉ..." : "Search FAQs..."
                  }
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 outline-none focus:ring-2 focus:ring-blue-500/40"
                />
              </div>

              {filteredFaqs.map((faq) => {
                const isOpenItem = openFaqKey === faq.key;
                const question = isAm ? faq.question_am : faq.question_en;
                const answer = isAm ? faq.answer_am : faq.answer_en;

                return (
                  <div
                    key={faq.key}
                    className={`border rounded-xl overflow-hidden transition ${
                      isOpenItem
                        ? "border-blue-300 dark:border-blue-600 bg-blue-50/50 dark:bg-blue-900/10"
                        : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/60"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaqKey(isOpenItem ? null : faq.key)}
                      className="w-full flex items-center justify-between gap-2 px-3.5 py-3 text-left"
                    >
                      <span className="text-sm font-medium text-gray-900 dark:text-gray-100">
                        {question}
                      </span>
                      <ChevronDown
                        size={16}
                        className={`shrink-0 text-blue-600 dark:text-blue-400 transition-transform ${
                          isOpenItem ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                    {isOpenItem && (
                      <div className="px-3.5 pb-3.5 pt-1 text-xs sm:text-sm text-gray-700 dark:text-gray-300 border-t border-blue-100 dark:border-blue-800/40">
                        {answer}
                      </div>
                    )}
                  </div>
                );
              })}

              {filteredFaqs.length === 0 && (
                <p className="text-sm text-gray-500 text-center py-6">
                  {isAm
                    ? "ምንም የተገኘ ጥያቄ የለም። ወደ AI ጠይቅ ይሂዱ።"
                    : "No matching FAQ. Switch to Ask AI to get an answer."}
                </p>
              )}

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setActiveTab("chat")}
                  className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition"
                >
                  {isAm
                    ? "ጥያቄዎ አልተገኘም? AI ረዳትን ይጠይቁ"
                    : "Question not listed? Ask AI instead"}
                </button>
              </div>
            </div>
          )}

          {/* AI CHAT TAB */}
          {activeTab === "chat" && (
            <>
              <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-gray-50 dark:bg-gray-900/50">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex gap-2 ${
                      msg.sender === "user" ? "justify-end" : "justify-start"
                    }`}
                  >
                    {msg.sender === "bot" && (
                      <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center shrink-0">
                        <Bot size={16} className="text-blue-600" />
                      </div>
                    )}
                    <div
                      className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm whitespace-pre-line ${
                        msg.sender === "user"
                          ? "bg-blue-600 text-white rounded-br-none"
                          : "bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-200 rounded-bl-none shadow-sm"
                      }`}
                    >
                      {msg.imagePreview && (
                        <img
                          src={msg.imagePreview}
                          alt="Upload"
                          className="w-full rounded-md mb-2 max-h-40 object-cover"
                        />
                      )}
                      {msg.text}
                    </div>
                  </div>
                ))}
                {isLoading && (
                  <div className="text-sm text-gray-500 animate-pulse">
                    {isAm ? "AI እያሰበ ነው..." : "AI is thinking..."}
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              {imagePreview && (
                <div className="px-3 pt-3 pb-1 bg-white dark:bg-gray-900 border-t flex items-center justify-between">
                  <div className="relative">
                    <img
                      src={imagePreview}
                      alt="Preview"
                      className="h-12 w-12 object-cover rounded border"
                    />
                    <button
                      onClick={clearImage}
                      className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full p-0.5"
                    >
                      <X size={12} />
                    </button>
                  </div>
                  <span className="text-xs text-gray-500">
                    {isAm ? "ምስል ተያይዟል" : "Image attached"}
                  </span>
                </div>
              )}

              <form
                onSubmit={handleChatSubmit}
                className="p-3 bg-white dark:bg-gray-900 flex gap-2 items-center border-t border-gray-100 dark:border-gray-800 shrink-0"
              >
                <input
                  type="file"
                  accept="image/*"
                  ref={fileInputRef}
                  onChange={handleFileSelect}
                  className="hidden"
                />

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className={`p-2 rounded-full transition-colors ${
                    imagePreview
                      ? "text-blue-600 bg-blue-50"
                      : "text-gray-500 hover:text-blue-600"
                  }`}
                >
                  <ImageIcon size={20} />
                </button>

                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={
                    isAm ? "ጥያቄዎን እዚህ ይጻፉ..." : "Type a question..."
                  }
                  className="flex-1 bg-gray-100 dark:bg-gray-800 rounded-full px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-blue-500/50"
                />

                <button
                  type="submit"
                  disabled={(!input.trim() && !selectedFile) || isLoading}
                  className="p-2.5 bg-blue-600 text-white rounded-full hover:bg-blue-700 disabled:opacity-50 transition"
                >
                  <Send size={18} />
                </button>
              </form>
            </>
          )}
        </div>
      )}

      {/* FLOATING ? BUTTON */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="fixed bottom-6 right-6 z-40 w-12 h-12 bg-yellow-600 text-white rounded-full shadow-lg flex items-center justify-center hover:scale-105 transition-transform"
      >
        {isOpen ? (
          <X size={24} />
        ) : (
          <MessageCircleQuestionMarkIcon size={24} />
        )}
      </button>
    </>
  );
}