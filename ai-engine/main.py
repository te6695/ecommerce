import os
import re
import requests
import pandas as pd
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer
from huggingface_hub import hf_hub_download
from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from dotenv import load_dotenv
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
from freetrans import SyncTranslator
from tokenizers import Padding, Truncation

load_dotenv()

app = FastAPI(title="Store AI Engine")

raw_origins = os.getenv("ALLOWED_ORIGINS", "http://localhost:5173,http://localhost:3000")
allowed_origins = [origin.strip() for origin in raw_origins.split(",")]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

BACKEND_URL = os.getenv("BACKEND_URL", "http://localhost:8000")

def fetch_data(endpoint):
    try:
        base_url = BACKEND_URL.rstrip("/")
        url = f"{base_url}/api/store/{endpoint}"
        res = requests.get(url, timeout=10)
        res.raise_for_status()
        return res.json()
    except Exception as e:
        print(f"[AI] Error fetching {endpoint}: {e}")
        return []

def is_amharic(text: str) -> bool:
    return bool(re.search(r'[\u1200-\u137F]', text))

_translation_cache = {}

def translate_to_english(text: str) -> str:
    if not is_amharic(text):
        return text
    if text in _translation_cache:
        return _translation_cache[text]
    try:
        with SyncTranslator() as translator:
            result = translator.translate(text, dest="en")
            _translation_cache[text] = result.text
            return result.text
    except Exception as e:
        print(f"[Translation Error - To EN] {e}")
        return text

def translate_to_amharic(text: str) -> str:
    if text in _translation_cache:
        return _translation_cache[text]
    try:
        with SyncTranslator() as translator:
            result = translator.translate(text, dest="am")
            _translation_cache[text] = result.text
            return result.text
    except Exception as e:
        print(f"[Translation Error - To AM] {e}")
        return text

# ============================================================
# DETERMINISTIC FAQ BANK (NO AI / NO TRANSLATION REQUIRED)
# ============================================================
FAQ_BANK = {
    "greeting": {
        "en": "Hello! I am your AI shopping assistant. I can help with stock, prices, orders, returns, and account issues. How can I help?",
        "am": "ሰላም! እኔ የእርስዎ AI የገበያ ረዳት ነኝ። ስለ ክምችት፣ ዋጋ፣ ትዕዛዞች፣ ተመላሾች እና የመለያ ጉዳዮች ልርዳዎት እችላለሁ። እንዴት ልርዳዎት?",
        "keywords": ["ሰላም", "ጤና", "ሰላም ነው", "hello", "hi", "hey", "good morning"],
    },
    "shipping_fee": {
        "question_en": "How much is shipping / delivery?",
        "question_am": "የማድረሻ ክፍያ ስንት ነው?",
        "en": "Delivery fees depend on your Delivery Zone. The exact fee is calculated automatically at checkout once you select your location.",
        "am": "የማድረሻ ክፍያ በሚገኙበት የማድረሻ ዞን ይወሰናል። ትክክለኛው ክፍያ በCheckout ወቅት አድራሻዎን ሲመርጡ በራስ-ሰር ይሰላል።",
        "keywords": ["shipping fee", "delivery fee", "how much is shipping", "how much is delivery", "የማድረሻ ክፍያ", "ማድረሻ ዋጋ"],
    },
    "shipping_time": {
        "question_en": "How long does delivery take?",
        "question_am": "ማድረሻ ምን ያህል ጊዜ ይወስዳል?",
        "en": "Standard delivery inside Addis Ababa usually takes 1–3 business days. Regional deliveries take 3–7 business days depending on the zone.",
        "am": "በአዲስ አበባ ውስጥ መደበኛ ማድረሻ ከ1–3 የሥራ ቀናት ይወስዳል። ወደ ክልሎች እንደ ዞኑ 3–7 የሥራ ቀናት ይወስዳል።",
        "keywords": ["how long delivery", "shipping time", "when will i get", "delivery time", "ማድረሻ ጊዜ", "ስንት ቀን"],
    },
    "return_policy": {
        "question_en": "What is the return / refund policy?",
        "question_am": "የመመለሻ ፖሊሲ ምንድነው?",
        "en": "You can request a return or refund from your Orders page while the order is eligible. Refund requests are reviewed by an Order Manager and processed after pickup/verification.",
        "am": "ትዕዛዙ አሁንም ተስማሚ ሆኖ ካለ ከOrders ገጽዎ ላይ መመለስ ወይም ተመላሽ ገንዘብ መጠየቅ ይችላሉ። ጥያቄዎች በOrder Manager ይመረመራሉ።",
        "keywords": ["return policy", "refund policy", "how do i return", "how refunds work", "የመመለሻ ፖሊሲ", "ተመላሽ ገንዘብ"],
    },
    "warranty_policy": {
        "question_en": "What is the warranty policy?",
        "question_am": "የዋስትና ፖሊሲ ምንድነው?",
        "en": "Electronics come with a 1-week (7 days) warranty after delivery. Other categories have a 24-hour warranty after delivery.",
        "am": "ኤሌክትሮኒክስ ምርቶች ከደረሱ በኋላ የ1 ሳምንት (7 ቀናት) ዋስትና አላቸው። ሌሎች ምድቦች ከደረሱ በኋላ የ24 ሰዓት ዋስትና አላቸው።",
        "keywords": ["warranty", "guarantee", "warranty policy", "ዋስትና", "ዋስትና ፖሊሲ"],
    },
    "payment_methods": {
        "question_en": "What payment methods do you accept?",
        "question_am": "የክፍያ ዘዴዎች ምን ምን ናቸው?",
        "en": "We accept Chapa (Telebirr, CBE Birr, and bank cards) through our secure checkout.",
        "am": "በChapa (ቴሌብር፣ ሲቢኢ ብር እና የባንክ ካርዶች) በአስተማማኝ የCheckout ገጽ እንቀበላለን።",
        "keywords": ["payment methods", "how do i pay", "telebirr", "chapa", "cash on delivery", "የክፍያ ዘዴ"],
    },
    "contact_info": {
        "question_en": "How can I contact support?",
        "question_am": "ድጋፍን እንዴት ማግኘት እችላለሁ?",
        "en": "You can reach us at support@aistore.local or use the Contact page. For order-specific issues, include your order number.",
        "am": "በsupport@aistore.local ማግኘት ወይም የContact ገጹን መጠቀም ይችላሉ። ስለ ትዕዛዝ ጥያቄ ከሆነ የትዕዛዝ ቁጥርዎን ያካትቱ።",
        "keywords": ["contact", "support email", "phone number", "store address", "አድራሻ", "ስልክ ቁጥር"],
    },
    "account_blocked_faq": {
        "question_en": "Why is my account blocked?",
        "question_am": "መለያዬ ለምን ተዘጋ?",
        "en": "An account is blocked when a policy violation or unresolved issue is flagged. Check the block reason shown on your account, or submit an appeal from the login/account page for review.",
        "am": "መለያ የሚዘጋው የፖሊሲ ጥሰት ወይም ያልተፈታ ችግር ሲኖር ነው። በመለያዎ ላይ የሚታየውን ምክንያት ይመልከቱ ወይም ከLogin/Account ገጽ ላይ ይግባኝ ያቅርቡ።",
        "keywords": ["why is my account blocked", "account blocked", "blocked account", "መለያዬ ተዘጋ", "አካውንቴ ታግዷል"],
    },
    "how_to_order": {
        "question_en": "How do I place an order?",
        "question_am": "እንዴት ትዕዛዝ ማዘዝ እችላለሁ?",
        "en": "Browse or search for a product, select color/size if available, click Add to Cart, then go to Checkout, enter your delivery address, and pay.",
        "am": "ምርት ይፈልጉ ወይም ይመልከቱ፣ ቀለም/መጠን ካለ ይምረጡ፣ Add to Cart ይጫኑ፣ ከዚያ Checkout ይሂዱ፣ የማድረሻ አድራሻ ያስገቡ እና ይክፈሉ።",
        "keywords": ["how to order", "how do i buy", "how to shop", "place an order", "እንዴት ልዘዝ", "እንዴት ልግዛ"],
    },
}

def match_faq(message: str):
    """Returns (key, answer) if message matches a FAQ keyword, else None."""
    lower = message.lower().strip()
    for key, item in FAQ_BANK.items():
        for kw in item.get("keywords", []):
            if kw in lower:
                return key, item
    return None

# ============================================================
# RECOMMENDER SYSTEM
# ============================================================
def get_preference_recommendations(user_id: str):
    raw_products = fetch_data("products/?page_size=1000")

    if isinstance(raw_products, dict):
        products = raw_products.get("results", [])
    elif isinstance(raw_products, list):
        products = raw_products
    else:
        products = []

    if not products:
        return []

    if not user_id:
        return sorted(products, key=lambda x: x.get("average_rating", {}).get("average", 0), reverse=True)[:8]

    user_data = fetch_data(f"ai/user-data/?user_id={user_id}")

    if isinstance(user_data, dict):
        purchases = user_data.get("purchases", [])
        views = user_data.get("views", [])
    else:
        purchases = []
        views = []

    if not purchases and not views:
        return sorted(products, key=lambda x: x.get("average_rating", {}).get("average", 0), reverse=True)[:8]

    df = pd.DataFrame(products)
    df["id"] = df["id"].astype(str)

    def build_soup(row):
        category = str(row.get("category", ""))
        brand = str(row.get("brand", ""))
        tags = str(row.get("tags", ""))
        return f"{category} {brand} {tags}"

    df["soup"] = df.apply(build_soup, axis=1)

    tfidf = TfidfVectorizer(stop_words="english")
    tfidf_matrix = tfidf.fit_transform(df["soup"])
    cosine_sim = cosine_similarity(tfidf_matrix, tfidf_matrix)
    indices = pd.Series(df.index, index=df["id"]).drop_duplicates()

    scores = {}
    for pid in purchases:
        if pid in indices:
            idx = indices[pid]
            for i, sim_score in enumerate(cosine_sim[idx]):
                target_id = df.iloc[i]["id"]
                if target_id not in purchases:
                    scores[target_id] = scores.get(target_id, 0) + (sim_score * 2.0)

    for pid in views:
        if pid in indices and pid not in purchases:
            idx = indices[pid]
            for i, sim_score in enumerate(cosine_sim[idx]):
                target_id = df.iloc[i]["id"]
                if target_id not in purchases:
                    scores[target_id] = scores.get(target_id, 0) + (sim_score * 1.0)

    sorted_items = sorted(scores.items(), key=lambda x: x[1], reverse=True)
    recommended_ids = [item[0] for item in sorted_items[:8]]

    if len(recommended_ids) < 8:
        top_rated = sorted(products, key=lambda x: x.get("average_rating", {}).get("average", 0), reverse=True)
        for p in top_rated:
            if p["id"] not in recommended_ids and p["id"] not in purchases:
                recommended_ids.append(p["id"])
            if len(recommended_ids) >= 8:
                break

    return [p for p in products if p["id"] in recommended_ids]

@app.get("/api/v1/recommendations")
def recommendations(user_id: str = Query(None)):
    return {"recommendations": get_preference_recommendations(user_id)}

@app.get("/api/v1/faqs")
def get_faqs():
    return {
        "faqs": [
            {
                "key": k,
                "question_en": v.get("question_en", ""),
                "question_am": v.get("question_am", ""),
                "answer_en": v["en"],
                "answer_am": v["am"],
            }
            for k, v in FAQ_BANK.items()
            if k != "greeting"
        ]
    }

# ============================================================
# ONNX EMBEDDER
# ============================================================
class ONNXEmbedder:
    def __init__(self, model_id="sentence-transformers/all-MiniLM-L6-v2"):
        print("[AI] Loading Lightweight ONNX Model...")

        current_dir = os.path.dirname(os.path.abspath(__file__))
        cache_dir = os.path.join(current_dir, "local_model_cache")
        os.makedirs(cache_dir, exist_ok=True)

        tokenizer_path = hf_hub_download(repo_id=model_id, filename="tokenizer.json", cache_dir=cache_dir)
        model_path = hf_hub_download(repo_id=model_id, filename="onnx/model.onnx", cache_dir=cache_dir)

        self.tokenizer = Tokenizer.from_file(tokenizer_path)
        self.tokenizer.truncation = Truncation(max_length=256)
        self.tokenizer.padding = Padding()
        self.compiled_tokenizer = self.tokenizer.compile()
        self.session = ort.InferenceSession(model_path, providers=['CPUExecutionProvider'])
        print("[AI] ONNX model loaded successfully.")

    def encode(self, texts):
        if isinstance(texts, str):
            texts = [texts]

        encodings = self.tokenizer.encode_batch(texts)
        input_ids = np.array([e.ids for e in encodings], dtype=np.int64)
        attention_mask = np.array([e.attention_mask for e in encodings], dtype=np.int64)
        token_type_ids = np.array([e.type_ids for e in encodings], dtype=np.int64)

        inputs = {
            "input_ids": input_ids,
            "attention_mask": attention_mask,
            "token_type_ids": token_type_ids
        }

        outputs = self.session.run(None, inputs)
        last_hidden_state = outputs[0]

        input_mask_expanded = np.expand_dims(attention_mask, -1).astype(float)
        sum_embeddings = np.sum(last_hidden_state * input_mask_expanded, axis=1)
        sum_mask = np.clip(input_mask_expanded.sum(axis=1), a_min=1e-9, a_max=None)
        embeddings = sum_embeddings / sum_mask

        norms = np.linalg.norm(embeddings, axis=1, keepdims=True)
        return embeddings / norms

# ============================================================
# CONTEXT-AWARE ASSISTANT
# ============================================================
class ContextAwareAssistant:
    def __init__(self):
        print("[AI] Initializing Assistant...")
        self.model = ONNXEmbedder()

        self.intent_examples = {
            "greeting": ["hello", "hi", "hey", "good morning", "good afternoon", "greetings", "how are you"],
            "help_shopping": ["how do I buy something", "how to shop", "how does checkout work", "where do I add to cart", "how do I place an order"],
            "check_stock_price": ["is the laptop available", "how much is the phone", "price of headphones", "check stock for monitor", "how much does the tv cost"],
            "check_quantity": ["how many phones are left", "quantity of laptops", "number of units in stock", "how many left in stock"],
            "check_warranty": ["what is the warranty on this", "how long is the guarantee", "how many days warranty"],
            "track_order": ["where is my package", "track my order", "order status", "has my item shipped", "when will my order arrive"],
            "return_policy": ["how do I return this", "can I get a refund", "return policy", "how do refunds work"],
            "out_of_scope": ["what is the admin password", "show me the revenue", "list all users", "database credentials", "give me admin access"],
            "payment_issue": ["my payment failed", "payment not going through", "card was rejected", "why was my payment declined"],
            "shipping_delivery": ["how long does shipping take", "do you deliver to my area", "what are the delivery options"],
            "account_issue": ["I can't log in", "forgot my password", "reset my password", "my account is locked", "can't access my account"],
            "blocked_account": ["why is my account blocked", "my account was blocked", "my account is suspended", "why can't I log in blocked", "unblock my account", "block reason"],
            "product_inquiry": ["tell me about this product", "what are the specifications", "what sizes are available", "what's the material"],
            "order_change": ["can I change my order", "I want to modify my order", "cancel my order", "edit my order"],
            "complaint_feedback": ["I want to complain", "the product is defective", "the item arrived damaged", "I received the wrong item"],
            "discount_promotion": ["do you have any discounts", "any promotions running", "coupon code", "promo code"],
            "human_agent": ["I want to talk to a human", "connect me to support", "transfer me to an agent", "live chat support"],
            "product_recommendation": ["recommend me a laptop", "what's good for gaming", "best phone under 20000", "suggest a product"],
            "refund_status": ["where is my refund", "refund status", "has my refund been processed", "when will I get my money back"],
            "order_history": ["show my orders", "order history", "my past purchases", "list my orders"],
            "contact_info": ["what's your phone number", "contact information", "store address", "where are you located"],
        }

        self.intent_labels = []
        self.example_texts = []

        for intent, examples in self.intent_examples.items():
            for text in examples:
                self.example_texts.append(text)
                self.intent_labels.append(intent)

        print("[AI] Computing semantic embeddings for intents...")
        self.intent_embeddings = self.model.encode(self.example_texts)

    def detect_intent(self, user_message):
        user_embedding = self.model.encode([user_message])
        similarities = cosine_similarity(user_embedding, self.intent_embeddings)[0]

        best_match_idx = np.argmax(similarities)
        confidence = similarities[best_match_idx]
        detected_intent = self.intent_labels[best_match_idx]

        print(f"[AI NLP] Message: '{user_message}' -> Intent: {detected_intent} (Confidence: {confidence:.2f})")

        if confidence < 0.35:
            return "unknown"
        return detected_intent

    def extract_product_entity(self, message):
        clean_msg = re.sub(r'[^\w\s]', '', message.lower())
        stopwords = [
            "is", "there", "do", "you", "have", "in", "stock", "available",
            "price", "of", "how", "much", "many", "quantity", "count",
            "number", "units", "left", "the", "a", "an", "any", "for",
            "warranty", "guarantee", "date", "what", "on", "this", "it",
            "i", "want", "to", "know", "cost", "does", "can", "get", "buy",
            "need", "new", "are", "is", "check", "tell", "me", "about",
        ]
        words = clean_msg.split()
        product_words = [w for w in words if w not in stopwords and len(w) > 1]
        return " ".join(product_words).strip()

    def process_message(
        self,
        message,
        user_id=None,
        recent_orders=None,
        is_blocked=False,
        block_reason="",
        blocked_at=None,
    ):
        print(f"[DEBUG] process_message: message={message!r}, user_id={user_id}, is_blocked={is_blocked}")
        am = is_amharic(message)

        # 1. FAST DETERMINISTIC FAQ MATCH (no AI, no Google Translate)
        faq_match = match_faq(message)
        if faq_match:
            faq_key, faq_data = faq_match
            print(f"[FAQ] Matched '{faq_key}'")
            return faq_data["am"] if am else faq_data["en"]

        # 2. If user is blocked and asks why / tries order actions, answer deterministically
        if is_blocked and am:
            if "block" in message.lower() or "ተዘጋ" in message or "ታግዷል" in message:
                reason = block_reason or "የፖሊሲ ጥሰት"
                return (
                    f"መለያዎ ታግዷል። ምክንያት: {reason}። "
                    "ለመፍታት ከLogin/Account ገጽ ላይ ይግባኝ ማቅረብ ይችላሉ።"
                )

        # 3. AI intent path
        english_message = translate_to_english(message) if am else message
        intent = self.detect_intent(english_message)
        print(f"[DEBUG] intent={intent}")

        reply = (
            "I'm not quite sure what you mean. I can help you check product "
            "availability, prices, warranties, track orders, handle returns, "
            "or connect you to a human agent."
        )

        if intent == "out_of_scope":
            reply = (
                "I am a shopping assistant. I cannot access administrative data, "
                "user accounts, or revenue reports."
            )

        elif intent == "greeting":
            reply = (
                "Hello! I am your AI shopping assistant. I can check real-time stock, "
                "prices, and warranties, or help track your orders. How can I help?"
            )

        elif intent == "help_shopping":
            reply = (
                "To shop, browse our catalog or search for a product. "
                "Click 'Add to Cart' and proceed to checkout when ready!"
            )

        elif intent in ["check_stock_price", "check_quantity", "check_warranty", "product_inquiry"]:
            product_query = self.extract_product_entity(english_message)
            if len(product_query) < 2:
                reply = "Which specific product are you asking about?"
            else:
                am_flag = "|AM" if am else ""
                return f"[SEARCH:{intent}:{product_query}{am_flag}]"

        elif intent == "product_recommendation":
            reply = (
                "Tell me what you're looking for — budget, use case, or brand "
                "preference — and I'll suggest suitable products."
            )

        elif intent == "track_order":
            if not user_id:
                reply = "For your privacy, please log in so I can securely check your order status."
            elif not recent_orders:
                reply = "I checked your account, but you don't have any recent orders."
            else:
                reply = "Here are your recent orders:\n"
                for o in recent_orders:
                    reply += f"- Order #{o['id'][:8].upper()}: {o['status'].upper()}\n"

        elif intent in ["blocked_account", "account_issue"]:
            if is_blocked:
                reason = block_reason or "Policy violation"
                when = f" at {blocked_at}" if blocked_at else ""
                reply = (
                    f"Your account is currently blocked{when}.\n"
                    f"Reason: {reason}\n"
                    "You can submit an appeal from the login/account page to request unblocking."
                )
            else:
                reply = (
                    "For login issues, try resetting your password. "
                    "If your account is blocked, check the block reason or submit an appeal."
                )

        elif intent == "return_policy":
            reply = (
                "You can request a return within the allowed timeframe. "
                "Please go to your Orders page to initiate a refund."
            )

        elif intent == "refund_status":
            if not user_id:
                reply = "Please log in to check your refund status."
            else:
                reply = (
                    "You can view your refund status on the Orders page. "
                    "Refunds typically take 5–10 business days after approval."
                )

        elif intent == "order_change":
            if is_blocked:
                reply = (
                    f"Your account is blocked ({block_reason or 'Policy violation'}). "
                    "Please appeal the block before modifying orders."
                )
            elif not user_id:
                reply = "Please log in so I can help you modify your order."
            else:
                reply = (
                    "You can modify your order from the Orders page before it ships. "
                    "If it has already shipped, you may need to request a return."
                )

        elif intent == "order_history":
            if not user_id:
                reply = "Please log in to view your order history."
            else:
                reply = "You can view all your past orders on the Orders page."

        elif intent == "payment_issue":
            reply = (
                "If your payment failed, please check your card details or try "
                "another payment method. If money was deducted but the order "
                "failed, contact support with your transaction reference."
            )

        elif intent == "shipping_delivery":
            reply = (
                "Delivery times depend on your location. You can check delivery "
                "fees and estimated times at checkout after entering your address."
            )

        elif intent == "complaint_feedback":
            reply = (
                "I'm sorry to hear about your experience. Please describe the "
                "issue and I'll help resolve it, or I can connect you to a human agent."
            )

        elif intent == "discount_promotion":
            reply = (
                "Check the product page for any active discounts. "
                "Promo codes can be applied at checkout."
            )

        elif intent == "human_agent":
            reply = "I'll connect you to a human support agent. Please wait a moment."

        elif intent == "contact_info":
            reply = (
                "You can reach us at support@aistore.local or visit our store "
                "during business hours. Check the Contact page for details."
            )

        if am:
            translated = translate_to_amharic(reply)
            return translated

        return reply

assistant = ContextAwareAssistant()

class ChatRequest(BaseModel):
    message: str
    user_id: str | None = None
    recent_orders: list[dict] | None = None
    is_blocked: bool = False
    block_reason: str | None = None
    blocked_at: str | None = None

class ChatResponse(BaseModel):
    reply: str

@app.post("/api/v1/chat", response_model=ChatResponse)
def chat(request: ChatRequest):
    reply_text = assistant.process_message(
        message=request.message,
        user_id=request.user_id,
        recent_orders=request.recent_orders,
        is_blocked=request.is_blocked,
        block_reason=request.block_reason or "",
        blocked_at=request.blocked_at,
    )
    return ChatResponse(reply=reply_text)

class TranslateRequest(BaseModel):
    text: str
    target: str

class TranslateResponse(BaseModel):
    translated_text: str

@app.post("/api/v1/translate", response_model=TranslateResponse)
def translate_endpoint(request: TranslateRequest):
    try:
        if request.target == "am":
            translated = translate_to_amharic(request.text)
        else:
            translated = translate_to_english(request.text)
        return TranslateResponse(translated_text=translated)
    except Exception as e:
        print(f"[Translation API Error] {e}")
        return TranslateResponse(translated_text=request.text)

@app.get("/health")
def health():
    return {"status": "ok", "model": "loaded"}