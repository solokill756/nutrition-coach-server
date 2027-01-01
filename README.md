# Nutrition Coach Server (NestJS + Ollama)

## 1) Prerequisites

- Node.js 20+
- Ollama installed
- Model pulled: llama3:8b

## 2) Ollama setup

1. Start Ollama service

- ollama serve

1. Pull model

- ollama pull llama3:8b

1. Test model quickly

- ollama run llama3:8b "hello"

## 3) Server setup

1. Go to server folder

- cd nutrition-coach-server

1. Create env file

- copy .env.example .env

1. Install deps (if not installed)

- npm install

1. Start dev server

- npm run start:dev

## 4) Build and run

- npm run build
- npm run start

## 5) API

### Swagger

- UI: http://localhost:3001/docs — raw spec: http://localhost:3001/docs-json
- Log in with POST /auth/login (or /admin/auth/login), copy `accessToken` into **Authorize**; it is kept across reloads.
- On unless `NODE_ENV=production`; the Docker image sets that, so add `SWAGGER_ENABLED=true` to `.env` to see it there (or `false` to hide it anywhere).
- Body and query schemas come from the DTOs' class-validator decorators, so no `@ApiProperty` is needed. Add one only to override what is generated.

### Health

- GET /health

### Coach chat

- POST /coach/chat
- Body example:

{
  "question": "Toi bi tang huyet ap, nen an gi de giam sodium?",
  "profile": {
    "age": 27,
    "conditions": ["hypertension"],
    "allergies": ["peanut"],
    "goal": "giam huyet ap"
  }
}

## 6) Notes

- The server retrieves evidence from JSONL files under ../nutrition-rag-data/data.
- If Ollama is unavailable, the server returns a safe fallback summary with evidence IDs.
- For condition-specific nutrition targets, see [Condition nutrient defaults](docs/condition-nutrient-rules.md).

## 7) Push Notification Environment

FCM sends use Firebase Admin credentials.

- `FIREBASE_SERVICE_ACCOUNT_PATH`: path to a Firebase service account JSON file.
- `FIREBASE_SERVICE_ACCOUNT_JSON`: raw service account JSON for hosted environments.
- `NOTIFICATIONS_SCHEDULER_ENABLED`: set to `true` to run daily reminder sends every minute.

Use only one Firebase credential option. Keep scheduler disabled until device token registration and admin broadcast are verified.

## 8) RAG knowledge base

Admins build the RAG knowledge base from the admin API (`/admin/rag/...`): add a web page URL or upload a PDF
(max 50 MB). A background worker converts it with Docling, transcribes informative images with Gemini, splits it
into chunks, tags each chunk with Jev (TypeSafe), with Gemini as fallback, embeds it with `bge-m3` on Ollama, and
stores it in `rag_chunks` / `rag_embeddings`. Retrieval picks up every change without a restart.

Recipes and fridge plans use these documents only when `RAG_REFERENCES_ENABLED=true` (default: off).

### Setup

1. Pull the embedding model (RAG uses `bge-m3`, 1024 dims; food search keeps `nomic-embed-text`):

   ```
   ollama pull bge-m3
   ```

   Ollama hosts both models, and the ingest worker shares the machine with user traffic. Run Ollama with:

   ```
   OLLAMA_MAX_LOADED_MODELS=2
   OLLAMA_NUM_PARALLEL=1
   ```

2. Start docling-serve (pinned image, 4 GB memory limit, one worker) on port 5001:

   ```
   docker compose -f docker-compose.rag.yml up -d
   ```

   The compose file sets `DOCLING_SERVE_MAX_DOCUMENT_TIMEOUT` and `DOCLING_SERVE_MAX_SYNC_WAIT` to `3500` seconds.
   Keep both at or below `DOCLING_TIMEOUT_MS / 1000` (default 3600). docling-serve does not cancel a conversion the
   API server gave up on, so with one worker a higher server cap lets an abandoned conversion block the next job.

   The API downloads public HTTP(S) PDF and HTML sources before uploading their bytes to Docling. Downloads are
   limited to 50 MiB, 60 seconds and five redirects. The API checks the destination addresses on every request.
   Compose publishes Docling on loopback for an API running on the host. For an independently deployed Docling,
   restrict access to the API server and keep `DOCLING_SERVE_ENABLE_REMOTE_SERVICES=false`.

3. If the database still has the old `rag_embeddings` table with `vector(768)`, the server logs
   `rag_embeddings.embedding has dimension 768 but RAG_EMBEDDING_DIM=1024` at startup. Drop the table and restart
   the server, which recreates it as `vector(1024)`. The old embeddings are not needed, because the old corpus was
   discarded:

   ```
   psql -h <host> -p <port> -U <user> -d <db> -f scripts/sql/rag-reset-embeddings-1024.sql
   ```

   **This script is destructive.** It drops `rag_embeddings`, which deletes every RAG embedding row. Run it only once,
   when the log above shows the old 768 dimension, and before you ingest documents. If you run it after ingesting,
   every chunk loses vector search, and re-ingesting does not bring back unchanged chunks (their embedding is kept,
   not rebuilt): you would have to delete and re-add each document. The script assumes the `public` schema. If
   `POSTGRES_SCHEMA` is something else, change `public.rag_embeddings` in the script first.

   Migrating an old database: legacy `rag_chunks` rows from the old corpus have no `rag_documents` row
   (`chunk_key IS NULL`). Retrieval still serves them, but the admin pages cannot see or edit them. Delete them once:

   ```sql
   DELETE FROM public.rag_chunks c
   WHERE c.chunk_key IS NULL
     AND NOT EXISTS (SELECT 1 FROM public.rag_documents d WHERE d.id = c.doc_id);
   ```

   Their `rag_embeddings` rows are deleted with them (`ON DELETE CASCADE`).

4. Create a new Jev (TypeSafe) API key for this deployment and put it in `TYPESAFE_API_KEY`. Never reuse a key that
   has been shared or committed. Without a key, tagging falls back to Gemini (through `LLM_PROVIDER`).

5. Add the new `.env` variables (see `.env.example`):

   | Variable | Default | Purpose |
   |---|---|---|
   | `RAG_EMBEDDING_MODEL` | `bge-m3` | Ollama model for RAG chunks and RAG queries, and the `model` label on `rag_embeddings` rows. Set it explicitly; `POSTGRES_EMBEDDING_MODEL` is not used for RAG |
   | `RAG_EMBEDDING_DIM` | `1024` | Must match `rag_embeddings.embedding` |
   | `FOOD_EMBEDDING_MODEL` | `nomic-embed-text` | Food semantic search model (unchanged) |
   | `DOCLING_URL` | `http://localhost:5001` | Use `http://docling:5001` when the API runs on the Compose network |
   | `DOCLING_TIMEOUT_MS` | `3600000` | Deadline for one document conversion. Keep the compose `DOCLING_SERVE_MAX_DOCUMENT_TIMEOUT` (seconds) at or below this value / 1000 |
   | `RAG_STORAGE_DIR` | `./storage/rag` | Uploaded PDFs and extracted images |
   | `TYPESAFE_API_KEY` | (empty) | Jev key for chunk tagging |
   | `TYPESAFE_API_URL` | `https://api.typesafe.ai/v1` | Jev API |
   | `JEV_MODEL` | `jev-latest` | Jev model |
   | `RAG_TAGGER` | `jev` | `jev` (Gemini fallback) or `gemini` |
   | `RAG_TAG_THRESHOLD` | `0.5` | Minimum Jev probability to keep a tag |
   | `GEMINI_VISION_MODEL` | (empty = `GEMINI_MODEL`) | Model for image transcription |
   | `RAG_INGEST_POLL_MS` | `5000` | Worker poll interval |
   | `RAG_INGEST_WORKER_ENABLED` | `true` | Set `false` to stop picking up jobs |
   | `RAG_MAX_PDF_PAGES` | `300` | PDFs with more pages fail with a clear error. Docling converts at most this + 1 pages, so an over-limit PDF fails fast |
   | `RAG_INGEST_EMBED_BATCH_SIZE` | `1` | Texts per Ollama embedding request while ingesting (sent one after another). Small batches let user queries slip in between |
   | `RAG_QUERY_EMBED_TIMEOUT_MS` | `3000` | Max wait for a retrieval query embedding. Past it, that request uses BM25 only |

6. When the server runs in Docker, start Docling with Compose first. Join the API container to the
   `nutrition-coach-rag` network and set `DOCLING_URL=http://docling:5001`. Mount `RAG_STORAGE_DIR` as a volume
   to persist source PDFs and extracted images.

   ```
   docker run ... --network nutrition-coach-rag -e DOCLING_URL=http://docling:5001 \
     -e RAG_STORAGE_DIR=/data/rag -v rag-storage:/data/rag nutrition-coach-server
   ```

### Verify end to end

Log in as an admin and keep the token:

```
curl -s -X POST localhost:3001/admin/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"<admin email>","password":"<password>"}'
# TOKEN = data.accessToken
```

1. Add a web page and poll until `status` is `ready` and `chunkCount > 0`:

   ```
   curl -s -X POST localhost:3001/admin/rag/documents/url -H "Authorization: Bearer $TOKEN" \
     -H 'Content-Type: application/json' \
     -d '{"url":"https://www.who.int/news-room/fact-sheets/detail/healthy-diet"}'
   curl -s localhost:3001/admin/rag/documents/<id> -H "Authorization: Bearer $TOKEN"
   ```

2. Upload a PDF with tables and an infographic, then poll it the same way:

   ```
   curl -s -X POST localhost:3001/admin/rag/documents/upload -H "Authorization: Bearer $TOKEN" \
     -F 'file=@guide.pdf;type=application/pdf'
   ```

3. Check the chunks against the PDF. Table rows must match the PDF exactly. Image chunks must carry the numbers
   from the image, and logos must not create chunks:

   ```
   curl -s "localhost:3001/admin/rag/documents/<id>/chunks?blockKind=table" -H "Authorization: Bearer $TOKEN"
   curl -s "localhost:3001/admin/rag/documents/<id>/chunks?blockKind=image" -H "Authorization: Bearer $TOKEN"
   curl -s localhost:3001/admin/rag/chunks/<chunkId>/image -H "Authorization: Bearer $TOKEN" -o image.png
   ```

4. Edit a chunk, then search for a word from the new content without restarting the server:

   ```
   curl -s -X PATCH localhost:3001/admin/rag/chunks/<chunkId> -H "Authorization: Bearer $TOKEN" \
     -H 'Content-Type: application/json' -d '{"content":"..."}'
   curl -s "localhost:3001/rag/evaluate?q=<word>&mode=bm25-only" -H "Authorization: Bearer $TOKEN"
   ```

   Re-ingest the document (`POST /admin/rag/documents/<id>/reingest`): the edited chunk keeps its content.
   Disable a chunk with `{"isActive":false}`: `/rag/evaluate` stops returning it.

5. Restart the server on an empty knowledge base: it must start normally and retrieval returns no results.

## 9) Food table

The basic foods come from the Japanese food table: 「日本食品標準成分表（八訂）増補2023年から引用」. This project processed
the data (chosen columns, traces as 0, fibre that was not measured as 0, sugars added up, shortened names), and the Vietnamese names are
our own translation; neither is the work of the Japanese government. An app that shows these foods has to say both. The
API gives their `source` as `MEXT:` and the number in the table.

After `npm run build`, both commands name the database, and only count until `--apply` is added:

```bash
npm run db:import-mext-foods              # adds the foods, or brings them in line with the file
npm run db:hide-usda-foods                # hides the foods once imported from USDA; --undo shows them again
```

The import also replaces what an admin changed in a MEXT food. The run without `--apply` says how many such foods there are.

`src/meal-planning/mext-foods/data.json` is made by `scripts/mext-foods/convert.py` from the three workbooks of
www.mext.go.jp that it names, and the names in `scripts/mext-foods/names.tsv`.

The next-meal suggestions take their food from a short list of generic shop foods,
`src/meal-suggestion/shop-items/shop-items.ts`. After `npm run build`, this command puts the list into the food table. It
names the database, and only counts until `--apply` is added:

```bash
npm run db:import-shop-foods              # adds, changes and hides the shop foods
```

Run it again whenever the list changes, and before opening `MEAL_SUGGESTION_ACCESS`. That setting says who gets
suggestions: `off` (also when unset), `all`, or user ids separated by commas. A shop food that left the list is
hidden, not deleted, because diaries still point to it; an empty list is refused. Only foods whose `source` begins with
`SHOP:` are touched. The import overwrites what an admin changed in these foods and shows a listed food again that an admin
hid; to remove one for good, take it out of the file. All their figures come from the Japanese food table above, none from
product labels, so an app that shows these foods has to name that source too.

Before and after a release:

- Run the import again after every change of the list or of how its rows are made; without it the old rows stay. While
  access is on and there are no shop foods, the log has `[MEAL-SUGGESTION] reason=no_shop_foods`, once for each start.
- The import makes 55 more foods visible in everybody's food search, also of people without suggestions. Recipes do not
  match their ingredients to them.
- Code from before the suggestions deletes an account without clearing `"MealSuggestion"`. After a rollback to it, clear
  the rows of each person who deletes their account by hand: `DELETE FROM "MealSuggestion" WHERE "UserId" = <id>;`
