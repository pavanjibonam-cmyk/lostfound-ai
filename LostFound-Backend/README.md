# Lost & Found — AI Matching Service (IBM watsonx.ai)

Backend microservice that adds AI-powered semantic matching to the VIT Lost & Found web app, using **IBM watsonx.ai** (Granite model) deployed on **IBM Cloud Code Engine**.

Replaces the old keyword-only matcher: instead of requiring exact word overlap, the Granite model compares item descriptions, brands, colors, and campus locations to judge whether a "lost" report and a "found" report likely refer to the same item.

## Why a separate backend?

The AI API key must never be exposed in frontend JavaScript (anyone could open dev tools and steal it). This Flask service keeps the key server-side and exposes one safe endpoint (`/api/match`) for the frontend to call.

## Local setup

```bash
cp .env.example .env
# edit .env and fill in your real WATSONX_API_KEY

pip install -r requirements.txt
python app.py
# service runs on http://localhost:8080
```

Test it:
```bash
curl -X POST http://localhost:8080/api/match \
  -H "Content-Type: application/json" \
  -d '{
    "new_item": {"name":"Black Wallet","description":"Leather wallet with college ID","location":"Main Gate","type":"found"},
    "candidates": [{"id":"1","name":"Wallet lost","description":"Lost my black leather wallet near gate","location":"Near Main Gate","type":"lost","status":"open"}]
  }'
```

## Deploy to IBM Cloud Code Engine

1. Install the IBM Cloud CLI and Code Engine plugin:
   ```bash
   curl -fsSL https://clis.cloud.ibm.com/install/linux | sh
   ibmcloud plugin install code-engine
   ```

2. Log in and target your region:
   ```bash
   ibmcloud login --apikey YOUR_IBM_CLOUD_API_KEY
   ibmcloud target -r au-syd
   ```

3. Create a Code Engine project:
   ```bash
   ibmcloud ce project create --name lostfound-ai-project
   ibmcloud ce project select --name lostfound-ai-project
   ```

4. Deploy directly from source (Code Engine builds the Dockerfile for you):
   ```bash
   ibmcloud ce application create \
     --name lostfound-ai-service \
     --build-source . \
     --env WATSONX_API_KEY=YOUR_WATSONX_API_KEY \
     --env WATSONX_PROJECT_ID=ee367bac-793e-4b05-9472-3b73a33e4931 \
     --env WATSONX_URL=https://au-syd.ml.cloud.ibm.com \
     --min-scale 0 --max-scale 2 --cpu 0.5 --memory 1G
   ```

5. Get your live URL:
   ```bash
   ibmcloud ce application get --name lostfound-ai-service
   ```
   Copy the **URL** field — it looks like:
   `https://lostfound-ai-service.xxxxx.au-syd.codeengine.appdomain.cloud`

6. Paste that URL into `app.js` in the main frontend repo, replacing:
   ```js
   const AI_SERVICE_URL = 'https://REPLACE-WITH-YOUR-CODE-ENGINE-URL';
   ```

### Alternative: deploy via the IBM Cloud console (no CLI)
1. Go to **cloud.ibm.com → Catalog → Code Engine**
2. Create a project → Create an application
3. Choose **"Source code"**, connect your GitHub repo for this service
4. Under **Environment variables**, add `WATSONX_API_KEY`, `WATSONX_PROJECT_ID`, `WATSONX_URL` as **Secrets**
5. Deploy — Code Engine builds the Dockerfile automatically and gives you a live URL

## Environment variables

| Variable | Description |
|---|---|
| `WATSONX_API_KEY` | IBM Cloud API key (IAM) — keep secret |
| `WATSONX_PROJECT_ID` | watsonx.ai project ID |
| `WATSONX_URL` | Region endpoint, e.g. `https://au-syd.ml.cloud.ibm.com` |
| `WATSONX_MODEL_ID` | Defaults to `ibm/granite-3-3-8b-instruct` |

## API

**POST `/api/match`**

Request:
```json
{
  "new_item": {"name": "...", "description": "...", "location": "...", "type": "lost"},
  "candidates": [{"id": "...", "name": "...", "description": "...", "location": "...", "type": "found", "status": "open"}]
}
```

Response:
```json
{ "matches": [ {"id": "...", "score": 87, "reason": "Same item type and matching location"} ] }
```

**GET `/health`** — basic liveness check.
