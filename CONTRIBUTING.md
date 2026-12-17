# Contributing to Makkari AI

Thank you for considering contributing to **Makkari AI**! Whether you are fixing a bug, improving documentation, tightening TypeScript types, or adding a new tool or provider capability, your contributions are welcome.

By participating in this project, you agree to abide by our [Code of Conduct](./CODE_OF_CONDUCT.md).

---

## Prerequisites

- **Node.js**: 20.x or later (recommended)
- **npm**: 10.x or later
- **Supabase**: A free [Supabase](https://supabase.com) project (or local Supabase CLI instance)
- **AI Provider**: At least one API key (e.g., Anthropic, Google Gemini, Groq, OpenAI, OpenRouter) or a local [Ollama](https://ollama.com) installation

---

## Local Development Setup

### 1. Fork and Clone

```bash
git clone https://github.com/<your-username>/Makkari-ai.git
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

Fill in your Supabase URL, Anon Key, Service Role Key, and a strong `ENCRYPTION_SECRET` (32+ characters, e.g., `openssl rand -base64 32`). Never commit `.env.local`.

### 4. Apply Database Migrations

Apply the SQL migrations in `supabase/migrations/` in chronological order via the Supabase SQL Editor or Supabase CLI. See [docs/SUPABASE_SETUP.md](./docs/SUPABASE_SETUP.md) for step-by-step instructions.

### 5. Start the Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Repository Structure

| Directory / File | Purpose |
| --- | --- |
| `app/` | Next.js App Router pages (`(auth)`, `(dashboard)`) and API routes (`app/api/`) |
| `components/` | React UI components (`chat/`, `artifacts/`, `layout/`, `models/`, `settings/`) |
| `lib/ai/` | Core AI runtime: providers, discovery, capability truth layer, canonical event bus, memory, tools, MCP |
| `lib/store/` | Zustand state stores (`use-chat-store.ts`, `use-model-store.ts`, `use-settings-store.ts`, etc.) |
| `lib/supabase/` | Supabase client, server, and middleware helpers |
| `skills/` | Modular `skill.md` definitions loaded dynamically at runtime |
| `supabase/migrations/` | PostgreSQL schema, RLS policies, and storage bucket migrations |
| `scratch/` | Automated verification and regression test scripts |
| `docs/` | Architecture, database, MCP, security, and setup documentation |

---

## Verification & Testing

Before opening a pull request, run the following checks:

```bash
# 1. TypeScript typecheck
npx tsc --noEmit

# 2. Production build
npm run build

# 3. ESLint
npm run lint

# 4. Automated regression test suites
npx tsx scratch/run_all_tests.ts
```

> **Note:** Several files currently contain pre-existing `@typescript-eslint/no-explicit-any` lint errors and one assertion in `scratch/test_chat_scroll_container.ts` is being updated. Make sure your own changes introduce **zero** new lint errors or TypeScript issues.

---

## Pull Request Process

1. Create a feature or fix branch from `main` (e.g., `feat/my-feature` or `fix/scroll-bug`).
2. Keep changes focused and minimal—avoid unrelated formatting or architecture changes.
3. Follow [Conventional Commits](https://www.conventionalcommits.org/) for commit messages (`feat:`, `fix:`, `docs:`, `chore:`, `test:`).
4. Update relevant documentation (`README.md`, `docs/`, or `.env.example`) if you add environment variables, API routes, or features.
5. Open a Pull Request using the PR template and link any related issue.

---

## Beginner-Friendly Contribution Opportunities

Looking for a place to start? Here are **12 genuine, codebase-grounded tasks** ideal for first-time contributors:

1. **Replace `any` types in `types/puter.d.ts`** — Replace the 4 `@typescript-eslint/no-explicit-any` occurrences in `types/puter.d.ts` with proper TypeScript interfaces.
2. **Clean up unused imports in `app/(dashboard)/chat/[id]/page.tsx`** — Remove unused `ProviderId`, `Share2`, `Check`, and `Copy` imports flagged by ESLint.
3. **Fix `scratch/test_chat_scroll_container.ts` assertion** — Inspect why `h-[calc(100vh-3.5rem)] overflow-hidden` fails against `app/(dashboard)/chat/[id]/page.tsx` and align the test or layout shell cleanly.
4. **Fix `prefer-const` and unused imports in `scratch/` test files** — Clean up ESLint warnings in `scratch/test_thinking_and_mcp_runtime.ts`, `scratch/test_thinking_events.ts`, `scratch/test_voice_chat_integration.ts`, and `scratch/verify-syntax.mjs`.
5. **Add unit tests for `lib/ai/encryption.ts`** — Write a standalone test verifying `encryptKey` / `decryptKey` round-trip integrity, IV uniqueness, and hint masking (`****`).
6. **Add unit tests for `lib/ai/provider-registry.ts`** — Verify `getProviderConfig` throws on unknown provider IDs and returns valid defaults for all configured providers.
7. **Require `ENCRYPTION_SECRET` in production (`lib/ai/encryption.ts`)** — Update `getEncryptionKey()` to throw an explicit error when `NODE_ENV === 'production'` and `ENCRYPTION_SECRET` is unset, instead of falling back to the dev default.
8. **Capture & contribute UI screenshots for `README.md`** — Take clean screenshots of the Chat workspace, Model Hub, Settings (BYOK), and Artifact Workspace (desktop & mobile) and add them to `docs/images/` + `README.md`.
9. **Add a `health` API endpoint (`app/api/health/route.ts`)** — Create a lightweight `GET /api/health` route returning `{ status: "ok", timestamp }` for Docker `HEALTHCHECK` and uptime monitors.
10. **Standardize `docs/` cross-links** — Audit all markdown files in `docs/` for broken relative links or outdated references to Phase 1 filenames.
11. **Add keyboard shortcut hints to the Chat composer** — Surface `Enter` to send / `Shift+Enter` for newline subtly in `components/chat/chat-box.tsx` without altering the core UI design.
12. **Migrate `scratch/` tests to Node's built-in `node --test` or Vitest** — Create a `npm test` script in `package.json` so contributors can run all passing suites with a single standard command.

---

## Community & Support

- **Bug Reports & Feature Requests**: [GitHub Issues](https://github.com/Kanani-Shubham/Makkari-ai/issues)
- **Questions & Ideas**: [GitHub Discussions](https://github.com/Kanani-Shubham/Makkari-ai/discussions)
- **Security Issues**: See [SECURITY.md](./SECURITY.md)
