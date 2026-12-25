# EduSync AI — An Intelligent Learning Platform for Students

EduSync AI is a fast, deployment-friendly full-stack student learning platform that cleanly separates **Online AI Tutoring** from a **100% Offline PDF Study System** backed by local SQLite storage—with **no Ollama or heavy local model setup required**.

---

## Architecture: Online AI Chat vs. Offline PDF Study

### 1. Online AI Chat (Internet Required)
- **Engine**: Google Gemini (`gemini-3.1-flash-lite`, `ThinkingLevel.MINIMAL` for fast low-latency streaming) via the official `@google/genai` SDK running strictly on the server (`/server/services/onlineAiService.ts`).
- **Capabilities**: Multi-turn context persisted in SQLite, real-time Server-Sent Events (SSE) token streaming, Stop Generation (`AbortController`), conversation history management (new, rename, delete, search), Markdown + GFM tables + copyable code blocks, and clear offline error handling.
- **Security**: `GEMINI_API_KEY` stays strictly on the server and is never exposed to the browser.

### 2. Offline PDF Study System (Works 100% Without Internet)
- **Strict Privacy Isolation**: Student PDFs are **never** uploaded to the online Gemini API or any external server.
- **Fast Local Extraction**: Uses **Mozilla PDF.js (`pdfjs-dist/legacy/build/pdf.mjs`)** locally on the server for page-by-page text extraction and overlapping passage chunking into SQLite (`pdf_chunks`). Pure JavaScript with zero system binaries—deploys anywhere effortlessly.
- **Instant Built-in Offline NLP & Local BM25 RAG Engine** (`/server/services/offlineNlpEngine.ts`): Runs locally in milliseconds with **zero internet and zero external model servers**:
  - TF-IDF + TextRank extractive summarization & executive overview
  - Key point extraction with clickable page citations
  - Topic & concept detection with page coverage & relevance scores
  - Exam-ready important questions with grounded model answers
  - Document-grounded MCQ Quiz Generator (definition recognition, contextual cloze, and document-sourced distractors)
  - Automatic Flashcard Generator for active recall
  - Local BM25 + bigram phrase RAG engine for cited **Ask PDF** Q&A
  - Real-time Quiz Performance Analyzer computing topic accuracy & weak topics (< 75%)

---

## Environment Variables (`.env.example`)
| Variable | Purpose | Default |
|---|---|---|
| `GEMINI_API_KEY` | Google Gemini API key for Online AI Chat (server-side only) | *Required for Online Chat* |
| `GEMINI_MODEL` | Gemini model alias (`gemini-3.1-flash-lite`, `gemini-4-hydrogen`, `gemini-4-neon`) | `gemini-3.1-flash-lite` |
| `APP_URL` | Public URL where the app is hosted | `http://localhost:3000` |
| `PORT` | Express server port | `3000` |
| `DATABASE_PATH` | Path to local SQLite database file | `./data/edusync.db` |
| `MAX_PDF_SIZE_MB` | Maximum PDF upload size in MB | `25` |

---

## Installation & Run Commands

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
cp .env.example .env
# Add your GEMINI_API_KEY in .env (in AI Studio, set it in Settings > Secrets)

# 3. Start development server (Express + Vite on http://localhost:3000)
npm run dev

# 4. Production build & run
npm run build
NODE_ENV=production npm start
```

---

## Verifying 100% Offline PDF Study
1. Start the local server with `npm run dev` and sign in at `http://localhost:3000`.
2. Disconnect your computer from Wi-Fi / Internet.
3. Open **My PDFs** and upload any text-based `.pdf` (or click **Load Sample Study PDF**).
4. Verify locally with zero network:
   - Page-by-page PDF reading & local text search
   - Offline Summary, Key Points, Detected Topics, and Exam Questions
   - **Ask PDF** cited local BM25 RAG Q&A
   - MCQ Quiz generation, taking, grading, and Weak Topic Analysis
   - Flashcard generation and 3D spaced-repetition review
   - Study Planner & Analytics charts
