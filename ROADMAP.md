# Roadmap — Makkari AI

This roadmap outlines completed milestones and realistic upcoming goals for Makkari AI. Priorities may evolve based on community feedback and contributor interest.

## Phase 1: Core Workspace Foundation (Completed)

- [x] Next.js App Router + TypeScript + Tailwind CSS + Zustand foundation
- [x] Supabase Auth, PostgreSQL schema, Row-Level Security (RLS), and Storage buckets (`avatars`, `chat-attachments`)
- [x] Web Crypto AES-256-GCM Bring-Your-Own-Key (BYOK) encryption engine
- [x] Multi-provider support (Google Gemini, OpenAI, Anthropic, Groq, OpenRouter, local Ollama)
- [x] Streaming chat UI with Markdown rendering, syntax-highlighted code blocks, and intelligent auto-scroll

## Phase 2: Capability Runtime, MCP, Artifacts & Memory (Completed)

- [x] **Capability & Tool Truth Layer**: Runtime verification preventing hallucinated tools or disconnected MCP claims
- [x] **Canonical Event Bus**: Monotonically ordered, strongly typed SSE streaming (`TEXT_DELTA`, `THINKING_DELTA`, `TOOL_CALL`, `ARTIFACT_CREATE`, `DONE`)
- [x] **Interactive Artifact Workspace**: Sandboxed HTML/CSS/JS live preview, multi-viewport testing, code editor, and ZIP export
- [x] **3-Tier Persistent Memory**: Conversation turn history, post-chat summaries, and RLS-protected user memories
- [x] **Universal Skill Engine**: Lightweight `<available_skills>` manifest with dynamic `skill.md` resolution
- [x] **Model Context Protocol (MCP)**: Streamable HTTP/SSE client, PKCE OAuth, Canva CIMD & GitHub MCP integrations
- [x] **Dynamic Reasoning UI**: Provider-driven `ThinkingPanel` and `ReasoningAccordion`

## Phase 3: Multimodal, Research, Voice & File Intelligence (In Progress)

- [ ] Stabilize and merge expanded provider integrations (NVIDIA NIM, Puter)
- [ ] Harden File Intelligence pipeline (chunking, retrieval, document viewer modal, PDF/spreadsheet parsing)
- [ ] Complete Deep Research (`/api/research/deep`) and Voice STT/TTS session workflows
- [ ] Resolve remaining ESLint `@typescript-eslint/no-explicit-any` warnings/errors across `app/`, `lib/`, and `scratch/`
- [ ] Fix `scratch/test_chat_scroll_container.ts` shell class assertion and expand regression test coverage

## Phase 4: Open-Source Ecosystem & Self-Hosting (Upcoming)

- [ ] **Automated Test & Lint Gate**: Transition from standalone `scratch/` scripts to a unified test runner (Vitest/Node test runner) in CI
- [ ] **One-Click & Docker Self-Hosting**: Verified Docker Compose stack with local Ollama and optional self-hosted Supabase guide
- [ ] **Plugin & Skill Marketplace Docs**: Community guide for authoring and sharing custom `skills/` and MCP server configs
- [ ] **Observability & Telemetry (Opt-in)**: Structured logging and token/latency diagnostics in Model Hub
- [ ] **Accessibility & Keyboard Navigation**: Full keyboard shortcuts for chat switching, artifact preview, and model picker

---

Have a feature idea or want to help build one of these milestones? Check out [CONTRIBUTING.md](./CONTRIBUTING.md) or open a [Feature Request](https://github.com/Kanani-Shubham/Makkari-ai/issues/new/choose).
