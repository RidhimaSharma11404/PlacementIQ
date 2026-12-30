# PlacementIQ — Placement Intelligence Platform (Node.js)

**Live Demo:** https://placement-iq-r3dc.onrender.com

A full-stack **Placement Preparation & Intelligence Platform** built in modular **Node.js (v22.5+/v24)** with **zero external runtime dependencies**.

It covers the complete placement prep loop: **JWT authentication**, **resume upload & job-description skill matching**, **aptitude & CS fundamentals assessments**, **coding evaluation with an isolated JS test runner**, **attempt tracking**, and a **weighted placement readiness predictor** with personalized analytics.

## Architecture

```mermaid
flowchart LR
    UI["Web App (public/)"] -->|"REST + Bearer JWT"| Server["HTTP Server (src/server.js)"]
    Server -->|"Request ID + Logs + Errors"| MW["Middleware (Logger / Rate Limiter)"]
    MW --> Router["Modular Router (21 REST endpoints)"]
    Router --> Auth["AuthService (JWT HS256 + scrypt)"]
    Router --> Resume["ResumeService (ATS + JD Match)"]
    Router --> Assess["AssessmentService (Aptitude & CS)"]
    Router --> Coding["CodingService (Isolated Child Runner)"]
    Router --> Analytics["AnalyticsService (Readiness Predictor)"]
    Auth & Resume & Assess & Coding & Analytics --> DB[("SQLite WAL (Postgres schema ready)")]
```

## Quick Start

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/RidhimaSharma11404/PlacementIQ)

No `npm install` needed — runs immediately on Node.js 22.5+ / 24.

```bash
node src/server.js
# Open http://127.0.0.1:4000
```

Click **"Continue as Demo Student (Aarav)"** (`demo@placement.dev` / `Demo@1234`), or create your own account.

Run automated tests:

```bash
node --test
```

Run with Docker (includes optional PostgreSQL profile matching [postgres-schema.sql](src/db/postgres-schema.sql)):

```bash
docker compose up --build
# Optional Postgres container:
docker compose --profile postgres up --build
```

## REST API Surface (21 Endpoints)

| Module | Method | Endpoint | Description |
| :--- | :--- | :--- | :--- |
| Health | `GET` | `/api/health` | Service readiness and DB mode |
| Auth | `POST` | `/api/auth/register` | Create student account + issue JWT pair |
| Auth | `POST` | `/api/auth/login` | Authenticate + issue access & refresh JWTs |
| Auth | `POST` | `/api/auth/refresh` | Rotate refresh token & issue new access token |
| Auth | `POST` | `/api/auth/logout` | Revoke access JWT (`jti`) & refresh token |
| Auth | `GET` | `/api/auth/me` | Get authenticated user profile |
| Auth | `PATCH` | `/api/auth/me` | Update target role / graduation year / name |
| Resumes | `POST` | `/api/resumes/analyze` | Analyze resume text & JD match, save result |
| Resumes | `GET` | `/api/resumes` | List saved resume analyses |
| Resumes | `GET` | `/api/resumes/:id` | Fetch single resume analysis |
| Resumes | `DELETE` | `/api/resumes/:id` | Delete a resume analysis |
| Assessments | `GET` | `/api/assessments/:category/topics` | Topics & counts for `aptitude` or `cs` |
| Assessments | `GET` | `/api/assessments/:category/questions` | Fetch randomized questions (answers stripped) |
| Assessments | `POST` | `/api/assessments/:category/submit` | Grade attempt, store review & topic breakdown |
| Assessments | `GET` | `/api/assessments/attempts` | List past assessment attempts |
| Coding | `GET` | `/api/coding/problems` | List curated DSA problems with solved status |
| Coding | `GET` | `/api/coding/problems/:id` | Fetch problem description, examples, starter code |
| Coding | `POST` | `/api/coding/problems/:id/submit` | Run JS code against test cases in isolated process |
| Coding | `GET` | `/api/coding/submissions` | List coding submission history |
| Analytics | `GET` | `/api/analytics/overview` | Readiness score, pillars, weak topics, next steps |
| Analytics | `POST` | `/api/analytics/snapshot` | Persist a readiness trend snapshot |

## Engineering Trade-Offs (Honest Interview Notes)

1. **SQLite WAL (local dev) + PostgreSQL schema (prod)**: Runs out-of-the-box locally using Node's built-in `node:sqlite` in WAL mode, while mirroring the full relational schema (using `JSONB` and `TIMESTAMPTZ`) in `src/db/postgres-schema.sql` for zero-friction PostgreSQL migration.
2. **Coding runner isolation**: Submissions run in a separate child process with stripped env, `--max-old-space-size=64`, `node:vm`, and hard `SIGKILL` timeout. For untrusted multi-tenant production traffic, delegate execution to hardened containers/microVMs (Docker seccomp/no-network, Firecracker, gVisor, or Judge0).
3. **Resume analysis & readiness scoring**: Currently uses transparent, deterministic NLP heuristics (skill taxonomy + alias normalization, action verbs, quantification regex, section checks) and a weighted 5-pillar readiness model (`25%` Resume, `30%` Coding, `20%` Aptitude, `15%` CS, `10%` Consistency). Easy to swap for an LLM/embeddings pipeline (OpenAI/Gemini) or trained ML classifier as usage data grows.
4. **JWT security**: Passwords are salted & hashed with `scrypt` (`timingSafeEqual`). Access tokens carry a `jti` checked against `revoked_tokens` on logout; refresh tokens rotate on every refresh to prevent replay attacks.
