"""
VIT Lost & Found - AI Semantic Matching Microservice
Uses IBM watsonx.ai (Granite model) to semantically compare lost/found item
reports instead of relying on plain keyword overlap.

This service is called by the frontend (index.html/app.js) instead of the
frontend calling any AI API directly. The watsonx API key stays server-side,
loaded from an environment variable, and is never exposed to the browser.
"""

import os
import time
import json
import requests
from flask import Flask, request, jsonify
from flask_cors import CORS

app = Flask(__name__)
CORS(app)  # allow requests from your frontend origin

# ===== CONFIG (all loaded from environment variables — never hardcoded) =====
WATSONX_API_KEY   = os.environ.get("WATSONX_API_KEY", "")
WATSONX_PROJECT_ID = os.environ.get("WATSONX_PROJECT_ID", "")
WATSONX_URL       = os.environ.get("WATSONX_URL", "https://au-syd.ml.cloud.ibm.com")
WATSONX_MODEL_ID  = os.environ.get("WATSONX_MODEL_ID", "ibm/granite-3-3-8b-instruct")
IAM_TOKEN_URL     = "https://iam.cloud.ibm.com/identity/token"

# Simple in-memory token cache (IAM tokens are valid for ~1 hour)
_token_cache = {"token": None, "expires_at": 0}


def get_iam_token():
    """Exchange the IBM Cloud API key for a short-lived IAM bearer token."""
    now = time.time()
    if _token_cache["token"] and now < _token_cache["expires_at"] - 60:
        return _token_cache["token"]

    resp = requests.post(
        IAM_TOKEN_URL,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        data={
            "grant_type": "urn:ibm:params:oauth:grant-type:apikey",
            "apikey": WATSONX_API_KEY,
        },
        timeout=15,
    )
    resp.raise_for_status()
    data = resp.json()
    _token_cache["token"] = data["access_token"]
    _token_cache["expires_at"] = now + data.get("expires_in", 3600)
    return _token_cache["token"]


def ai_score_pair(new_item, candidate):
    """
    Ask the Granite model to compare one new item report against one
    existing candidate report, returning a 0-100 match score and a short
    plain-language reason.
    """
    prompt = f"""You are a campus lost-and-found matching assistant. Compare these two item reports and decide how likely they refer to the SAME physical item.

Report A ({new_item.get('type')}): "{new_item.get('name')}" - "{new_item.get('description')}" - Location: "{new_item.get('location')}"
Report B ({candidate.get('type')}): "{candidate.get('name')}" - "{candidate.get('description')}" - Location: "{candidate.get('location')}"

Consider synonyms (e.g. "mobile" = "phone"), brand/color/model details, and how close the two locations are on a college campus.

Respond with ONLY a JSON object, no other text:
{{"score": <integer 0-100>, "reason": "<one short sentence>"}}"""

    token = get_iam_token()
    resp = requests.post(
        f"{WATSONX_URL}/ml/v1/text/chat?version=2023-05-29",
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
        },
        json={
            "model_id": WATSONX_MODEL_ID,
            "project_id": WATSONX_PROJECT_ID,
            "messages": [{"role": "user", "content": prompt}],
            "max_tokens": 150,
            "temperature": 0.2,
        },
        timeout=30,
    )
    resp.raise_for_status()
    data = resp.json()
    text = data["choices"][0]["message"]["content"].strip()
    clean = text.replace("```json", "").replace("```", "").strip()
    try:
        parsed = json.loads(clean)
        return {
            "score": max(0, min(100, int(parsed.get("score", 0)))),
            "reason": parsed.get("reason", ""),
        }
    except (json.JSONDecodeError, ValueError, TypeError):
        return {"score": 0, "reason": ""}


@app.route("/health", methods=["GET"])
def health():
    return jsonify({"status": "ok", "model": WATSONX_MODEL_ID})


@app.route("/api/match", methods=["POST"])
def match():
    """
    Request body:
    {
      "new_item": {"name":..., "description":..., "location":..., "type": "lost"|"found"},
      "candidates": [{"id":..., "name":..., "description":..., "location":..., "type":...}, ...]
    }

    Response:
    { "matches": [ {"id":..., "score": 0-100, "reason": "..."}, ... ] }
    (sorted by score, descending, score >= 40 only)
    """
    body = request.get_json(force=True, silent=True) or {}
    new_item = body.get("new_item")
    candidates = body.get("candidates", [])

    if not new_item:
        return jsonify({"error": "new_item is required"}), 400
    if not candidates:
        return jsonify({"matches": []})

    # Only compare against opposite-type, unresolved candidates; cap to
    # keep latency/cost predictable.
    filtered = [
        c for c in candidates
        if c.get("type") != new_item.get("type") and c.get("status") != "resolved"
    ][:10]

    results = []
    for c in filtered:
        try:
            scored = ai_score_pair(new_item, c)
        except requests.RequestException as e:
            scored = {"score": 0, "reason": ""}
            app.logger.error(f"watsonx call failed for candidate {c.get('id')}: {e}")
        if scored["score"] >= 40:
            results.append({
                "id": c.get("id"),
                "score": scored["score"],
                "reason": scored["reason"],
            })

    results.sort(key=lambda r: r["score"], reverse=True)
    return jsonify({"matches": results[:3]})


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8080))
    app.run(host="0.0.0.0", port=port)
