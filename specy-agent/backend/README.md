# Specy Agent backend

## Run locally

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Set GEMINI_API_KEY in .env
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

The service uses a persistent SQLite vector index (`specy_rag.sqlite3` next to
`main.py` by default). Set `SPECY_RAG_DB` to move it. Gemini embedding access is
required for ingestion and semantic retrieval; `/health` reports indexed count
and model configuration.

## SpecLane integration

Index requirements, test cases, plans, defects, or execution records using
`POST /documents`. Send the body as JSON:

```json
{
  "documents": [
    {
      "id": "requirement-123",
      "title": "Checkout requires a valid payment method",
      "source_type": "Requirement",
      "project_id": "speclane-project-1",
      "content": "A customer must provide a valid payment method before placing an order.",
      "metadata": {"status": "approved"}
    }
  ]
}
```

Use stable source record IDs. Re-sending an ID updates its content and embedding.
To replace all indexed records for one project atomically, set
`"replace_project": true` and include documents that all have the same
`project_id`. The ingestion limit is 100 documents per request. Use
`GET /documents?project_id=...` to inspect indexed metadata and
`DELETE /documents/{id}` to remove one record.

Then call `POST /chat` with `{"message":"...", "workspace_context":{"project_id":"speclane-project-1"}}`.
The service retrieves up to six semantically similar records from that project
plus records without a project ID, supplies those passages to Gemini, and
returns their IDs, titles, types, and similarity scores in `sources`. If the
SpecLane service already performs retrieval, it may instead pass
`retrieved_context` and `retrieved_sources`; those supplied passages take
precedence over the local index.

## API

- `GET /health`: service, API key configuration, model, and index count
- `POST /chat`: generate a grounded QA response, retrieving local evidence as needed
- `POST /documents`: embed and upsert project knowledge-base documents
- `GET /documents`: list indexed document metadata
- `DELETE /documents/{id}`: delete an indexed document
- `POST /embed`: generate 768-dimensional Gemini embeddings for integration use

Configure `GEMINI_API_KEY`, optional `GEMINI_MODEL` (default
`gemini-2.5-flash`), `SPECY_RAG_DB`, and frontend `VITE_SPECY_API_URL`.
