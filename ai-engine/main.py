import os
import re
import time
import requests
import pandas as pd
import numpy as np
import onnxruntime as ort

from contextlib import asynccontextmanager

from tokenizers import Tokenizer
from huggingface_hub import hf_hub_download

from fastapi import FastAPI, Query, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from dotenv import load_dotenv

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from freetrans import SyncTranslator

from forecasting.demand_forecasting import (
    forecast_product_demand,
    evaluate_product_demand,
)


# ============================================================
# CONFIGURATION
# ============================================================

load_dotenv()

RECOMMENDATION_LIMIT = 5
_PRODUCTS_CACHE_TTL = 60          # seconds
_RECOMMENDATION_CACHE_TTL = 60    # seconds

_products_cache = {"ts": 0.0, "data": []}
_recommendation_cache = {}        # user_id -> (ts, list)

_assistant = None  # set during lifespan startup


@asynccontextmanager
async def lifespan(app: FastAPI):
    global _assistant
    t0 = time.perf_counter()
    _assistant = ContextAwareAssistant()
    print(f"[AI] Assistant ready in {time.perf_counter() - t0:.2f}s")
    yield
    _assistant = None


app = FastAPI(title="Store AI Engine", lifespan=lifespan)

raw_origins = os.getenv("ALLOWED_ORIGINS", "")

allowed_origins = [
    origin.strip().rstrip("/")
    for origin in raw_origins.split(",")
    if origin.strip()
]

if not allowed_origins:
    raise RuntimeError("ALLOWED_ORIGINS is not configured.")

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

BACKEND_URL = os.getenv(
    "BACKEND_URL",
    "http://localhost:8000"
).rstrip("/")

AI_SERVICE_TOKEN = os.getenv("AI_SERVICE_TOKEN", "")


def _get_assistant():
    if _assistant is None:
        raise HTTPException(status_code=503, detail="AI engine is starting up")
    return _assistant


# ============================================================
# DJANGO DATA CONNECTION
# ============================================================

def fetch_data(endpoint):
    url = f"{BACKEND_URL}/api/store/{endpoint}"
    headers = {}
    if AI_SERVICE_TOKEN:
        headers["Authorization"] = f"Bearer {AI_SERVICE_TOKEN}"
    try:
        response = requests.get(url, headers=headers, timeout=15)
        response.raise_for_status()
        return response.json()
    except Exception as e:
        print(f"[AI] Error fetching {endpoint} from {url}: {e}")
        return []


def fetch_sales_history(product_id=None):

    url = f"{BACKEND_URL}/api/store/ai/sales-history/"

    if not AI_SERVICE_TOKEN:
        raise RuntimeError(
            "AI_SERVICE_TOKEN is not configured."
        )

    headers = {
        "Authorization": f"Bearer {AI_SERVICE_TOKEN}"
    }

    params = {}

    if product_id:
        params["product_id"] = product_id

    print("\n========== DJANGO SALES CONNECTION ==========")
    print("Django URL:", url)
    print("AI_SERVICE_TOKEN configured:", bool(AI_SERVICE_TOKEN))

    try:
        response = requests.get(
            url,
            headers=headers,
            params=params,
            timeout=30
        )

        print("HTTP Status:", response.status_code)
        print("Django Response:", response.text[:2000])

        response.raise_for_status()

        data = response.json()

        return data.get("results", [])

    except requests.exceptions.RequestException as e:
        print("[DJANGO SALES REQUEST ERROR]", repr(e))

        raise RuntimeError(
            f"Django sales request failed: {e}"
        ) from e

    except Exception as e:
        print("[DJANGO SALES DATA ERROR]", repr(e))

        raise RuntimeError(
            f"Invalid Django sales response: {e}"
        ) from e


def fetch_inventory_data():

    url = f"{BACKEND_URL}/api/store/ai/inventory-data/"

    if not AI_SERVICE_TOKEN:
        raise RuntimeError(
            "AI_SERVICE_TOKEN is not configured."
        )

    headers = {
        "Authorization": f"Bearer {AI_SERVICE_TOKEN}"
    }

    print("\n========== DJANGO INVENTORY CONNECTION ==========")
    print("Django URL:", url)
    print("AI_SERVICE_TOKEN configured:", bool(AI_SERVICE_TOKEN))

    try:
        response = requests.get(
            url,
            headers=headers,
            timeout=30
        )

        print("HTTP Status:", response.status_code)
        print("Django Response:", response.text[:2000])

        response.raise_for_status()

        data = response.json()

        if not data.get("success"):
            raise RuntimeError(
                "Inventory API returned an unsuccessful response."
            )

        return data.get("inventory", [])

    except requests.exceptions.RequestException as e:
        print("[DJANGO INVENTORY REQUEST ERROR]", repr(e))

        raise RuntimeError(
            f"Django inventory request failed: {e}"
        ) from e


# ============================================================
# MULTILINGUAL LANGUAGE SUPPORT
# ============================================================

def is_amharic(text: str) -> bool:
    return bool(
        re.search(r"[\u1200-\u137F]", text or "")
    )


_translation_cache = {}


def translate_to_english(text: str) -> str:

    if not text or not is_amharic(text):
        return text

    cache_key = ("am", "en", text.strip())

    if cache_key in _translation_cache:
        return _translation_cache[cache_key]

    try:
        with SyncTranslator() as translator:
            result = translator.translate(
                text,
                dest="en"
            )

            translated = result.text or text

            _translation_cache[cache_key] = translated

            return translated

    except Exception as e:
        print(f"[Translation Error - To EN] {e}")
        return text


def translate_to_amharic(text: str) -> str:

    if not text or is_amharic(text):
        return text

    cache_key = ("en", "am", text.strip())

    if cache_key in _translation_cache:
        return _translation_cache[cache_key]

    try:
        with SyncTranslator() as translator:
            result = translator.translate(
                text,
                dest="am"
            )

            translated = result.text or text

            _translation_cache[cache_key] = translated

            return translated

    except Exception as e:
        print(f"[Translation Error - To AM] {e}")
        return text


# ============================================================
# ONNX EMBEDDER
# ============================================================

class ONNXEmbedder:

    def __init__(
        self,
        model_id="sentence-transformers/all-MiniLM-L6-v2"
    ):

        print("[AI] Loading Lightweight ONNX Model...")

        current_dir = os.path.dirname(
            os.path.abspath(__file__)
        )

        cache_dir = os.path.join(
            current_dir,
            "local_model_cache"
        )

        os.makedirs(
            cache_dir,
            exist_ok=True
        )

        # Try local cache first; fall back to network only on first run.
        try:
            tokenizer_path = hf_hub_download(
                repo_id=model_id,
                filename="tokenizer.json",
                cache_dir=cache_dir,
                local_files_only=True,
            )
            model_path = hf_hub_download(
                repo_id=model_id,
                filename="onnx/model.onnx",
                cache_dir=cache_dir,
                local_files_only=True,
            )
        except Exception:
            print("[AI] Model not cached locally — downloading once...")
            tokenizer_path = hf_hub_download(
                repo_id=model_id,
                filename="tokenizer.json",
                cache_dir=cache_dir,
            )
            model_path = hf_hub_download(
                repo_id=model_id,
                filename="onnx/model.onnx",
                cache_dir=cache_dir,
            )

        self.tokenizer = Tokenizer.from_file(
            tokenizer_path
        )

        self.tokenizer.enable_truncation(
            max_length=256
        )

        self.tokenizer.enable_padding()

        self.session = ort.InferenceSession(
            model_path,
            providers=["CPUExecutionProvider"]
        )

        # Detect the inputs supported by the downloaded ONNX model.
        self.input_names = {
            item.name
            for item in self.session.get_inputs()
        }

        print("[AI] ONNX model loaded successfully.")
        print("[AI] ONNX inputs:", self.input_names)

    def encode(self, texts):

        if isinstance(texts, str):
            texts = [texts]

        encodings = self.tokenizer.encode_batch(
            texts
        )

        input_ids = np.array(
            [e.ids for e in encodings],
            dtype=np.int64
        )

        attention_mask = np.array(
            [e.attention_mask for e in encodings],
            dtype=np.int64
        )

        token_type_ids = np.array(
            [e.type_ids for e in encodings],
            dtype=np.int64
        )

        inputs = {
            "input_ids": input_ids,
            "attention_mask": attention_mask,
            "token_type_ids": token_type_ids,
        }

        # Some ONNX models do not require token_type_ids.
        inputs = {
            key: value
            for key, value in inputs.items()
            if key in self.input_names
        }

        outputs = self.session.run(
            None,
            inputs
        )

        last_hidden_state = outputs[0]

        input_mask_expanded = np.expand_dims(
            attention_mask,
            -1
        ).astype(float)

        sum_embeddings = np.sum(
            last_hidden_state * input_mask_expanded,
            axis=1
        )

        sum_mask = np.clip(
            input_mask_expanded.sum(axis=1),
            a_min=1e-9,
            a_max=None
        )

        embeddings = sum_embeddings / sum_mask

        norms = np.linalg.norm(
            embeddings,
            axis=1,
            keepdims=True
        )

        return embeddings / np.clip(
            norms,
            a_min=1e-12,
            a_max=None
        )


# ============================================================
# CONTEXT-AWARE MULTILINGUAL ASSISTANT
# ============================================================

class ContextAwareAssistant:

    def __init__(self):

        print("[AI] Initializing Context-Aware Assistant...")

        self.model = ONNXEmbedder()

        self.intent_examples = {

            "greeting": [
                "hello",
                "hi",
                "hey",
                "good morning",
                "good afternoon",
                "greetings",
                "how are you",
                "selam",
                "dehna neh",
                "dehna nesh",
            ],

            "help_shopping": [
                "how do I buy something",
                "how to shop",
                "how does checkout work",
                "where do I add to cart",
                "how do I place an order",
                "how can I purchase a product",
            ],

            "check_stock_price": [
                "is the laptop available",
                "how much is the phone",
                "price of headphones",
                "check stock for monitor",
                "how much does the tv cost",
                "what is the price",
                "how much does it cost",
                "what is its price",
            ],

            "check_quantity": [
                "how many phones are left",
                "quantity of laptops",
                "number of units in stock",
                "how many left in stock",
                "how many are available",
                "how much stock is remaining",
            ],

            "check_warranty": [
                "what is the warranty on this",
                "how long is the guarantee",
                "how many days warranty",
                "does this product have a warranty",
            ],

            "track_order": [
                "where is my package",
                "track my order",
                "order status",
                "has my item shipped",
                "when will my order arrive",
                "where is my delivery",
            ],

            "return_policy": [
                "how do I return this",
                "can I get a refund",
                "return policy",
                "how do refunds work",
            ],

            "out_of_scope": [
                "what is the admin password",
                "show me the revenue",
                "list all users",
                "database credentials",
                "give me admin access",
            ],

            "payment_issue": [
                "my payment failed",
                "payment not going through",
                "card was rejected",
                "why was my payment declined",
            ],

            "shipping_delivery": [
                "how long does shipping take",
                "do you deliver to my area",
                "what are the delivery options",
                "how much is delivery",
            ],

            "account_issue": [
                "I can't log in",
                "forgot my password",
                "reset my password",
                "my account is locked",
                "can't access my account",
            ],

            "blocked_account": [
                "why is my account blocked",
                "my account was blocked",
                "my account is suspended",
                "why can't I log in blocked",
                "unblock my account",
                "block reason",
            ],

            "product_inquiry": [
                "tell me about this product",
                "what are the specifications",
                "what sizes are available",
                "what's the material",
                "describe this product",
                "tell me more about it",
            ],

            "order_change": [
                "can I change my order",
                "I want to modify my order",
                "cancel my order",
                "edit my order",
            ],

            "complaint_feedback": [
                "I want to complain",
                "the product is defective",
                "the item arrived damaged",
                "I received the wrong item",
            ],

            "discount_promotion": [
                "do you have any discounts",
                "any promotions running",
                "coupon code",
                "promo code",
            ],

            "human_agent": [
                "I want to talk to a human",
                "connect me to support",
                "transfer me to an agent",
                "live chat support",
            ],

            "product_recommendation": [
                "recommend me a laptop",
                "what's good for gaming",
                "best phone under 20000",
                "suggest a product",
                "what product should I buy",
            ],

            "refund_status": [
                "where is my refund",
                "refund status",
                "has my refund been processed",
                "when will I get my money back",
            ],

            "order_history": [
                "show my orders",
                "order history",
                "my past purchases",
                "list my orders",
            ],

            "contact_info": [
                "what's your phone number",
                "contact information",
                "store address",
                "where are you located",
            ],
        }

        self.intent_labels = []
        self.example_texts = []

        for intent, examples in self.intent_examples.items():

            for example in examples:

                self.example_texts.append(example)
                self.intent_labels.append(intent)

        # --- Intent embeddings: cache + short max_length ---
        cache_dir = os.path.join(
            os.path.dirname(os.path.abspath(__file__)),
            "local_model_cache",
        )
        os.makedirs(cache_dir, exist_ok=True)
        intent_cache = os.path.join(cache_dir, "intent_embeddings.npy")

        if os.path.exists(intent_cache):
            print("[AI] Loading cached intent embeddings...")
            self.intent_embeddings = np.load(intent_cache)
            print(
                f"[AI] Intent embeddings loaded: "
                f"{self.intent_embeddings.shape}"
            )
        else:
            print("[AI] Computing intent embeddings...")
            self.model.tokenizer.enable_truncation(max_length=32)
            self.intent_embeddings = self.model.encode(self.example_texts)
            self.model.tokenizer.enable_truncation(max_length=256)
            np.save(intent_cache, self.intent_embeddings)
            print(
                f"[AI] Intent embeddings computed and cached: "
                f"{self.intent_embeddings.shape}"
            )

        self.product_intents = {
            "check_stock_price",
            "check_quantity",
            "check_warranty",
            "product_inquiry",
        }

        self.product_stopwords = {
            "is", "there", "do", "you", "have",
            "in", "stock", "available", "availability",
            "price", "prices", "of", "how", "much",
            "many", "quantity", "count", "number",
            "units", "unit", "left", "the", "a", "an",
            "any", "for", "warranty", "guarantee",
            "what", "on", "this", "it", "its",
            "i", "want", "to", "know", "cost",
            "does", "can", "get", "buy", "need",
            "are", "check", "tell", "me", "about",
            "please", "product", "show", "find",
            "give", "information", "more", "remaining",
            "could", "would", "should", "be",
            "with", "and", "my", "your", "their",
            "have", "has", "does",
        }

        self.context_only_phrases = {
            "it",
            "its",
            "this",
            "that",
            "the product",
            "this product",
            "that product",
            "how much",
            "what about",
            "what about it",
            "and the price",
            "its price",
            "how many",
            "what is its price",
        }

    # --------------------------------------------------------
    # INTENT DETECTION
    # --------------------------------------------------------

    def detect_intent(self, user_message):

        if not user_message or not user_message.strip():
            return "unknown"

        user_embedding = self.model.encode(
            [user_message]
        )

        similarities = cosine_similarity(
            user_embedding,
            self.intent_embeddings
        )[0]

        best_match_idx = int(
            np.argmax(similarities)
        )

        confidence = float(
            similarities[best_match_idx]
        )

        detected_intent = self.intent_labels[
            best_match_idx
        ]

        print(
            f"[AI NLP] Message: {user_message!r} "
            f"-> Intent: {detected_intent} "
            f"(Confidence: {confidence:.3f})"
        )

        if confidence < 0.35:
            return "unknown"

        return detected_intent

    # --------------------------------------------------------
    # PRODUCT ENTITY EXTRACTION
    # --------------------------------------------------------

    def extract_product_entity(self, message):

        clean_message = re.sub(
            r"[^\w\s-]",
            " ",
            message.lower()
        )

        words = clean_message.split()

        product_words = [
            word
            for word in words
            if (
                word not in self.product_stopwords
                and len(word) > 1
            )
        ]

        return " ".join(product_words).strip()

    # --------------------------------------------------------
    # HISTORY NORMALIZATION
    # --------------------------------------------------------

    def normalize_history_item(self, item):

        if not isinstance(item, dict):
            return None, None

        role = item.get("role") or item.get("sender")

        content = (
            item.get("content")
            or item.get("text")
            or ""
        )

        if role == "bot":
            role = "assistant"

        if role not in ["user", "assistant"]:
            return None, None

        if not isinstance(content, str):
            return None, None

        return role, content

    # --------------------------------------------------------
    # CONVERSATION CONTEXT
    # --------------------------------------------------------

    def get_context_product(self, conversation_history):

        if not conversation_history:
            return ""

        for item in reversed(conversation_history[-8:]):

            role, previous_message = (
                self.normalize_history_item(item)
            )

            if role != "user":
                continue

            if not previous_message.strip():
                continue

            previous_english = (
                translate_to_english(previous_message)
                if is_amharic(previous_message)
                else previous_message
            )

            previous_intent = self.detect_intent(
                previous_english
            )

            if previous_intent not in self.product_intents:
                continue

            product = self.extract_product_entity(
                previous_english
            )

            if (
                product
                and product.lower() not in self.context_only_phrases
            ):
                return product

        return ""

    def resolve_product_query(
        self,
        current_message,
        conversation_history
    ):

        current_query = self.extract_product_entity(
            current_message
        )

        if (
            current_query
            and current_query.lower() not in self.context_only_phrases
        ):
            return current_query

        return self.get_context_product(
            conversation_history
        )

    # --------------------------------------------------------
    # BLOCKED ACCOUNT RESPONSE
    # --------------------------------------------------------

    def get_blocked_account_reply(
        self,
        block_reason,
        blocked_at,
        am
    ):

        reason = block_reason or (
            "የፖሊሲ ጥሰት"
            if am
            else "Policy violation"
        )

        if am:

            when = (
                f" በ{blocked_at}"
                if blocked_at
                else ""
            )

            return (
                f"መለያዎ ታግዷል{when}። "
                f"ምክንያት: {reason}። "
                "ለመፍታት ከLogin/Account ገጽ "
                "ላይ ይግባኝ ማቅረብ ይችላሉ።"
            )

        when = (
            f" at {blocked_at}"
            if blocked_at
            else ""
        )

        return (
            f"Your account is currently blocked{when}. "
            f"Reason: {reason}. "
            "You can submit an appeal from the Login/Account page."
        )

    # --------------------------------------------------------
    # MAIN MESSAGE PROCESSOR
    # --------------------------------------------------------

    def process_message(
        self,
        message,
        user_id=None,
        recent_orders=None,
        is_blocked=False,
        block_reason="",
        blocked_at=None,
        conversation_history=None,
    ):

        print(
            f"[DEBUG] process_message: "
            f"message={message!r}, "
            f"user_id={user_id}, "
            f"is_blocked={is_blocked}"
        )

        if not isinstance(message, str):
            return "Please send a valid text message."

        if not message.strip():
            return "Please enter a message."

        am = is_amharic(message)

        conversation_history = (
            conversation_history
            if isinstance(conversation_history, list)
            else []
        )

        recent_orders = recent_orders or []

        english_message = (
            translate_to_english(message)
            if am
            else message
        )

        normalized = english_message.lower().strip()

        # ----------------------------------------------------
        # BLOCKED ACCOUNT
        # ----------------------------------------------------

        if is_blocked:

            blocked_keywords = [
                "block",
                "blocked",
                "suspend",
                "suspended",
                "account blocked",
                "blocked account",
                "unblock",
                "why can't i log in",
                "ተዘጋ",
                "ታግዷል",
                "ታገደ",
                "መለያ",
            ]

            if any(
                keyword in normalized
                for keyword in blocked_keywords
            ):

                return self.get_blocked_account_reply(
                    block_reason,
                    blocked_at,
                    am
                )

        # ----------------------------------------------------
        # INTENT DETECTION
        # ----------------------------------------------------

        intent = self.detect_intent(
            english_message
        )

        print(f"[DEBUG] detected intent={intent}")

        # ----------------------------------------------------
        # FOLLOW-UP QUESTION DETECTION
        # ----------------------------------------------------

        followup_patterns = [
            "what about",
            "how about",
            "its price",
            "the price",
            "how much",
            "how many",
            "is it available",
            "is that available",
            "what is its price",
            "does it have",
            "and the warranty",
            "and its warranty",
            "what about its",
            "how many are left",
        ]

        is_followup = any(
            phrase in normalized
            for phrase in followup_patterns
        )

        context_product = ""

        if is_followup:
            context_product = self.get_context_product(
                conversation_history
            )

        if is_followup and context_product:

            if any(
                word in normalized
                for word in ["price", "cost", "how much"]
            ):
                intent = "check_stock_price"

            elif any(
                word in normalized
                for word in [
                    "quantity",
                    "how many",
                    "stock",
                    "left",
                ]
            ):
                intent = "check_quantity"

            elif any(
                word in normalized
                for word in ["warranty", "guarantee"]
            ):
                intent = "check_warranty"

            elif any(
                word in normalized
                for word in ["available", "availability"]
            ):
                intent = "check_stock_price"

            elif any(
                word in normalized
                for word in [
                    "about",
                    "details",
                    "specification",
                ]
            ):
                intent = "product_inquiry"

        print(
            f"[DEBUG] final intent={intent}, "
            f"context_product={context_product!r}"
        )

        reply = (
            "I'm not quite sure what you mean. I can help you "
            "check product availability, prices, warranties, "
            "track orders, handle returns, or connect you "
            "to a human agent."
        )

        # ----------------------------------------------------
        # OUT OF SCOPE
        # ----------------------------------------------------

        if intent == "out_of_scope":

            reply = (
                "I am a shopping assistant. I cannot access "
                "administrative data, user accounts, or "
                "revenue reports."
            )

        # ----------------------------------------------------
        # GREETING
        # ----------------------------------------------------

        elif intent == "greeting":

            reply = (
                "Hello! I am your AI shopping assistant. "
                "I can check real-time stock, prices, and "
                "warranties, or help track your orders. "
                "How can I help?"
            )

        # ----------------------------------------------------
        # SHOPPING HELP
        # ----------------------------------------------------

        elif intent == "help_shopping":

            reply = (
                "To shop, browse our catalog or search for "
                "a product. Click 'Add to Cart' and proceed "
                "to checkout when ready!"
            )

        # ----------------------------------------------------
        # PRODUCT INFORMATION
        # ----------------------------------------------------

        elif intent in self.product_intents:

            product_query = self.resolve_product_query(
                english_message,
                conversation_history
            )

            if len(product_query) < 2:

                reply = (
                    "Which specific product are you asking about?"
                )

            else:

                am_flag = "|AM" if am else ""

                # Django handles real product data.
                return (
                    f"[SEARCH:{intent}:{product_query}{am_flag}]"
                )

        # ----------------------------------------------------
        # RECOMMENDATIONS
        # ----------------------------------------------------

        elif intent == "product_recommendation":

            reply = (
                "Tell me what you're looking for — your budget, "
                "intended use, or preferred brand — and I'll "
                "help you find suitable products."
            )

        # ----------------------------------------------------
        # ORDER TRACKING
        # ----------------------------------------------------

        elif intent == "track_order":

            if not user_id:

                reply = (
                    "For your privacy, please log in so I can "
                    "securely check your order status."
                )

            elif not recent_orders:

                reply = (
                    "I checked your account, but you don't "
                    "have any recent orders."
                )

            else:

                reply = "Here are your recent orders:\n"

                for order in recent_orders:

                    order_id = str(
                        order.get("id", "")
                    )

                    status = str(
                        order.get("status", "Unknown")
                    )

                    reply += (
                        f"- Order #{order_id[:8].upper()}: "
                        f"{status.upper()}\n"
                    )

        # ----------------------------------------------------
        # ACCOUNT ISSUES
        # ----------------------------------------------------

        elif intent in [
            "blocked_account",
            "account_issue",
        ]:

            if is_blocked:

                reply = self.get_blocked_account_reply(
                    block_reason,
                    blocked_at,
                    False
                )

            else:

                reply = (
                    "For login issues, try resetting your password. "
                    "If your account is blocked, check the block "
                    "reason or submit an appeal."
                )

        # ----------------------------------------------------
        # RETURNS
        # ----------------------------------------------------

        elif intent == "return_policy":

            reply = (
                "You can request a return within the allowed "
                "timeframe. Please go to your Orders page to "
                "initiate a refund."
            )

        # ----------------------------------------------------
        # REFUND STATUS
        # ----------------------------------------------------

        elif intent == "refund_status":

            if not user_id:

                reply = (
                    "Please log in to check your refund status."
                )

            else:

                reply = (
                    "You can view your refund status on the Orders "
                    "page. For more detailed assistance, contact "
                    "our support team."
                )

        # ----------------------------------------------------
        # ORDER CHANGES
        # ----------------------------------------------------

        elif intent == "order_change":

            if is_blocked:

                reply = (
                    "Your account is blocked. Please appeal the "
                    "block before modifying orders."
                )

            elif not user_id:

                reply = (
                    "Please log in so I can help you modify "
                    "your order."
                )

            else:

                reply = (
                    "You can modify your order from the Orders "
                    "page before it ships. If it has already "
                    "shipped, you may need to request a return."
                )

        # ----------------------------------------------------
        # ORDER HISTORY
        # ----------------------------------------------------

        elif intent == "order_history":

            if not user_id:

                reply = (
                    "Please log in to view your order history."
                )

            else:

                reply = (
                    "You can view all your past orders "
                    "on the Orders page."
                )

        # ----------------------------------------------------
        # PAYMENT
        # ----------------------------------------------------

        elif intent == "payment_issue":

            reply = (
                "If your payment failed, please check your card "
                "details or try another payment method. If money "
                "was deducted but the order failed, contact "
                "support with your transaction reference."
            )

        # ----------------------------------------------------
        # DELIVERY
        # ----------------------------------------------------

        elif intent == "shipping_delivery":

            reply = (
                "Delivery times depend on your location. You can "
                "check delivery fees and estimated times at "
                "checkout after entering your address."
            )

        # ----------------------------------------------------
        # COMPLAINTS
        # ----------------------------------------------------

        elif intent == "complaint_feedback":

            reply = (
                "I'm sorry to hear about your experience. Please "
                "describe the issue and I'll help resolve it, "
                "or you can request assistance from a human agent."
            )

        # ----------------------------------------------------
        # DISCOUNTS
        # ----------------------------------------------------

        elif intent == "discount_promotion":

            reply = (
                "Check the product page for any active discounts. "
                "Promo codes can be applied at checkout."
            )

        # ----------------------------------------------------
        # HUMAN SUPPORT
        # ----------------------------------------------------

        elif intent == "human_agent":

            reply = (
                "I'll help you contact our human support team. "
                "Please use the customer support option on "
                "your account."
            )

        # ----------------------------------------------------
        # CONTACT
        # ----------------------------------------------------

        elif intent == "contact_info":

            reply = (
                "You can reach us at support@aistore.local "
                "or visit the Contact page for store information."
            )

        # ----------------------------------------------------
        # LANGUAGE RESPONSE
        # ----------------------------------------------------

        if am:
            return translate_to_amharic(reply)

        return reply


# ============================================================
# CHAT REQUEST / RESPONSE MODELS
# ============================================================

class ChatRequest(BaseModel):

    message: str

    user_id: str | None = None

    recent_orders: list[dict] | None = None

    is_blocked: bool = False

    block_reason: str | None = None

    blocked_at: str | None = None

    conversation_history: list[dict] | None = None


class ChatResponse(BaseModel):
    reply: str


# ============================================================
# CHAT ENDPOINT
# ============================================================

@app.post(
    "/api/v1/chat",
    response_model=ChatResponse
)
def chat(request: ChatRequest):

    assistant = _get_assistant()

    reply_text = assistant.process_message(

        message=request.message,

        user_id=request.user_id,

        recent_orders=request.recent_orders,

        is_blocked=request.is_blocked,

        block_reason=request.block_reason or "",

        blocked_at=request.blocked_at,

        conversation_history=(
            request.conversation_history or []
        ),
    )

    return ChatResponse(
        reply=reply_text
    )


# ============================================================
# RECOMMENDER SYSTEM
# ============================================================

def get_rating(product):

    rating_data = product.get("average_rating", {})

    if isinstance(rating_data, dict):
        value = rating_data.get("average", 0)
    else:
        value = rating_data or 0

    try:
        return float(value)
    except (TypeError, ValueError):
        return 0.0


def _fetch_products_cached():
    """Fetch product list from Django, cached for 60s."""
    now = time.time()
    if _products_cache["data"] and (now - _products_cache["ts"]) < _PRODUCTS_CACHE_TTL:
        return _products_cache["data"]

    raw = fetch_data("products/?page_size=1000")

    if isinstance(raw, dict):
        products = raw.get("results", [])
    elif isinstance(raw, list):
        products = raw
    else:
        products = []

    _products_cache["data"] = products
    _products_cache["ts"] = now
    return products


def _get_user_signals(user_id: str):
    """Return (purchases, views, searches, order_pairs).

    `order_pairs` is a list of sets, each containing product ids
    bought together in a single order — used for co-purchase affinity.
    Searches come from ai/user-data/ if the Django endpoint provides
    them; otherwise an empty list is used.
    """
    user_data = fetch_data(f"ai/user-data/?user_id={user_id}")

    if not isinstance(user_data, dict):
        return [], [], [], []

    purchases = [str(pid) for pid in user_data.get("purchases", []) if pid]
    views = [str(pid) for pid in user_data.get("views", []) if pid]
    searches = [str(s).strip().lower() for s in user_data.get("searches", []) if s]

    # Co-purchase groups: optional list of orders, each a list of product ids.
    order_pairs = []
    for grp in user_data.get("orders", []) or []:
        if isinstance(grp, list):
            ids = [str(p) for p in grp if p]
            if len(ids) >= 2:
                order_pairs.append(set(ids))

    return purchases, views, searches, order_pairs


def get_preference_recommendations(user_id: str):
    """
    Build up to RECOMMENDATION_LIMIT (5) recommendations using:
      - purchase history  (weight 2.0)
      - view history      (weight 1.0)
      - search keywords   (weight 1.5, matched on soup text)
      - co-purchase pairs (weight 3.0, "buy tea -> bread")
      - rating            (small tie-break prior, never a filler)
    Never pads with unrelated high-rated products.
    """
    now = time.time()
    if user_id:
        cached = _recommendation_cache.get(user_id)
        if cached and (now - cached[0]) < _RECOMMENDATION_CACHE_TTL:
            return cached[1]

    products = _fetch_products_cached()
    if not products:
        return []

    # ---------- Guest / cold-start: top-rated, capped at 5 ----------
    if not user_id:
        out = sorted(products, key=get_rating, reverse=True)[:RECOMMENDATION_LIMIT]
        return out

    purchases, views, searches, order_pairs = _get_user_signals(user_id)

    # No signals at all -> top-rated, capped at 5.
    if not purchases and not views and not searches and not order_pairs:
        out = sorted(products, key=get_rating, reverse=True)[:RECOMMENDATION_LIMIT]
        _recommendation_cache[user_id] = (now, out)
        return out

    df = pd.DataFrame(products)
    if "id" not in df.columns:
        return []

    df["id"] = df["id"].astype(str)

    def build_soup(row):
        category = str(row.get("category", ""))
        brand = str(row.get("brand", ""))
        tags = str(row.get("tags", ""))
        name = str(row.get("name", ""))
        return f"{name} {category} {brand} {tags}"

    df["soup"] = df.apply(build_soup, axis=1)

    try:
        tfidf = TfidfVectorizer(stop_words="english")
        tfidf_matrix = tfidf.fit_transform(df["soup"])
        cosine_sim = cosine_similarity(tfidf_matrix, tfidf_matrix)
    except ValueError:
        out = sorted(products, key=get_rating, reverse=True)[:RECOMMENDATION_LIMIT]
        _recommendation_cache[user_id] = (now, out)
        return out

    indices = pd.Series(df.index, index=df["id"]).drop_duplicates()

    scores = {}
    purchased_set = set(purchases)

    def _bump(target_id, value):
        if target_id in purchased_set:
            return
        scores[target_id] = scores.get(target_id, 0.0) + float(value)

    # 1) Purchases: strong similarity weight 2.0
    for pid in purchases:
        if pid not in indices:
            continue
        idx = indices[pid]
        for i, sim in enumerate(cosine_sim[idx]):
            _bump(df.iloc[i]["id"], float(sim) * 2.0)

    # 2) Views: weight 1.0
    for pid in views:
        if pid not in indices:
            continue
        idx = indices[pid]
        for i, sim in enumerate(cosine_sim[idx]):
            _bump(df.iloc[i]["id"], float(sim) * 1.0)

    # 3) Co-purchase ("buy tea, also bread"): weight 3.0
    for group in order_pairs:
        for pid in group:
            if pid not in indices:
                continue
            idx = indices[pid]
            for i, sim in enumerate(cosine_sim[idx]):
                target_id = df.iloc[i]["id"]
                if target_id in group:
                    continue  # already bought together
                _bump(target_id, float(sim) * 3.0)

    # 4) Search keywords: direct text match weight 1.5
    if searches:
        search_terms = " ".join(searches)
        try:
            search_vec = tfidf.transform([search_terms])
            search_sim = cosine_similarity(search_vec, tfidf_matrix)[0]
            for i, sim in enumerate(search_sim):
                if sim > 0:
                    _bump(df.iloc[i]["id"], float(sim) * 1.5)
        except Exception:
            pass

    # 5) Small rating prior — only nudges ties, never adds products
    rating_prior = {
        row["id"]: get_rating(row) * 0.05
        for _, row in df.iterrows()
    }
    for tid in list(scores.keys()):
        scores[tid] += rating_prior.get(tid, 0.0)

    # Rank, take top N (no padding).
    sorted_items = sorted(scores.items(), key=lambda x: x[1], reverse=True)
    recommended_ids = [tid for tid, _ in sorted_items[:RECOMMENDATION_LIMIT]]

    products_by_id = {str(p.get("id")): p for p in products}
    result = [products_by_id[pid] for pid in recommended_ids if pid in products_by_id]

    _recommendation_cache[user_id] = (now, result)
    return result


@app.get("/api/v1/recommendations")
def recommendations(
    user_id: str | None = Query(None)
):

    return {
        "recommendations": get_preference_recommendations(
            user_id
        )
    }


# ============================================================
# TRANSLATION API
# ============================================================

class TranslateRequest(BaseModel):

    text: str

    target: str


class TranslateResponse(BaseModel):

    translated_text: str


@app.post(
    "/api/v1/translate",
    response_model=TranslateResponse
)
def translate_endpoint(request: TranslateRequest):

    try:

        if request.target == "am":

            translated = translate_to_amharic(
                request.text
            )

        else:

            translated = translate_to_english(
                request.text
            )

        return TranslateResponse(
            translated_text=translated
        )

    except Exception as e:

        print(f"[Translation API Error] {e}")

        return TranslateResponse(
            translated_text=request.text
        )


# ============================================================
# DEMAND FORECASTING
# ============================================================

@app.get("/api/v1/forecast/demand")
def demand_forecast(
    product_id: str | None = Query(None),
    horizon: int = Query(7, ge=1, le=30)
):

    try:

        sales_history = fetch_sales_history(
            product_id
        )

        if not sales_history:

            return {
                "success": True,
                "count": 0,
                "forecasts": [],
                "message": "No historical sales data found."
            }

        grouped_sales = {}

        for row in sales_history:

            pid = str(row["product_id"])

            if pid not in grouped_sales:

                grouped_sales[pid] = {
                    "product_name": row["product_name"],
                    "sales": []
                }

            grouped_sales[pid]["sales"].append({

                "date": row["date"],

                "quantity_sold": row["quantity_sold"]

            })

        forecasts = []

        for pid, product_data in grouped_sales.items():

            prediction = forecast_product_demand(

                sales_history=product_data["sales"],

                horizon=horizon

            )

            forecasts.append({

                "product_id": pid,

                "product_name": product_data["product_name"],

                **prediction

            })

        return {

            "success": True,

            "count": len(forecasts),

            "forecasts": forecasts

        }

    except Exception as e:

        print(f"[AI Forecast Error] {e}")

        raise HTTPException(

            status_code=502,

            detail=str(e)

        )


# ============================================================
# DEMAND FORECAST EVALUATION
# ============================================================

@app.get("/api/v1/forecast/evaluation")
def demand_forecast_evaluation(
    product_id: str | None = Query(None),
    horizon: int = Query(7, ge=1, le=30)
):

    try:

        sales_history = fetch_sales_history(
            product_id
        )

        if not sales_history:

            return {

                "success": True,

                "count": 0,

                "evaluated_products": 0,

                "products": [],

                "message": "No historical sales data available."

            }

        grouped_sales = {}

        for row in sales_history:

            pid = str(row["product_id"])

            if pid not in grouped_sales:

                grouped_sales[pid] = {

                    "product_name": row["product_name"],

                    "sales": []

                }

            grouped_sales[pid]["sales"].append({

                "date": row["date"],

                "quantity_sold": row["quantity_sold"]

            })

        evaluation_results = []

        for pid, product_data in grouped_sales.items():

            evaluation = evaluate_product_demand(

                sales_history=product_data["sales"],

                horizon=horizon

            )

            evaluation_results.append({

                "product_id": pid,

                "product_name": product_data["product_name"],

                **evaluation

            })

        successful = [

            item

            for item in evaluation_results

            if item.get("success")

        ]

        metric_names = [

            "mae",

            "rmse",

            "mape",

            "wape",

            "smape",

            "forecast_bias",

            "bias_percentage"

        ]

        macro_average_metrics = {}

        for metric in metric_names:

            values = [

                item["metrics"][metric]

                for item in successful

                if item.get("metrics", {}).get(metric) is not None

            ]

            macro_average_metrics[metric] = (

                round(float(np.mean(values)), 4)

                if values

                else None

            )

        return {

            "success": True,

            "evaluation_method": "rolling_origin_backtesting",

            "forecast_horizon": horizon,

            "count": len(evaluation_results),

            "evaluated_products": len(successful),

            "insufficient_data_products": (

                len(evaluation_results) - len(successful)

            ),

            "macro_average_metrics": macro_average_metrics,

            "products": evaluation_results

        }

    except Exception as e:

        print(f"[AI Evaluation Error] {e}")

        raise HTTPException(

            status_code=502,

            detail=str(e)

        )


# ============================================================
# INVENTORY DATA
# ============================================================

@app.get("/api/v1/inventory/data")
def inventory_data():

    try:

        inventory = fetch_inventory_data()

        return {

            "success": True,

            "count": len(inventory),

            "inventory": inventory

        }

    except Exception as e:

        print(f"[AI Inventory Error] {e}")

        raise HTTPException(

            status_code=502,

            detail=str(e)

        )


# ============================================================
# HEALTH CHECK
# ============================================================

@app.get("/health")
def health():

    return {

        "status": "ok",

        "model": "loaded" if _assistant is not None else "loading"

    }