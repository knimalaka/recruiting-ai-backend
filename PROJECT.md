# Raketman AI Recruiter — Project Handover Guide

> Internal tool for AI-assisted recruiting: post jobs, shortlist CVs with Claude, schedule Teams interviews, and track candidates.

---

## 1. What This Is

A full-stack web app that automates the recruiting workflow for Raketman:

| Step | Page | What it does |
|------|------|--------------|
| 01 | **Post Job** | Fill in a hiring brief + job description → save as Draft or post |
| 02 | **Shortlist** | Upload CVs as PDFs → Claude AI ranks them against the JD |
| 03 | **Interviews** | Schedule Microsoft Teams meetings for shortlisted candidates |
| 04 | **Tracker** | Record interview marks and remarks for candidates who have interviews |

---

## 2. Tech Stack

### Backend — `recruiting-ai-backend/`
| Layer | Choice |
|---|---|
| Runtime | Node.js (ESM modules) |
| Framework | Express |
| Database | PostgreSQL via **Prisma ORM** |
| Session | `express-session` + `connect-pg-simple` (sessions stored in DB) |
| AI | Anthropic Claude API (`claude-sonnet-4-20250514`) |
| External APIs | Microsoft Graph (Teams meetings), Google Gmail API, LinkedIn API |

### Frontend — `recruiting-ai-frontend/`
| Layer | Choice |
|---|---|
| Framework | React (Vite) |
| Styling | Tailwind CSS v3 with Raketman design tokens |
| Routing | React Router v6 |
| PDF parsing | PDF.js (loaded from CDN) |
| Icons | Lucide React |
| Fonts | Inter (body), Barlow Condensed (brand display), JetBrains Mono |

---

## 3. Monorepo Structure

```
recruiting-ai-tool/
├── recruiting-ai-backend/
│   ├── prisma/
│   │   └── schema.prisma          # DB models: Job, Candidate, Interview
│   └── src/
│       ├── index.js               # Express app entry, session setup, error handler
│       ├── config.js              # All env vars (throws if required ones missing)
│       ├── db/client.js           # Prisma client singleton
│       ├── routes/
│       │   ├── jobs.js            # CRUD for jobs + PATCH status
│       │   ├── candidates.js      # Upload CVs (dedup by SHA-256 hash)
│       │   ├── shortlist.js       # Trigger Claude scoring
│       │   ├── interviews.js      # Schedule Teams meetings, GET/PATCH
│       │   ├── auth.js            # OAuth flows: LinkedIn, Microsoft, Google
│       │   └── gmail.js           # Poll careers inbox for CV emails
│       ├── services/
│       │   ├── claude.service.js  # Claude API prompt + anchor scoring
│       │   ├── teams.service.js   # Microsoft Graph calendar event creation
│       │   ├── linkedin.service.js
│       │   └── gmail.service.js
│       └── middleware/
│           └── msAuth.js          # Validates MS session token on interview POST
│
└── recruiting-ai-frontend/
    ├── public/
    │   ├── raketman-logo-white.png  # White wordmark for sidebar
    │   └── raketman-icon.png        # Boxed R icon used as bg pattern
    ├── tailwind.config.js           # rm-* design tokens
    └── src/
        ├── App.jsx                  # Layout: NavBar + routed main area
        ├── index.css                # Global styles, rm-icon-bg utility
        ├── api/client.js            # Thin fetch wrapper (get/post/patch)
        ├── context/
        │   └── JobContext.jsx       # Global: jobs list, activeJobId, deleteJob
        ├── components/
        │   ├── NavBar.jsx           # Dark sidebar, RAKETMAN watermark, job groups
        │   ├── JobSelector.jsx      # Searchable POSTED-only job dropdown
        │   ├── Card.jsx             # White card with optional hover lift
        │   ├── Button.jsx           # primary/secondary/purple/danger variants
        │   ├── Badge.jsx            # Verdict/status coloured tags
        │   └── Input.jsx            # text / textarea field with label
        └── pages/
            ├── PostJob.jsx          # 2-col grid form; edit drafts via ?edit=<id>
            ├── Shortlist.jsx        # PDF upload, CV name extraction, run shortlist
            ├── Interviews.jsx       # Candidate picker, schedule form, planned drawer
            └── Tracker.jsx          # Interview-mark entry (filtered to interviewed only)
```

---

## 4. Database Schema (Prisma)

```prisma
model Job {
  id              String      @id @default(cuid())
  title           String
  description     String      @db.Text
  intake          Json                        // structured hiring brief
  linkedinJobId   String?
  linkedinPostUrl String?
  status          JobStatus   @default(DRAFT) // DRAFT | POSTED | CLOSED | DELETED
  createdAt       DateTime    @default(now())
  candidates      Candidate[]
}

model Candidate {
  id              String      @id @default(cuid())
  jobId           String
  fullName        String
  linkedinProfile String?
  cvFileName      String
  cvText          String      @db.Text
  cvHash          String?                     // SHA-256 of cvText for dedup
  overallScore    Int?
  verdict         String?                     // Strong fit | Possible fit | Weak fit | Reject
  criteriaScores  Json?
  strengths       Json?
  gaps            Json?
  rationale       String?     @db.Text
  suggestedQs     Json?
  interviewMark   Int?
  interviewRemark String?     @db.Text
  interviews      Interview[]
  createdAt       DateTime    @default(now())
  @@unique([jobId, cvHash])                   // prevents duplicate CV uploads
}

model Interview {
  id               String          @id @default(cuid())
  candidateId      String
  scheduledAt      DateTime
  durationMinutes  Int             @default(45)
  teamsMeetingUrl  String?
  teamsEventId     String?
  interviewerEmail String
  candidateEmail   String?
  status           InterviewStatus @default(SCHEDULED)
  createdAt        DateTime        @default(now())
}
```

---

## 5. Environment Variables

### Backend `.env`
```env
# Required
DATABASE_URL=postgresql://user:pass@localhost:5432/recruiting
SESSION_SECRET=some-long-random-string

# AI (leave blank to use mock mode)
ANTHROPIC_API_KEY=sk-ant-...

# Microsoft Teams OAuth (Azure app registration)
MS_CLIENT_ID=
MS_CLIENT_SECRET=
MS_TENANT_ID=
MS_REDIRECT_URI=http://localhost:3001/auth/microsoft/callback

# LinkedIn (optional)
LINKEDIN_CLIENT_ID=
LINKEDIN_CLIENT_SECRET=
LINKEDIN_REDIRECT_URI=http://localhost:3001/auth/linkedin/callback
LINKEDIN_ORG_ID=

# Google Gmail (CV inbox polling)
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=http://localhost:3001/auth/google/callback
CV_INBOX_EMAIL=careers@raketman.io

# Optional
PORT=3001
FRONTEND_URL=http://localhost:5173
```

### Frontend `.env`
```env
VITE_API_URL=http://localhost:3001
```

---

## 6. Running Locally

```bash
# 1. Backend
cd recruiting-ai-backend
npm install
npx prisma db push          # applies schema to DB
npx prisma generate         # generates Prisma client
npm run dev                 # starts on :3001

# 2. Frontend
cd recruiting-ai-frontend
npm install
npm run dev                 # starts on :5173
```

> **Session table**: created automatically on first backend start (`CREATE TABLE IF NOT EXISTS "session"` in `index.js`).

> **Mock mode**: if `ANTHROPIC_API_KEY` is blank, Claude scoring returns plausible fake scores. If `MS_CLIENT_ID` is blank, Teams meetings are mocked with a fake URL.

---

## 7. Key Design Decisions

### CV Deduplication
Uploading the same PDF twice for the same job returns the existing candidate record — no duplicate. Backend computes `SHA-256` of the sanitized CV text and does an `upsert` on `@@unique([jobId, cvHash])`.

### Shortlist Consistency (Anchor Scoring)
When running shortlist for a job with already-scored candidates, those scored candidates are sent to Claude as **anchors** (calibration references). New candidates are scored relative to the anchors — preventing score drift across runs. Anchors are never re-scored.

### Null Byte Handling
PDF.js can produce `\x00` bytes from some fonts. These are stripped in both the frontend (`extractText`) and backend (`candidates.js`) before PostgreSQL insertion, which rejects null bytes in UTF-8 text columns.

### Name Extraction from CV
`extractNameFromCv()` in `Shortlist.jsx` scans the first 15 lines of CV text, looking for 2–3 consecutive Title-Case or ALL-CAPS words, stopping immediately at job-title keywords (`Senior`, `Software`, `Engineer`, etc.). Falls back to capitalised words from the filename.

---

## 8. Auth Flows

| Service | Flow | Where token stored |
|---|---|---|
| **Microsoft** | OAuth 2.0 → `/auth/microsoft` → callback | `req.session.msAccessToken` |
| **Google** | OAuth 2.0 → `/auth/google` → callback | `req.session.googleAccessToken` |
| **LinkedIn** | OAuth 2.0 → `/auth/linkedin` → callback | `req.session.linkedinToken` |

Teams meeting creation requires a connected MS session. The Interviews page shows a banner with a "Connect" button that redirects to `/auth/microsoft`. Status is checked via `GET /auth/microsoft/status`.

---

## 9. API Routes Summary

### Jobs
| Method | Path | Description |
|---|---|---|
| `GET` | `/jobs` | All non-deleted jobs |
| `GET` | `/jobs/:id` | Single job with candidates |
| `POST` | `/jobs` | Create job (optionally post to LinkedIn) |
| `PATCH` | `/jobs/:id` | Update job fields / publish draft |
| `PATCH` | `/jobs/:id/status` | Change status (DELETED to soft-delete) |

### Candidates
| Method | Path | Description |
|---|---|---|
| `POST` | `/candidates` | Upload CV (upserts by hash) |
| `GET` | `/candidates?jobId=` | All candidates for a job |
| `PATCH` | `/candidates/:id` | Save interview mark/remark |

### Shortlist
| Method | Path | Description |
|---|---|---|
| `POST` | `/shortlist` | Score new candidates via Claude |

### Interviews
| Method | Path | Description |
|---|---|---|
| `POST` | `/interviews` | Schedule Teams meeting |
| `GET` | `/interviews?jobId=` | All interviews for a job |
| `GET` | `/interviews?candidateId=` | Interviews for one candidate |
| `PATCH` | `/interviews/:id/status` | Update status (SCHEDULED/COMPLETED/CANCELLED) |

### Auth
| Method | Path | Description |
|---|---|---|
| `GET` | `/auth/microsoft` | Start MS OAuth |
| `GET` | `/auth/microsoft/status` | Check if MS token in session |
| `GET` | `/auth/google` | Start Google OAuth |
| `GET` | `/auth/linkedin` | Start LinkedIn OAuth |

---

## 10. Design System

Defined in `tailwind.config.js` under the `rm` namespace:

| Token | Value | Usage |
|---|---|---|
| `rm-black` | `#1A1714` | Sidebar, dark elements |
| `rm-teal` | `#43EFCE` | Primary brand colour, active states, CTA buttons |
| `rm-tealDk` | `#2ABFA0` | Teal hover state |
| `rm-purple` | `#8B8BFF` | Secondary accent, possible-fit badge |
| `rm-pink` | `#FF6B7A` | Reject badge, error states |
| `rm-bg` | `#F4F4F1` | Page background (warm off-white) |
| `rm-surface` | `#FFFFFF` | Card background |
| `rm-border` | `#E2E2DE` | Input / card borders |

**Fonts:** Inter (body), Barlow Condensed (brand watermark/display), JetBrains Mono (labels/metadata).

**Background:** Raketman boxed-R icon tiled at 80×80px, 1.5–2% opacity (`rm-icon-bg` CSS class using `::after` overlay).

---

## 11. Git Branches

| Branch | Repo | Purpose |
|---|---|---|
| `dev-v1` | backend | Main development branch |
| `ui-dev-v1` / `ui-dev-v2` | frontend | Main development branch |

---

## 12. Known Working State

- ✅ Post Job (create draft, edit draft, publish)
- ✅ Shortlist CVs with Claude (real API + mock fallback)
- ✅ CV deduplication by content hash
- ✅ Candidate name extraction from CV text
- ✅ Schedule Teams meetings (real MS Graph + mock fallback)
- ✅ Candidate email auto-extracted from CV, added to meeting
- ✅ Planned Interviews slide-in drawer
- ✅ Interview Tracker (filtered to interviewed candidates only)
- ✅ Gmail CV inbox polling
- ✅ Jobs sidebar with Draft/Posted groups, soft-delete
- ✅ Job selector (POSTED jobs only) on Shortlist/Interviews/Tracker
- ✅ Session table auto-created on startup
- ✅ Raketman brand design applied (dark sidebar, teal active state, icon bg)
