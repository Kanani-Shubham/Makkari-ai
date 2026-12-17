# Makkari AI — Codebase Evidence Matrix
**Document ID**: `/hackthon_docs/evidence_matrix.md`  
**Purpose**: Comprehensive audit matrix linking every technical claim in the submission documents directly to concrete files, line numbers, and implementation artifacts.

---

## Technical Evidence Verification Table

| # | Major Claim in Submission | Evidence Source File | Exact Code Location | Verified Status | Can Be Claimed in Submission? | Auditor Notes |
|---|---|---|---|---|---|---|
| **1** | **Local AI Model Execution via Local Daemon** | `lib/ai/providers/ollama.ts` | Lines 14–96, 248–420 | `[IMPLEMENTED]` | **YES** | Connects to `127.0.0.1:11434`, pulls models, streams responses, extracts `<think>` reasoning tags. |
| **2** | **Multi-Turn State Machine Tool Loop** | `lib/ai/runtime/query-engine.ts` | Lines 74–200, 320–495 | `[IMPLEMENTED]` | **YES** | Complete state machine loop: generates, parses XML tool calls, executes tools in parallel, appends results, and re-invokes model. |
| **3** | **Execution Budget & Loop Detection Guardrails** | `lib/ai/runtime/turn-limits.ts` | Lines 10–70 | `[IMPLEMENTED]` | **YES** | Enforces `maxToolCalls`, `maxIterations`, and tracks duplicate call signatures (`name:args`) to prevent infinite recursion. |
| **4** | **Pure-TypeScript PDF Parser (Zero-Binary)** | `lib/files/parsers/pdf-parser.ts` | Lines 7–100, 200–350 | `[IMPLEMENTED]` | **YES** | Uses Node.js `zlib` stream inflation; extracts text, pages, structural sections, and links with zero native C++ binaries. Native ARM64 safe. |
| **5** | **RFC 4180 CSV Tokenizer & Schema Inference** | `lib/files/parsers/csv-parser.ts` | Lines 20–100, 150–260 | `[IMPLEMENTED]` | **YES** | Automated delimiter detection (commas, tabs, pipes, semicolons), column type detection, null counting, and summary generation. |
| **6** | **13 In-Memory File Intelligence Tools** | `lib/ai/tools/builtin/file-tools.ts` | Lines 11–485 | `[IMPLEMENTED]` | **YES** | 13 tools registered in `allFileTools`: schema, metadata, rows, pagination, section extraction, search, filter, sort, aggregate, duplicates. |
| **7** | **Interactive Live Artifact Studio** | `components/artifacts/artifact-workspace.tsx` | Lines 25–180 | `[IMPLEMENTED]` | **YES** | Multi-file code editor, live iframe preview, responsive desktop/tablet/mobile toggles, and JSZip export. |
| **8** | **Strict CSP Sandboxing for AI Code** | `components/artifacts/artifact-preview.tsx` | Lines 25–65 | `[IMPLEMENTED]` | **YES** | Enforces strict CSP header in iframe: `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'`. |
| **9** | **Capability Truth Layer (Hallucination Barrier)**| `lib/ai/capability/truth-layer.ts` | Lines 50–160 | `[IMPLEMENTED]` | **YES** | Evaluates Tool Exists → Enabled → Model Supports → User Authorized → Connected before injecting into system prompt. |
| **10** | **Client BYOK Key Encryption (AES-256-GCM)** | `lib/ai/encryption.ts` | Lines 8–64 | `[IMPLEMENTED]` | **YES** | PBKDF2 (100k rounds SHA-256) + AES-GCM Web Crypto; plaintext keys are never stored in Supabase. |
| **11** | **3-Tier Persistent Memory Engine** | `lib/ai/memory/memory-search.ts` & `memory-service.ts` | Lines 40–120 | `[IMPLEMENTED]` | **YES** | Tokenized candidate filtering with SQL ILIKE, multi-signal relevance scoring, project-level context scoping with Supabase RLS. |
| **12** | **Model Context Protocol (MCP) Client** | `lib/ai/mcp/client-manager.ts` & `canva-auth.ts` | Lines 20–140 | `[IMPLEMENTED]` | **YES** | Conforms to modern MCP spec; remote tool discovery, JSON-RPC HTTP/SSE transport, Canva & GitHub OAuth integrations. |
| **13** | **14 Modular Domain Skills** | `skills/*/skill.md` & `lib/ai/skills/manifest.ts` | Lines 1–22 | `[IMPLEMENTED]` | **YES** | 14 skill definitions; generates lightweight `<available_skills>` prompt manifest in <10ms without dumping full files. |
| **14** | **Multi-Provider Cloud Adapters** | `lib/ai/providers/` | All 6 adapter files | `[IMPLEMENTED]` | **YES** | Production adapters for Gemini, Groq, OpenAI, Anthropic, OpenRouter, and Puter with error normalization and streaming. |
| **15** | **Streaming Voice Engine & Catalog** | `lib/ai/voice/voice-engine.ts` | Lines 50–120 | `[IMPLEMENTED]` | **YES** | WebRTC/audio streaming architecture, dynamic voice catalog discovery, and fluid visualizer orb. |
| **16** | **Qualcomm AI Hub Model Integration** | Planned (ONNX Runtime QNN Provider) | `detail_project.md` Sec 23 | `[PLANNED]` | **YES, as Planned Target** | Must be explicitly labeled as the active Snapdragon adaptation target architecture, not claimed as pre-existing code. |
| **17** | **Snapdragon 45 TOPS NPU Acceleration** | Planned (Windows 11 ARM64 QNN Execution) | `detail_project.md` Sec 22 | `[PLANNED]` | **YES, as Hardware Target**| Must be positioned as the intended target platform optimization. |
| **18** | **Hardware Benchmarking on Snapdragon HP PCs** | Physical Testing (In Progress) | `detail_project.md` Sec 39 | `[MEASUREMENT IN PROGRESS]`| **NO (State: Not Yet Measured)** | Do NOT invent numeric latency/battery numbers. Explicitly declare: "Benchmark not yet measured; hardware profiling in progress." |
| **19** | **On-Device Vector Embedding Engine** | Planned (all-MiniLM / bge-small on NPU) | `detail_project.md` Sec 24 | `[PLANNED]` | **YES, as Planned Roadmap** | Upgrades existing token-based memory search to local NPU vector cosine similarity. |
| **20** | **Production User Downloads / Customers** | None | N/A | `[NON-EXISTENT]` | **NO (FORBIDDEN)** | Never claim commercial customer numbers or fake download statistics. |
