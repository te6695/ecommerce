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

load_dotenv()

app = FastAPI(title="Store AI Engine")

# ============================================================
# PRODUCTION CORS CONFIGURATION
# ============================================================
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

# ============================================================
# TRANSLATION HELPERS (AMHARIC SUPPORT)
# ============================================================
def is_amharic(text):
    """Checks if the text contains Amharic Unicode characters (U+1200 to U+137F)."""
    return bool(re.search(r'[\u1200-\u137F]', text))

def translate_to_english(text):
    if not is_amharic(text): 
        return text
    try:
        with SyncTranslator() as translator:
            result = translator.translate(text, dest="en")
            return result.text
    except Exception as e:
        print(f"[Translation Error - To EN] {e}")
        return text

def translate_to_amharic(text):
    try:
        with SyncTranslator() as translator:
            result = translator.translate(text, dest="am")
            return result.text
    except Exception as e:
        print(f"[Translation Error - To AM] {e}")
        return text

# ============================================================
# 1. RECOMMENDER SYSTEM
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


# ============================================================
# 2. LIGHTWEIGHT ONNX EMBEDDER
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
        self.tokenizer.enable_truncation(max_length=256)
        self.tokenizer.enable_padding()
        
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
# 3. REAL CONTEXT-AWARE NLP CHATBOT
# ============================================================
class ContextAwareAssistant:
    def __init__(self):
        print("[AI] Initializing Assistant...")
        self.model = ONNXEmbedder() 
        
        self.intent_examples = {
            "greeting": ["hello", "hi", "hey", "good morning", "greetings", "is anyone there", "how are you"],
            "help_shopping": ["how do I buy something", "how to shop", "guide me through purchasing", "how does checkout work", "where do I add to cart", "how to use this website"],
            "check_stock_price": ["is the laptop available", "how much is the phone", "do you have core i7", "price of headphones", "check stock for monitor", "are there any shoes", "how much does the tv cost", "i need a new keyboard"],
            "check_quantity": ["how many phones are left", "quantity of laptops", "count of available items", "how many core i7 do you have", "number of units in stock", "do you have more of these"],
            "check_warranty": ["what is the warranty", "how long is the guarantee", "warranty date for electronics", "is there a guarantee on this", "return window", "how many days warranty"],
            "track_order": ["where is my package", "track my order", "when will I get my delivery", "order status", "has my item shipped", "i haven't received my order yet"],
            "return_policy": ["how do I return this", "can I get a refund", "money back guarantee", "cancel my order", "return policy", "i want to send this back"],
            "out_of_scope": ["what is the admin password", "show me the revenue", "list all users", "how many transactions today", "who is the manager", "database credentials"]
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

        if confidence < 0.25: 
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
            "need", "new", "are", "is", "check"
        ]
        words = clean_msg.split()
        product_words = [w for w in words if w not in stopwords]
        return " ".join(product_words).strip()

    def process_message(self, message, user_id=None, recent_orders=None):
        # 1. Detect if user is speaking Amharic
        is_am = is_amharic(message)
        
        # 2. Translate to English for NLP processing
        english_message = translate_to_english(message) if is_am else message

        # 3. Detect Intent
        intent = self.detect_intent(english_message)
        reply = ""

        if intent == "out_of_scope":
            reply = "I am a shopping assistant. I cannot access administrative data, user accounts, or revenue reports."

        elif intent == "greeting":
            reply = "Hello! I am your AI shopping assistant. I can check real-time stock, prices, and warranties, or help track your orders. How can I help?"
        
        elif intent == "help_shopping":
            reply = "To shop, browse our catalog or search for a product. Click 'Add to Cart' and proceed to checkout when ready!"
        
        elif intent == "return_policy":
            reply = "You can request a return within the allowed timeframe. Please go to your Orders page to initiate a refund."

        elif intent in ["check_stock_price", "check_quantity", "check_warranty"]:
            product_query = self.extract_product_entity(english_message)
            if len(product_query) < 2:
                reply = "Which specific product are you asking about?"
            else:
                # Return command to Django, appending |AM if Amharic was used
                am_flag = "|AM" if is_am else ""
                return f"[SEARCH:{intent}:{product_query}{am_flag}]"

        elif intent == "track_order":
            if not user_id:
                reply = "For your privacy, please log in so I can securely check your order status."
            elif not recent_orders:
                reply = "I checked your account, but you don't have any recent orders."
            else:
                reply = "Here are your recent orders:\n"
                for o in recent_orders:
                    reply += f"- Order #{o['id'][:8].upper()}: {o['status'].upper()}\n"

        else:
            reply = "I'm not quite sure what you mean. I can help you check product availability, prices, warranties, or track your orders."

        # 4. Translate the final reply back to Amharic if the user started in Amharic
        if is_am:
            return translate_to_amharic(reply)
        
        return reply

# Initialize the assistant once on startup
assistant = ContextAwareAssistant()

# ============================================================
# API ENDPOINTS
# ============================================================
class ChatRequest(BaseModel):
    message: str
    user_id: str | None = None 
    recent_orders: list[dict] | None = None

class ChatResponse(BaseModel):
    reply: str

@app.post("/api/v1/chat", response_model=ChatResponse)
def chat(request: ChatRequest):
    reply_text = assistant.process_message(
        message=request.message, 
        user_id=request.user_id, 
        recent_orders=request.recent_orders
    )
    return ChatResponse(reply=reply_text)

# --- NEW TRANSLATION ENDPOINT FOR DJANGO ---
class TranslateRequest(BaseModel):
    text: str
    target: str  # "am" or "en"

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

# ============================================================
# RENDER HEALTH CHECK
# ============================================================
@app.get("/health")
def health():
    return {"status": "ok", "model": "loaded"}