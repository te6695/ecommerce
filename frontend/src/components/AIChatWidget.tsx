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
      "You can reach us at support@ecommerce.com or use the Contact page. For order-specific issues, include your order number.",
    answer_am:
      "support@ecommerce.com ማግኘት ወይም የContact ገጹን መጠቀም ይችላሉ። ስለ ትዕዛዝ ጥያቄ ከሆነ የትዕዛዝ ቁጥርዎን ያካትቱ።",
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

  // Scroll to the latest message.
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "end",
    });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isLoading, activeTab]);

  // Load FAQs from the AI engine.
  useEffect(() => {
    let cancelled = false;

    const loadFaqs = async () => {
      try {
        const aiBaseUrl =
          import.meta.env.VITE_AI_ENGINE_URL || "http://localhost:8001";

        const response = await fetch(
          `${aiBaseUrl.replace(/\/$/, "")}/api/v1/faqs`
        );

        if (!response.ok) {
          throw new Error("Unable to load FAQs.");
        }

        const data = await response.json();

        if (!cancelled && Array.isArray(data.faqs) && data.faqs.length > 0) {
          setFaqs(data.faqs);
        }
      } catch (error) {
        console.warn("FAQ loading failed. Using fallback FAQs.", error);
      }
    };

    loadFaqs();

    return () => {
      cancelled = true;
    };
  }, []);

  // Switch between English and Amharic.
  const toggleLanguage = () => {
    setLang((previous) => {
      const next = previous === "en" ? "am" : "en";

      setMessages((current) => {
        if (current.length === 1 && current[0].id === "1") {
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

        return current;
      });

      return next;
    });
  };

  // Handle image selection.
  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];

    if (!file) return;

    if (!file.type.startsWith("image/")) {
      alert(isAm ? "እባክዎ ምስል ይምረጡ።" : "Please select an image file.");
      event.target.value = "";
      return;
    }

    const maxSize = 5 * 1024 * 1024;

    if (file.size > maxSize) {
      alert(
        isAm
          ? "የምስሉ መጠን ከ5MB መብለጥ የለበትም።"
          : "Image size must not exceed 5MB."
      );
      event.target.value = "";
      return;
    }

    setSelectedFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  // Clear the selected image and release its preview URL.
  const clearImage = () => {
    if (imagePreview) {
      URL.revokeObjectURL(imagePreview);
    }

    setSelectedFile(null);
    setImagePreview(null);

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  // Convert an image into the format expected by Gemini.
  const fileToGenerativePart = async (file: File) => {
    return new Promise<{
      inlineData: { data: string; mimeType: string };
    }>((resolve, reject) => {
      const reader = new FileReader();

      reader.onload = () => {
        const result = reader.result;

        if (typeof result !== "string") {
          reject(new Error("Unable to read the selected image."));
          return;
        }

        const base64Data = result.split(",")[1];

        if (!base64Data) {
          reject(new Error("Invalid image data."));
          return;
        }

        resolve({
          inlineData: {
            data: base64Data,
            mimeType: file.type,
          },
        });
      };

      reader.onerror = () => {
        reject(new Error("Failed to read image."));
      };

      reader.readAsDataURL(file);
    });
  };

  // Add a bot message.
  const addBotMessage = (text: string) => {
    setMessages((previous) => [
      ...previous,
      {
        id: `${Date.now()}-${Math.random()}`,
        sender: "bot",
        text,
      },
    ]);
  };

  // Send a message to the AI assistant.
  const sendToAI = async (
    userMessage: string,
    fileToProcess?: File | null
  ) => {
    const trimmedMessage = userMessage.trim();

    if (!trimmedMessage && !fileToProcess) return;
    if (isLoading) return;

    const normalizedMessage = trimmedMessage.toLowerCase();
    const wordCount = normalizedMessage.split(/\s+/).filter(Boolean).length;

    // Match an exact FAQ question.
    const matchedFaq =
      !fileToProcess && wordCount >= 3
        ? faqs.find(
            (faq) =>
              faq.question_en.toLowerCase().trim() === normalizedMessage ||
              faq.question_am.trim() === trimmedMessage
          )
        : undefined;

    if (matchedFaq) {
      setActiveTab("faq");
      setOpenFaqKey(matchedFaq.key);

      if (isAmharic(trimmedMessage)) {
        setLang("am");
      }

      setInput("");
      return;
    }

    // Switch to the AI chat.
    setActiveTab("chat");

    // Capture previous conversation history before adding the current message.
    const conversationHistory = messages.slice(-8).map((message) => ({
      role: message.sender === "user" ? "user" : "assistant",
      content: message.text,
    }));

    // Add the user's message once.
    setMessages((previous) => [
      ...previous,
      {
        id: `${Date.now()}-user`,
        sender: "user",
        text: trimmedMessage,
        imagePreview: imagePreview || undefined,
      },
    ]);

    setInput("");
    setIsLoading(true);

    // Release the selected preview after saving its URL in the message.
    const previewToRelease = imagePreview;

    setSelectedFile(null);
    setImagePreview(null);

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }

    try {
      if (fileToProcess) {
        /*
         * Existing Gemini image integration.
         *
         * IMPORTANT:
         * VITE_GEMINI_API_KEY is exposed in the browser.
         * Move this image request to your Django backend before production.
         */
        const imagePart = await fileToGenerativePart(fileToProcess);

        const apiKey = import.meta.env.VITE_GEMINI_API_KEY;

        if (!apiKey) {
          throw new Error("Gemini API key is missing.");
        }

        const promptText = `
You are a professional e-commerce shopping assistant.

The user uploaded an image or screenshot from an online store.
Analyze the image and explain what the user should do next.

Instructions:
1. Reply in Amharic if the user's question is in Amharic.
2. Reply in English if the user's question is in English.
3. Explain visible buttons, menus, forms, and relevant interface elements.
4. Give clear and practical instructions.
5. Do not invent information that is not visible in the image.
6. Keep the response concise and professional.

User question: "${trimmedMessage}"
`;

        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${apiKey}`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              contents: [
                {
                  parts: [{ text: promptText }, imagePart],
                },
              ],
            }),
          }
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.error?.message || "Failed to analyze the uploaded image."
          );
        }

        const botReply =
          data.candidates?.[0]?.content?.parts
            ?.map((part: { text?: string }) => part.text || "")
            .join("\n")
            .trim() || "No response received.";

        addBotMessage(botReply);
      } else {
        // Normal text conversation through Django.
        const { data } = await api.post("/auth/chat/", {
          message: trimmedMessage,
          conversation_history: conversationHistory,
        });

        // IMPORTANT: Add the response only once.
        addBotMessage(
          data?.reply ||
            (isAm ? "ምላሽ አልተገኘም።" : "No response received.")
        );
      }
    } catch (error: unknown) {
      console.error("AI Chat Error:", error);

      const errorMessage =
        error instanceof Error ? error.message : "An unexpected error occurred.";

      addBotMessage(
        isAm
          ? `ይቅርታ፣ ስህተት ተፈጥሯል። ${errorMessage}`
          : `Sorry, something went wrong. ${errorMessage}`
      );
    } finally {
      setIsLoading(false);

      if (previewToRelease) {
        URL.revokeObjectURL(previewToRelease);
      }
    }
  };

  // Handle chat form submission.
  const handleChatSubmit = async (event: React.FormEvent) => {
    event.preventDefault();

    if ((!input.trim() && !selectedFile) || isLoading) return;

    const userMessage =
      input.trim() ||
      (isAm
        ? "በዚህ ገጽ ምን ማድረግ አለብኝ?"
        : "What should I do on this page?");

    await sendToAI(userMessage, selectedFile);
  };

  // Filter FAQs.
  const filteredFaqs = faqs.filter((faq) => {
    const query = faqSearch.trim().toLowerCase();

    if (!query) return true;

    return (
      faq.question_en.toLowerCase().includes(query) ||
      faq.question_am.includes(query) ||
      faq.answer_en.toLowerCase().includes(query) ||
      faq.answer_am.includes(query)
    );
  });

  return (
    <>
      {isOpen && (
        <div className="fixed top-[72px] bottom-20 right-6 z-40 w-[92vw] sm:w-[440px] md:w-[480px] bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col">
          {/* Header */}
          <div className="bg-blue-600 px-4 py-3 flex items-center justify-between text-white shrink-0">
            <div className="flex items-center gap-2">
              <Bot size={21} />
              <div>
                <h3 className="font-semibold text-base">
                  {isAm ? "የእርዳታ ማዕከል" : "Help Center"}
                </h3>
                <p className="text-[11px] text-blue-100">
                  {isAm ? "AI የደንበኛ ድጋፍ" : "AI Customer Support"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleLanguage}
                title={isAm ? "Switch to English" : "Switch to Amharic"}
                className="flex items-center gap-1.5 text-xs font-medium bg-blue-700/80 hover:bg-blue-800 px-2.5 py-1.5 rounded-full border border-blue-400/40 transition"
              >
                <Languages size={14} />
                <span className={!isAm ? "font-bold underline" : "opacity-75"}>
                  EN
                </span>
                <span className="opacity-50">/</span>
                <span className={isAm ? "font-bold underline" : "opacity-75"}>
                  አማ
                </span>
              </button>

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close help center"
                className="hover:bg-blue-700 p-1.5 rounded-lg transition"
              >
                <X size={20} />
              </button>
            </div>
          </div>

          {/* Tabs */}
          <div className="grid grid-cols-2 border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab("faq")}
              className={`py-3 text-sm font-medium transition ${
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
              className={`py-3 text-sm font-medium transition ${
                activeTab === "chat"
                  ? "text-blue-600 dark:text-blue-400 border-b-2 border-blue-600 dark:border-blue-400 bg-white dark:bg-gray-800"
                  : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
              }`}
            >
              {isAm ? "AI ጠይቅ" : "Ask AI"}
            </button>
          </div>

          {/* FAQ tab */}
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
                  onChange={(event) => setFaqSearch(event.target.value)}
                  placeholder={
                    isAm ? "በጥያቄዎች ውስጥ ይፈልጉ..." : "Search FAQs..."
                  }
                  className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 outline-none focus:ring-2 focus:ring-blue-500/40"
                />
              </div>

              {filteredFaqs.map((faq) => {
                const isOpenItem = openFaqKey === faq.key;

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
                      onClick={() =>
                        setOpenFaqKey(isOpenItem ? null : faq.key)
                      }
                      className="w-full flex items-center justify-between gap-2 px-3.5 py-3 text-left"
                    >
                      <span className="text-sm font-medium text-gray-900 dark:text-gray-100">
                        {isAm ? faq.question_am : faq.question_en}
                      </span>

                      <ChevronDown
                        size={16}
                        className={`shrink-0 text-blue-600 dark:text-blue-400 transition-transform ${
                          isOpenItem ? "rotate-180" : ""
                        }`}
                      />
                    </button>

                    {isOpenItem && (
                      <div className="px-3.5 pb-3.5 pt-1 text-sm text-gray-700 dark:text-gray-300 border-t border-blue-100 dark:border-blue-800/40 whitespace-pre-line">
                        {isAm ? faq.answer_am : faq.answer_en}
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
                  className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition"
                >
                  {isAm
                    ? "ጥያቄዎ አልተገኘም? AI ረዳትን ይጠይቁ"
                    : "Question not listed? Ask AI instead"}
                </button>
              </div>
            </div>
          )}

          {/* Chat tab */}
          {activeTab === "chat" && (
            <>
              <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-gray-50 dark:bg-gray-900/50">
                {messages.map((message) => (
                  <div
                    key={message.id}
                    className={`flex gap-2 ${
                      message.sender === "user"
                        ? "justify-end"
                        : "justify-start"
                    }`}
                  >
                    {message.sender === "bot" && (
                      <div className="w-8 h-8 rounded-full bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center shrink-0">
                        <Bot size={16} className="text-blue-600 dark:text-blue-400" />
                      </div>
                    )}

                    <div
                      className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm whitespace-pre-line break-words ${
                        message.sender === "user"
                          ? "bg-blue-600 text-white rounded-br-none"
                          : "bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-200 rounded-bl-none shadow-sm border border-gray-100 dark:border-gray-700"
                      }`}
                    >
                      {message.imagePreview && (
                        <img
                          src={message.imagePreview}
                          alt="Uploaded image"
                          className="w-full rounded-lg mb-2 max-h-48 object-cover"
                        />
                      )}

                      {message.text}
                    </div>
                  </div>
                ))}

                {isLoading && (
                  <div className="flex items-center gap-2 text-sm text-gray-500">
                    <div className="w-7 h-7 rounded-full bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center">
                      <Bot size={15} className="text-blue-600" />
                    </div>
                    <span className="animate-pulse">
                      {isAm ? "AI እያሰበ ነው..." : "AI is thinking..."}
                    </span>
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>

              {/* Image attachment preview */}
              {imagePreview && (
                <div className="px-4 py-3 bg-white dark:bg-gray-900 border-t border-gray-200 dark:border-gray-800 flex items-center justify-between shrink-0">
                  <div className="flex items-center gap-3">
                    <img
                      src={imagePreview}
                      alt="Selected image preview"
                      className="h-12 w-12 object-cover rounded-lg border border-gray-200"
                    />

                    <span className="text-xs text-gray-500">
                      {isAm ? "ምስል ተያይዟል" : "Image attached"}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={clearImage}
                    aria-label="Remove attached image"
                    className="bg-red-50 dark:bg-red-900/30 text-red-600 hover:bg-red-100 p-2 rounded-full"
                  >
                    <X size={15} />
                  </button>
                </div>
              )}

              {/* Chat input */}
              <form
                onSubmit={handleChatSubmit}
                className="p-3 bg-white dark:bg-gray-900 flex gap-2 items-center border-t border-gray-100 dark:border-gray-800 shrink-0"
              >
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  ref={fileInputRef}
                  onChange={handleFileSelect}
                  className="hidden"
                />

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isLoading}
                  aria-label="Attach an image"
                  className={`p-2.5 rounded-full transition-colors disabled:opacity-50 ${
                    imagePreview
                      ? "text-blue-600 bg-blue-50 dark:bg-blue-900/30"
                      : "text-gray-500 hover:text-blue-600 hover:bg-gray-100 dark:hover:bg-gray-800"
                  }`}
                >
                  <ImageIcon size={20} />
                </button>

                <input
                  type="text"
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  placeholder={
                    isAm ? "ጥያቄዎን እዚህ ይጻፉ..." : "Type a question..."
                  }
                  disabled={isLoading}
                  className="flex-1 min-w-0 bg-gray-100 dark:bg-gray-800 rounded-full px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-blue-500/50 disabled:opacity-60"
                />

                <button
                  type="submit"
                  disabled={(!input.trim() && !selectedFile) || isLoading}
                  aria-label="Send message"
                  className="p-3 bg-blue-600 text-white rounded-full hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition"
                >
                  <Send size={18} />
                </button>
              </form>
            </>
          )}
        </div>
      )}

      {/* Floating help button */}
      <button
        type="button"
        onClick={() => setIsOpen((previous) => !previous)}
        aria-label={isOpen ? "Close help center" : "Open help center"}
        className="fixed bottom-6 right-6 z-40 w-14 h-14 bg-yellow-600 text-white rounded-full shadow-lg flex items-center justify-center hover:scale-105 hover:bg-yellow-700 transition-transform"
      >
        {isOpen ? (
          <X size={24} />
        ) : (
          <MessageCircleQuestionMarkIcon size={25} />
        )}
      </button>
    </>
  );
}
    