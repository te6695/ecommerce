import os
import requests
import pandas as pd
import numpy as np
from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

load_dotenv()

app = FastAPI(title="Hybrid Recommendation Engine")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

BACKEND_URL = os.getenv("BACKEND_URL", "http://localhost:8000")

def fetch_data(endpoint):
    try:
        res = requests.get(f"{BACKEND_URL}/api/store/{endpoint}", timeout=10)
        res.raise_for_status()
        return res.json()
    except Exception as e:
        print(f"[AI] Error fetching {endpoint}: {e}")
        return []

def get_hybrid_recommendations(user_id: str):
    # 1. Fetch Data
    products = fetch_data("products/?page_size=1000").get("results", [])
    if not products:
        return []

    # If no user, return Top Rated
    if not user_id:
        return sorted(products, key=lambda x: x.get("average_rating", {}).get("average", 0), reverse=True)[:8]

    user_data = fetch_data(f"ai/user-data/?user_id={user_id}")
    purchases = user_data.get("purchases", [])
    views = user_data.get("views", [])

    # 2. If brand new user (no history) → Top Rated
    if not purchases and not views:
        return sorted(products, key=lambda x: x.get("average_rating", {}).get("average", 0), reverse=True)[:8]

    df_products = pd.DataFrame(products)
    df_products["id"] = df_products["id"].astype(str)
    
    # Map IDs to indices
    indices = pd.Series(df_products.index, index=df_products["id"]).drop_duplicates()

    # ---------------------------------------------------------
    # A. CONTENT-BASED FILTERING (TF-IDF)
    # Based on product attributes: name, category, tags
    # ---------------------------------------------------------
    df_products["soup"] = (
        df_products["name"].fillna("") + " " +
        df_products["category"].fillna("") + " " +
        df_products["tags"].fillna("")
    )
    tfidf = TfidfVectorizer(stop_words="english")
    tfidf_matrix = tfidf.fit_transform(df_products["soup"])
    content_sim = cosine_similarity(tfidf_matrix, tfidf_matrix)

  
    all_orders = fetch_data("orders/by-user/?all=true") # We need all orders for CF
    
    user_history = list(set(purchases + views))
    
    # ---------------------------------------------------------
    # C. SCORING AND MERGING (The Hybrid Approach)
    # ---------------------------------------------------------
    scores = {}
    
    for pid in user_history:
        if pid not in indices: continue
        idx = indices[pid]
        
        # Get content similarity scores
        for i, score in enumerate(content_sim[idx]):
            target_pid = df_products.iloc[i]["id"]
            
            # Weighting: 
            # Purchases are worth 2x more than views
            weight = 2.0 if pid in purchases else 1.0
            
            if target_pid not in scores:
                scores[target_pid] = 0
            scores[target_pid] += (score * weight)

    # Remove items the user already bought
    for pid in purchases:
        if pid in scores:
            del scores[pid]

    # Sort by highest score
    sorted_items = sorted(scores.items(), key=lambda x: x[1], reverse=True)
    recommended_ids = [item[0] for item in sorted_items[:8]]

    # If we still have empty slots, fill with top-rated items
    if len(recommended_ids) < 8:
        top_rated = sorted(products, key=lambda x: x.get("average_rating", {}).get("average", 0), reverse=True)
        for p in top_rated:
            if p["id"] not in recommended_ids and p["id"] not in purchases:
                recommended_ids.append(p["id"])
            if len(recommended_ids) >= 8:
                break

    # Return the full product objects for the frontend
    return [p for p in products if p["id"] in recommended_ids]


@app.get("/api/v1/recommendations")
def recommendations(user_id: str = Query(None)):
    return {"recommendations": get_hybrid_recommendations(user_id)}