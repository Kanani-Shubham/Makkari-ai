<div align="center">
  <img src="./public/brand/logo.svg" alt="Makkari AI Logo" width="72" height="72" />
  <h1>Makkari AI</h1>
  <p><strong>Open-Source Multi-Provider AI Workspace, Interactive Artifact Canvas &amp; MCP Platform</strong></p>

  <p>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="MIT License" /></a>
    <a href="./CONTRIBUTING.md"><img src="https://img.shields.io/badge/PRs-welcome-brightgreen.svg" alt="PRs Welcome" /></a>
    <a href="./CODE_OF_CONDUCT.md"><img src="https://img.shields.io/badge/Code%20of%20Conduct-Contributor%20Covenant-orange.svg" alt="Contributor Covenant" /></a>
  </p>
</div>

---

Makkari AI is an open-source, self-hostable AI workspace built with **Next.js App Router**, **TypeScript**, **Tailwind CSS**, and **Supabase**. It unifies cloud and local AI models in a single interface featuring an **Interactive Artifact Workspace**, a **Capability & Tool Truth Layer**, a **Canonical Event Bus**, **3-Tier Persistent Memory**, a **Universal Skill Engine**, and **Model Context Protocol (MCP)** integrations.

> **Project Status:** Active pre-1.0 development. Contributions, bug reports, and architecture discussions are welcome!

---

## Key Features

- **Multi-Provider AI Ecosystem**: Switch seamlessly between **Anthropic**, **Google Gemini**, **OpenAI**, **Groq**, **OpenRouter**, **NVIDIA**, **Puter**, and local **Ollama** instances—with live model discovery (`/api/models/discovery`) and a unified Model Hub (`/models`).
- **Bring Your Own Key (BYOK) with AES-256-GCM Encryption**: User-supplied API keys are encrypted server-side using Web Crypto **AES-256-GCM** (PBKDF2 key derivation) before storage in Supabase (`user_api_keys`). Plaintext keys are never persisted in the database.
- **Capability & Tool Truth Layer**: Runtime verification (`lib/ai/capability/`) ensures models only invoke verified, connected tools and never fabricate unavailable capabilities or disconnected MCP services.
- **Canonical Event Bus & Dynamic Thinking UI**: Monotonically ordered, strongly typed Server-Sent Events (`lib/ai/events/canonical-events.ts`) drive real-time streaming, terminal state guarantees (`DONE`, `CANCELLED`, `ERROR`), and a provider-driven `ThinkingPanel` with zero hardcoded reasoning strings.
- **Interactive Artifact Workspace**: Live sandboxed HTML/CSS/JS preview with strict Content Security Policy isolation (`connect-src 'none'`), multi-viewport testing (Desktop, Tablet, Mobile), inline code editing, and ZIP export (`jszip`).
- **3-Tier Persistent Memory**: Combines active conversation turn history, background post-chat summaries, and RLS-secured `user_memories` wrapped inside untrusted `<user_context>` prompt boundaries.
- **Universal Skill Engine (`skills/`)**: Modular `skill.md` definitions loaded via a lightweight runtime manifest and resolved dynamically when user queries match skill triggers.
- **Model Context Protocol (MCP) Platform**: Streamable HTTP/SSE MCP client with PKCE OAuth, encrypted token state, dynamic tool discovery, and built-in **Canva MCP (CIMD)** and **GitHub MCP** flows.
- **Responsive Design**: Desktop collapsible sidebar and mobile-friendly navigation with dark/light theme support.

---

## System Architecture

```text
                             ┌─────────────────────────────────┐
                             │           User Prompt           │
                             └────────────────┬────────────────┘
                                              │
                                              ▼
                    ┌──────────────────────────────────────────────────┐
                    │            Capability Router Pipeline            │
                    └───────┬──────────────────┬────────────────┬──────┘
                            │                  │                │
                            ▼                  ▼                ▼
                 ┌──────────────────┐ ┌────────────────┐ ┌─────────────┐
                 │  3-Tier Memory   │ │  Skill Engine  │ │ Tool Engine │
                 │ • Turn History   │ │ • Manifest     │ │ • Built-ins │
                 │ • Summaries      │ │ • skill.md     │ │ • Memory    │
                 │ • User Memories  │ │ • Resolver     │ │ • MCP Tools │
                 └─────────┬────────┘ └────────┬───────┘ └──────┬──────┘
                           │                   │                │
                           └───────────────────┼────────────────┘
                                               │
                                               ▼
                            ┌────────────────────────────────────┐
                            │     Provider-Neutral Schemas       │
                            │ (Anthropic, Gemini, OpenAI, Groq,  │
                            │   OpenRouter, NVIDIA, Ollama...)   │
                            └──────────────────┬─────────────────┘
                                               │
                                               ▼
                            ┌────────────────────────────────────┐
                            │    Canonical Event Bus (SSE)       │
                            │  THINKING_DELTA · TEXT_DELTA       │
                            │  TOOL_CALL · ARTIFACT_CREATE · DONE│
                            └──────────────────┬─────────────────┘
                                               │
                                               ▼
                            ┌────────────────────────────────────┐
                            │  Chat UI & Sandboxed Artifact View │
                            └────────────────────────────────────┘
```

For deeper technical details, see [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md), [docs/DATABASE.md](./docs/DATABASE.md), [docs/API.md](./docs/API.md), and [docs/MCP_GUIDE.md](./docs/MCP_GUIDE.md).

---

## Technology Stack

| Layer | Technology |
| --- | --- |
| **Framework** | Next.js 16 (App Router), React 19, TypeScript 5 |
| **Styling & Motion** | Tailwind CSS 4, Framer Motion 12, Lucide Icons |
| **State Management** | Zustand 5 |
| **Database, Auth & Storage** | Supabase (PostgreSQL with RLS, Auth, Storage Buckets) |
| **Validation & Markdown** | Zod 4, `react-markdown`, `remark-gfm`, `rehype-highlight` |
| **Packaging** | `jszip` (Artifact ZIP export) |

---

## UI Showcase & Screenshots

> **Help Wanted:** Screenshots of the Chat Workspace, Interactive Artifact Canvas, Model Hub, and Settings (BYOK) are not yet committed to the repository. Contributing clean screenshots in `docs/images/` is listed as a beginner-friendly task in [CONTRIBUTING.md](./CONTRIBUTING.md).

---

## Getting Started (Local Development)

### Prerequisites

- **Node.js** 20+ and **npm** 10+
- A **Supabase** project (cloud or local Supabase CLI)
- At least one AI provider API key (Anthropic, Gemini, OpenAI, Groq, OpenRouter, NVIDIA) or a local **Ollama** instance

### 1. Clone the Repository

```bash
git clone https://github.com/Kanani-Shubham/Makkari-ai.git
cd Makkari-ai
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Environment Variables

Copy `.env.example` to `.env.local`:

```bash
cp .env.example .env.local
```

Update `.env.local` with your Supabase credentials and generate a 32+ character `ENCRYPTION_SECRET`:

```bash
openssl rand -base64 32
```

> Never commit `.env.local` or real API keys. See [.env.example](./.env.example) for all available configuration options.

### 4. Run Database Migrations

Apply the SQL migrations in `supabase/migrations/` in chronological order via the Supabase Dashboard **SQL Editor** or Supabase CLI. See [docs/SUPABASE_SETUP.md](./docs/SUPABASE_SETUP.md) for detailed instructions on configuring Auth providers and Storage buckets (`avatars`, `chat-attachments`).

### 5. Start the Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Self-Hosting with Docker

Makkari AI includes a production `Dockerfile` and `docker-compose.yml` for self-hosting.

### Option A: Docker Compose (App + Optional Local Ollama)

1. Ensure `.env.local` is configured with your Supabase credentials and `ENCRYPTION_SECRET`.
2. Build and start Makkari AI:

```bash
docker compose up -d --build
```

3. To also run a local **Ollama** container alongside Makkari AI, use the `local-ai` profile and set `OLLAMA_BASE_URL=http://ollama:11434` in `.env.local`:

```bash
docker compose --profile local-ai up -d --build
```

### Option B: Standalone Docker Build

```bash
docker build \
  --build-arg NEXT_PUBLIC_SUPABASE_URL="https://your-project-id.supabase.co" \
  --build-arg NEXT_PUBLIC_SUPABASE_ANON_KEY="your_supabase_anon_key" \
  -t makkari-ai .

docker run -d -p 3000:3000 --env-file .env.local --name makkari-ai makkari-ai
```

---

## Deploying to Vercel

1. Push your fork or repository to GitHub.
2. Import the project in [Vercel](https://vercel.com).
3. Configure all required environment variables from `.env.example` (`NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ENCRYPTION_SECRET`).
4. Deploy. Note that local `http://localhost:11434` Ollama connections are only available in local/self-hosted environments unless you expose a remote HTTPS Ollama endpoint.

---

## Verification & Testing

```bash
# TypeScript typecheck
npx tsc --noEmit

# Production build
npm run build

# ESLint
npm run lint

# Automated regression suites
npx tsx scratch/run_all_tests.ts
```

---

## Contributing & Community

Contributions are warmly welcomed! Please read:

- [CONTRIBUTING.md](./CONTRIBUTING.md) — Setup guide, PR checklist, and **12 beginner-friendly contribution opportunities**
- [ROADMAP.md](./ROADMAP.md) — Completed milestones and upcoming goals
- [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md) — Community standards
- [SECURITY.md](./SECURITY.md) — Vulnerability reporting guidelines and security architecture
- [CHANGELOG.md](./CHANGELOG.md) — Project history

---

## License

Makkari AI is open-source software licensed under the [MIT License](./LICENSE) (`Copyright (c) 2026 Shubham Kanani`).
