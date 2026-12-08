# RiskLens Architecture & Deployment Guide

## 1. Platform Overview

RiskLens is an AI-powered Governance, Risk, and Compliance (GRC) platform designed around the full risk lifecycle:

1. **Upload & Index (`/documents`):** Policies, contracts, and security documentation (PDF, DOCX, TXT) are validated by magic bytes, stored in private Supabase Storage, parsed into page/section-aware chunks, and embedded into `pgvector` (`768` dims via `gemini-embedding-001`).
2. **Grounded Q&A (`/assistant`):** Analysts query organisational documents via Retrieval-Augmented Generation (`gemini-3.5-flash-lite`) with verified chunk citations and deterministic "not found" fallbacks.
3. **AI Risk Identification (`/risks/review`):** Documents are scanned under a chosen compliance lens (`General GRC`, `ISO 27001`, `NIST CSF`, `SOC 2`) and staged in `identified_risks` with citations and reasoning.
4. **Human Review & Deterministic Scoring (`/risks/review`):** Analysts or admins review each finding, set Likelihood (`1-5`), Impact (`1-5`), and Control Effectiveness (`1-5`), and approve or reject. Scores are computed deterministically by `backend/app/services/risk_scoring.py`:
   - `inherent_score = likelihood * impact`
   - `residual_score = max(1, round(inherent_score * (1 - (control_effectiveness - 1) * 0.15)))`
   - Severity bands: `1-4` Low, `5-9` Medium, `10-16` High, `17-25` Critical
5. **Risk Register & Mitigation Tracking (`/risks`):** Approved risks live in `risk_register` with status lifecycle tracking, framework tags, and `risk_mitigation_actions` tasks.
6. **Reporting & Audit Trail (`/dashboard`, `/reports`, `/audit`):** Executive Markdown/AI summaries, formula-injection-safe CSV exports, live severity analytics, and an append-only `audit_logs` trail.

---

## 2. Security Architecture

- **Tenant Isolation:** Every domain table carries `org_id` with PostgreSQL Row-Level Security (RLS) enabled. FastAPI enforces `org_id == current_user.org_id` on every query and mutation.
- **Authentication & RBAC:** Supabase Auth issues JWTs verified by FastAPI (`JWKS` or `HS256` fallback). Roles (`admin`, `analyst`, `viewer`) guard mutating, scan, and approval endpoints.
- **Prompt-Injection Defense:** Untrusted document text and register payloads are wrapped in `<untrusted_document_excerpts>` or `<untrusted_register_data>` XML boundaries; AI never writes directly to the database or calculates official risk scores.
- **CSV Formula Injection Defense:** Exported cells starting with `=`, `+`, `-`, or `@` are prefixed with `'` in `backend/app/services/reporting.py`.
- **Rate Limiting & Security Headers:** Sliding-window per-IP rate limiting (`backend/app/core/rate_limit.py`) protects onboarding, uploads, AI Q&A, risk scans, and report generation. All responses include `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, and `Permissions-Policy`.

---

## 3. Database Schema (Alembic Migrations)

- `0001_phase1_core`: `organisations`, `users`, `audit_logs` (+ RLS)
- `0002_phase2_documents`: `documents`, `document_chunks`, `document_embeddings` (`vector(768)` + HNSW index + RLS)
- `0003_phase3_conversations`: `conversations`, `conversation_messages` (+ RLS)
- `0004_phase4_risk_tables`: `identified_risks`, `risk_register` (+ RLS)
- `0005_phase5_mitigation_actions`: `risk_mitigation_actions` (+ RLS)
- `0006_framework_mapping`: `framework` and `framework_reference` columns on `identified_risks` and `risk_register`

---

## 4. Deployment

### Docker Compose
1. Configure `backend/.env` and `frontend/.env.local` (never commit secrets).
2. Ensure all Supabase migrations are applied:
   ```bash
   cd backend && alembic upgrade head
   ```
3. Build and start both services:
   ```bash
   docker compose up --build
   ```

### CI Pipeline
GitHub Actions (`.github/workflows/ci.yml`) runs `ruff check .` + `pytest tests -v` on the backend and `npm run lint` + `npm run build` on the frontend for every push and pull request to `main`.
