# RiskLens

AI-Powered Risk Intelligence and Governance, Risk & Compliance (GRC) Management Platform.

RiskLens helps organisations understand, identify, assess, document, and manage cybersecurity and operational risks using grounded Retrieval-Augmented Generation (RAG), deterministic risk scoring, human-in-the-loop review workflows, and an append-only audit trail.

## Tech Stack

- **Frontend:** Next.js (App Router), React, TypeScript, Tailwind CSS
- **Backend:** Python, FastAPI, Pydantic v2
- **Database, Auth & Storage:** Supabase (PostgreSQL, `pgvector`, Auth, Storage)
- **AI:** Google Gemini API (`gemini-2.5-flash` & `gemini-embedding-001`)
- **Document Parsing:** PyMuPDF (`fitz`), `python-docx`
- **Testing & CI:** Pytest + HTTPX, Playwright, Ruff, GitHub Actions

## Repository Structure

```text
RiskLensAI/
├── README.md
├── .gitignore
├── docs/                # Architecture notes and phase verification checklists
└── backend/             # FastAPI backend service
    ├── .env.example
    ├── pyproject.toml
    ├── app/
    │   ├── main.py
    │   ├── api/v1/
    │   └── core/
    └── tests/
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

### 4. Run the API server

```powershell
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- Health check: `http://127.0.0.1:8000/api/v1/health`
- Interactive OpenAPI docs: `http://127.0.0.1:8000/docs`

### 5. Run tests and linter

```powershell
pytest tests -v
ruff check .
```

## Development Roadmap

- [ ] **Phase 1: Foundation**
  - [x] 1.1 Initialize Git repository, `.gitignore`, `README.md`, and project structure
  - [x] 1.2 Scaffold FastAPI backend (`/api/v1/health`, config, CORS, Pytest, Ruff)
  - [ ] 1.3 Scaffold Next.js + TypeScript + Tailwind frontend and connect to FastAPI
  - [ ] 1.4 Configure Supabase PostgreSQL, Alembic migrations, and core tables
  - [ ] 1.5 Implement Supabase Auth, FastAPI JWT verification + RBAC, and Dashboard shell
  - [ ] 1.6 Verify Phase 1 auth, invalid token rejection, and org isolation
- [ ] **Phase 2: Document Management**
- [ ] **Phase 3: AI Document Assistant**
- [ ] **Phase 4: Risk Intelligence**
- [ ] **Phase 5: Risk Management & Reporting**
- [ ] **Phase 6: Quality & Deployment**
