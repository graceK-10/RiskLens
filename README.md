# RiskLens

AI-Powered Risk Intelligence and Governance, Risk & Compliance (GRC) Management Platform.

RiskLens helps organisations understand, identify, assess, document, and manage cybersecurity and operational risks using grounded Retrieval-Augmented Generation (RAG), deterministic risk scoring, human-in-the-loop review workflows, and an append-only audit trail.

## Tech Stack

- **Frontend:** Next.js (App Router), React, TypeScript, Tailwind CSS
- **Backend:** Python, FastAPI, Pydantic v2
- **Database, Auth & Storage:** Supabase (PostgreSQL, `pgvector`, Auth, Storage)
- **AI:** Google Gemini API (`gemini-3.5-flash-lite` & `gemini-embedding-001`)
- **Document Parsing:** PyMuPDF (`fitz`), `python-docx`
- **Testing & CI:** Pytest + HTTPX, Playwright, Ruff, GitHub Actions

## Repository Structure

```text
RiskLensAI/
├── README.md
├── .gitignore
├── docs/                # Architecture notes and phase verification checklists
├── backend/             # FastAPI backend service
│   ├── .env.example
│   ├── alembic/             # Database migrations
│   ├── alembic.ini
│   ├── pyproject.toml
│   ├── app/
│   │   ├── main.py
│   │   ├── api/v1/
│   │   ├── core/
│   │   ├── db/
│   │   └── models/
│   └── tests/
└── frontend/            # Next.js (App Router) + TypeScript + Tailwind CSS UI
    ├── .env.local.example
    ├── package.json
    ├── next.config.ts
    └── src/
        ├── app/
        ├── components/
        ├── lib/
        └── types/
```

## Local Setup (Backend)

### 1. Create and activate the virtual environment

```powershell
cd c:\RiskLensAI\backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```

### 2. Install dependencies

```powershell
pip install -e ".[dev]"
```

### 3. Configure environment variables

Copy `backend/.env.example` to `backend/.env`:

```powershell
Copy-Item .env.example .env
```

### 4. Run database migrations (after setting `DATABASE_URL` in `backend/.env`)

```powershell
.\.venv\Scripts\python.exe -m alembic upgrade head
```

### 5. Run the API server

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- Health check: `http://127.0.0.1:8000/api/v1/health`
- Database health check: `http://127.0.0.1:8000/api/v1/health/db`
- Interactive OpenAPI docs: `http://127.0.0.1:8000/docs`

### 6. Run tests and linter

```powershell
.\.venv\Scripts\python.exe -m pytest tests -v
.\.venv\Scripts\python.exe -m ruff check .
```

> **Windows Application Control note:** If Windows blocks `.venv\Scripts\*.exe` wrappers, run `pip`, `uvicorn`, `pytest`, and `ruff` via `.\.venv\Scripts\python.exe -m ...`.

## Local Setup (Frontend)

### 1. Install dependencies

```powershell
cd c:\RiskLensAI\frontend
npm install
```

### 2. Configure environment variables

Copy `frontend/.env.local.example` to `frontend/.env.local`:

```powershell
Copy-Item .env.local.example .env.local
```

### 3. Run the development server

```powershell
npm run dev
```

Open `http://localhost:3000` in your browser. When the FastAPI backend is running on `http://127.0.0.1:8000`, the status card on the home page displays **Connected**.

### 4. Run lint and production build

```powershell
npm run lint
npm run build
```

> **Windows Application Control note:** `package.json` uses `@next/swc-wasm-nodejs` and `--webpack` so Next.js builds cleanly even when native `@next/swc-win32-x64-msvc` `.node` binaries are blocked by Windows policy.

## Development Roadmap

- [x] **Phase 1: Foundation**
  - [x] 1.1 Initialize Git repository, `.gitignore`, `README.md`, and project structure
  - [x] 1.2 Scaffold FastAPI backend (`/api/v1/health`, config, CORS, Pytest, Ruff)
  - [x] 1.3 Scaffold Next.js + TypeScript + Tailwind frontend and connect to FastAPI
  - [x] 1.4 Configure Supabase PostgreSQL, Alembic migrations, and core tables
  - [x] 1.5 Implement Supabase Auth, FastAPI JWT verification + RBAC, and Dashboard shell
  - [x] 1.6 Verify Phase 1 auth, invalid token rejection, and org isolation
- [x] **Phase 2: Document Management**
  - [x] 2.1 Document, chunk, and embedding (`vector(768)` + HNSW) models & Alembic migration `0002`
  - [x] 2.2 Secure PDF/DOCX/TXT upload, magic-byte validation, Supabase Storage, extraction & chunking API
  - [x] 2.3 Gemini `gemini-embedding-001` embeddings & org-scoped similarity search
  - [x] 2.4 Frontend Document Vault UI (`/documents`)
  - [x] 2.5 Verify Phase 2 end-to-end
- [x] **Phase 3: AI Document Assistant**
  - [x] 3.1 Conversation & message models (`conversations`, `conversation_messages`) and Alembic migration `0003`
  - [x] 3.2 Grounded Gemini RAG service (`gemini-3.5-flash-lite` structured JSON, prompt-injection framing, verified citations)
  - [x] 3.3 Assistant API (`/api/v1/assistant/ask`, `/conversations`) & security tests
  - [x] 3.4 Frontend AI Document Assistant UI (`/assistant`)
  - [x] 3.5 Verify Phase 3 end-to-end
- [x] **Phase 4: Risk Intelligence**
  - [x] 4.1 `identified_risks` & `risk_register` models and Alembic migration `0004` (with RLS)
  - [x] 4.2 Deterministic risk scoring engine (`risk_scoring.py`) & structured Gemini risk analyzer (`risk_analyzer.py`)
  - [x] 4.3 Risk Intelligence API (`/api/v1/risks/analyze`, `/findings`, `/approve`, `/reject`) & security tests
  - [x] 4.4 Frontend Risk Review Queue UI (`/risks/review`)
  - [x] 4.5 Verify Phase 4 end-to-end
- [x] **Phase 5: Risk Management & Reporting**
  - [x] 5.1 `RiskMitigationAction` model (`risk_mitigation_actions`) & Alembic migration `0005` (with RLS)
  - [x] 5.2 Risk Register CRUD, Mitigation Actions, Dashboard Analytics (`/api/v1/analytics/dashboard`), and Audit Trail (`/api/v1/audit`) APIs
  - [x] 5.3 AI-Assisted Risk Report generator (`POST /api/v1/reports/risk-summary`) & export
  - [x] 5.4 Frontend Risk Register (`/risks`), Reports (`/reports`), Audit Trail (`/audit`), and Dashboard Analytics UI
  - [x] 5.5 Verify Phase 5 end-to-end
- [x] **Phase 6: Quality & Deployment**
  - [x] 6.1 Sliding-window API rate limiting & security headers middleware
  - [x] 6.2 Security test suite (`test_security_phase6.py`: headers, rate limiting, prompt-injection framing)
  - [x] 6.3 Production Dockerfiles (`backend/Dockerfile`, `frontend/Dockerfile`), `docker-compose.yml`, and GitHub Actions CI (`.github/workflows/ci.yml`)
  - [x] 6.4 Final architecture & deployment guide ([docs/architecture.md](docs/architecture.md))
