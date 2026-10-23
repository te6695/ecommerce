import os
import requests
import pandas as pd
from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

load_dotenv()

app = FastAPI(title="Preference-Based Recommender")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

BACKEND_URL = os.getenv("BACKEND_URL", "http://localhost:8000")

def fetch_data(endpoint):
    try:
        # Ensure we don't double-slash the URL
        base_url = BACKEND_URL.rstrip("/")
        url = f"{base_url}/api/store/{endpoint}"
        
        res = requests.get(url, timeout=10)
        res.raise_for_status()
        return res.json()
    except Exception as e:
        print(f"[AI] Error fetching {endpoint}: {e}")
        return []

def get_preference_recommendations(user_id: str):
    # 1. Fetch Products
    raw_products = fetch_data("products/?page_size=1000")
    
    # --- FIX: Handle both Paginated Dict and Flat List ---
    if isinstance(raw_products, dict):
        products = raw_products.get("results", [])
    elif isinstance(raw_products, list):
        products = raw_products
    else:
        products = []

    if not products:
        print("[AI] No products found.")
        return []

    # If no user, return Top Rated
    if not user_id:
        return sorted(products, key=lambda x: x.get("average_rating", {}).get("average", 0), reverse=True)[:8]

    # 2. Fetch User History
    user_data = fetch_data(f"ai/user-data/?user_id={user_id}")
    
    # --- FIX: Handle user history just in case ---
    if isinstance(user_data, dict):
        purchases = user_data.get("purchases", [])
        views = user_data.get("views", [])
    else:
        purchases = []
        views = []

    # If brand new user, return Top Rated
    if not purchases and not views:
        return sorted(products, key=lambda x: x.get("average_rating", {}).get("average", 0), reverse=True)[:8]

    # ... (The rest of your code for building the DataFrame stays exactly the same) ...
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