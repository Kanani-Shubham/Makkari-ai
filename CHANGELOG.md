# Changelog — Makkari AI

All notable changes to Makkari AI are documented in this file. This changelog reflects actual repository history and milestones.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added
- Open-source community infrastructure: `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `ROADMAP.md`, `SECURITY.md`, `CHANGELOG.md`, GitHub Issue & PR templates, and GitHub Actions CI workflow.
- Docker self-hosting support (`Dockerfile`, `docker-compose.yml`, `.dockerignore`) and expanded `.env.example`.

## [0.2.0] - 2026-08-16

### Added
- **Capability & Tool Truth Layer**: Runtime validation ensuring models only invoke verified, connected tools and never fabricate unavailable capabilities.
- **Canonical Event Bus**: Monotonically ordered, strongly typed Server-Sent Events (SSE) architecture with terminal state guarantees (`DONE`, `CANCELLED`, `ERROR`).
- **Interactive Artifact Workspace**: Live sandboxed HTML/CSS/JS preview (`connect-src 'none'`), multi-viewport testing (Desktop, Tablet, Mobile), code editor, and ZIP packaging.
- **3-Tier Persistent Memory**: Active turn history, post-chat worker summaries, and RLS-secured `user_memories` with sensitive-data filtering.
- **Universal Skill Engine**: Dynamic `skills/` manifest and resolver for specialized workflows.
- **MCP Platform & OAuth**: ChatGPT/Claude-style Model Context Protocol integration with PKCE OAuth, encrypted token state, dynamic tool discovery, and Canva CIMD + GitHub MCP support.
- **Local vs. Cloud Ollama Separation**: Explicit runtime separation for local Ollama instances vs. cloud providers.
- **Database Migrations**: Added migrations for production upgrade, memory personalization, artifacts workspace, pending actions, tool execution logs, and OAuth-enhanced `user_mcp_servers`.

### Fixed
- **OpenRouter Multimodal & Image Generation**: End-to-end multimodal and image generation pipeline with safe error normalization (`f2ccaa7`).
- **Dynamic Reasoning UI**: Made `ThinkingPanel` fully provider-driven with zero hardcoded reasoning strings (`2dcdfd4`).
- **Canonical Assistant Lifecycle**: Eliminated duplicate assistant responses by enforcing a single canonical assistant message lifecycle (`9f6e8d9`).
- **Canva MCP Logging & CIMD**: Standardized `CANVA_MCP` logging prefixes and CIMD client identity (`2beedbb`, `17eca2d`, `34250e5`).

## [0.1.0-phase1] - 2026-07-23

### Added
- **Core Architecture**: Next.js App Router foundation with TypeScript, Tailwind CSS, Zustand, and Framer Motion.
- **Supabase Backend**: Initial PostgreSQL schema (`20260723000000_phase1_foundation.sql`), RLS policies, and storage buckets (`avatars`, `chat-attachments`).
- **BYOK Encryption Engine**: Web Crypto AES-256-GCM encryption for cloud provider API keys.
- **Local Ollama & Cloud Providers**: Initial support for Gemini, Groq, OpenRouter, OpenAI, Anthropic, and Ollama.
- **Documentation Suite**: Initial architecture, database, Supabase setup, and API docs in `docs/`.
