# Makkari AI: The Private Edge AI Workspace
### Architecture, On-Device Intelligence, and Snapdragon® Optimization Strategy
**Qualcomm Snapdragon® AI Lab Build & Present Challenge (2026)**  
**Submission Category:** Solutions for Snapdragon®-Powered HP PCs

---

## 1. Project Overview

- **Project Title:** Makkari AI — Private Edge AI Workspace for Snapdragon®-Powered HP PCs
- **One-Line Value Proposition:** An on-device AI operating system combining local NPU model execution, zero-binary document intelligence, sandboxed interactive artifacts, and persistent memory for private, offline-capable productivity on Snapdragon HP PCs.
- **Author / Developer:** Shubham Kanani ([GitHub: Kanani-Shubham/Makkari-ai](https://github.com/Kanani-Shubham/Makkari-ai))
- **Track & Hardware Target:** HP OmniBook X / HP EliteBook Ultra (Qualcomm Snapdragon® X Elite / X Plus, Windows 11 on ARM64)

---

## 2. Executive Summary

As enterprise knowledge workers, engineers, and financial analysts increasingly rely on Large Language Models, modern AI interfaces remain overwhelmingly tethered to cloud data centers. This paradigm imposes severe friction: continuous transmission of sensitive business intellectual property, reliance on uninterrupted high-speed internet, unpredictable latency, and ongoing token operating expenditures.

**Makkari AI** is a unified, silicon-aware AI workspace engineered to bring heavy AI workloads directly to the client device. Built with Next.js 16 App Router, TypeScript, React 19, and Supabase, Makkari incorporates a robust local AI execution engine (`OllamaAdapter`), an asynchronous multi-turn tool orchestration loop (`QueryEngine`), a pure-TypeScript zero-binary document intelligence pipeline, and a security-hardened interactive artifact studio.

For the Qualcomm Snapdragon® AI Lab Challenge, Makkari AI outlines a concrete technical adaptation strategy targeting **Snapdragon®-powered HP PCs**. By targeting Qualcomm AI Hub-optimized models (such as Llama-3.2-3B, Phi-3.5-mini, and bge-small embeddings) executed via the Qualcomm Neural Network (QNN) execution provider on the 45 TOPS Hexagon™ NPU, Makkari unlocks zero-cloud-egress data privacy, sub-second tool-augmented reasoning, and true offline capability at exceptional battery efficiency.

---

## 3. The Problem & Industry Challenge

Cloud-centric AI architectures impose four fundamental constraints on modern computing:

1. **Enterprise Data Sovereignty & Confidentiality**: Uploading proprietary codebases, internal financial spreadsheets (CSV/XLSX), and confidential PDF contracts to remote multi-tenant cloud providers creates unacceptable compliance, NDA, and IP leakage liabilities.
2. **Total Connectivity Vulnerability**: Cloud AI models become completely inoperable during flights, remote travel, industrial field visits, and network disruptions.
3. **Underutilized Client Silicon**: Modern Copilot+ PCs equipped with 45 TOPS NPUs frequently run idle while users pay cloud subscription fees for models that could execute efficiently on local silicon.
4. **Shallow Local Tooling**: Existing open-source local LLM clients are primarily simple text wrappers that lack complex agentic tool loops, live sandboxed code previews, and standard enterprise integration protocols like the Model Context Protocol (MCP).

---

## 4. The Makkari AI Solution

Makkari AI provides an extensible local-first intelligence operating system tailored to client hardware capabilities:

```
┌────────────────────────────────────────────────────────────────────────┐
│                        Makkari AI Client Layer                         │
│           (Unified Workspace, Multi-Model Selector, Artifacts)         │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │
            ┌───────────────────────┴───────────────────────┐
            ▼                                               ▼
┌───────────────────────────────┐               ┌───────────────────────────────┐
│     ON-DEVICE EDGE LAYER      │               │       HYBRID CLOUD TIER       │
│    (Snapdragon HP Laptop)     │               │  (Selective Frontier Fallback)│
├───────────────────────────────┤               ├───────────────────────────────┤
│ • 45 TOPS Hexagon NPU Compute │               │ • Gemini 2.5 Flash / Pro      │
│ • Local Llama 3.2 3B (INT4)   │               │ • Anthropic Claude 3.5 Sonnet │
│ • Local Semantic Vector RAG   │               │ • OpenAI GPT-4o               │
│ • Pure TS PDF/CSV Parser      │               │ • Groq High-Speed Cloud LPU   │
│ • Sandboxed Artifact Studio   │               │ • Remote Cloud MCP Servers    │
│ • 100% Offline Data Privacy   │               │ • Deep Web Research Engine    │
└───────────────────────────────┘               └───────────────────────────────┘
```

The system operates on an intelligent routing principle: **Local by Default, Cloud by Exception**. All routine questions, document parsing, statistical data filtering, memory updates, and private code evaluations execute strictly on local silicon. Cloud endpoints are engaged only when the user requests multi-million token context windows or specialized cloud MCP connectors.

---

## 5. Key Implemented Capabilities

### 5.1 Deterministic State-Machine Tool Loop (`QueryEngine`)
Unlike basic single-turn chat interfaces, Makkari's `QueryEngine` (`lib/ai/runtime/query-engine.ts`) implements an asynchronous state-machine loop:
- Stream generation from local or cloud providers.
- Real-time detection and extraction of XML tool calls (`<dots_function_call>`).
- Concurrent parallel execution of tools via `toolRouter`.
- Injection of structured `<tool_result>` boundaries into conversation memory.
- Autonomous re-invocation of the model until a complete final answer is reached.
- Strict budget enforcement (maximum iterations, maximum tool calls) and duplicate call loop detection.

### 5.2 Zero-Binary In-Memory Document Intelligence
Processing files on ARM64 architectures often fails due to complex C++ native binary dependencies or Python environment hurdles. Makkari solves this through pure-TypeScript engines:
- **PDF Extraction Engine (`lib/files/parsers/pdf-parser.ts`)**: Built using native Node.js zlib stream inflation. Extracts page counts, full-text streams, structural sections (e.g., "Experience", "Skills", "Education"), and hyperlinks with zero external native binaries.
- **RFC 4180 CSV Engine (`lib/files/parsers/csv-parser.ts`)**: Features automated delimiter inference (commas, tabs, pipes, semicolons), schema typing, null count detection, and sample value extraction.
- **13 Canonical File Tools**: Provides tools for schema inspection (`file_get_schema`), row pagination (`file_read_rows`), section extraction (`file_get_section`), keyword search (`file_search`), column filtering (`file_filter`), sorting (`file_sort`), numerical aggregation (`file_aggregate`), and duplicate detection (`file_find_duplicates`).

### 5.3 Security-Hardened Sandboxed Artifact Studio
Makkari's `ArtifactWorkspace` allows the AI to generate, edit, bundle, and execute interactive multi-file HTML, CSS, and JavaScript web applications directly in the browser:
- **Live Preview with Strict CSP**: Executed within an isolated iframe governed by `connect-src 'none'; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'`. This prevents generated code from exfiltrating authentication tokens or network data.
- **Multi-Device Viewport Testing**: Instant switching between Desktop, Tablet, and Mobile viewport dimensions.
- **ZIP Packaging**: In-browser bundling and one-click ZIP download via JSZip.

### 5.4 3-Tier Persistent Memory Engine
- **Tier 1 (Turn History)**: Active dialogue turns formatted for the provider.
- **Tier 2 (Conversation Summaries)**: Multi-turn syntheses generated by background post-chat workers.
- **Tier 3 (Persistent User Memories)**: Factual preferences, project contexts, and technical constraints stored with Row-Level Security (RLS) in Supabase. Memories are treated as untrusted context and strictly formatted inside `<user_context>`.

### 5.5 Model Context Protocol (MCP) Integration
Full implementation of the modern Model Context Protocol client specification:
- Streamable HTTP/SSE transport.
- Remote tool discovery and schema validation.
- Four-tier permission enforcement: `READ`, `WRITE`, `DELETE` (requires confirmation), and `EXTERNAL_ACTION` (generates pending user approval cards).

---

## 6. Snapdragon® Architecture & Edge AI Strategy

Snapdragon-powered HP PCs provide a transformative hardware platform for Makkari AI:

| Hardware Attribute | Snapdragon Advantage | Makkari Optimization |
|---|---|---|
| **Qualcomm Hexagon™ NPU** | 45 TOPS dedicated INT4/INT8 tensor acceleration at <10W power. | Offload local LLM inference and semantic embeddings from CPU to NPU. |
| **Qualcomm Oryon™ CPU** | 12 high-performance ARM64 cores with class-leading single-thread IPC. | High-speed zero-binary parsing of multi-megabyte PDFs and CSVs in pure TS. |
| **Unified LPDDR5x Memory** | Up to 64GB unified memory at 8448 MT/s. | Instant model weights ingestion without PCIe data transfer bottlenecks. |
| **Thermal & Battery Profile** | Sustained compute without fan noise or aggressive thermal throttling. | Uninterrupted local document processing and agentic loops during mobile use. |

### Qualcomm AI Hub Integration Strategy
To deploy directly onto Snapdragon silicon, Makkari's local AI roadmap incorporates pre-quantized models from the **Qualcomm AI Hub**:
1. **Local Instruction & Agentic Model**: `Llama-3.2-3B-Instruct` or `Phi-3.5-mini-instruct` compiled for Qualcomm Hexagon via ONNX Runtime with the `QNNExecutionProvider`.
2. **Local Embedding Model**: `all-MiniLM-L6-v2` or `bge-small-en-v1.5` generating 384-dimensional vector embeddings on-device in sub-5ms.
3. **Local Vector Memory (RAG)**: Replaces token-based ILIKE keyword search with an on-device cosine vector similarity cache.

*(Note: Benchmarks on specific Snapdragon HP PC hardware are currently in progress and will be documented upon physical device verification).*

---

## 7. Security, Privacy, and Trust

1. **Local-First Zero Egress**: When operating with local models, conversation prompts, attached confidential documents, and tool execution outputs remain strictly in physical RAM and local disk.
2. **Encrypted Cloud BYOK (Bring-Your-Own-Key)**: For optional cloud providers, API keys are encrypted at rest using PBKDF2 (100,000 rounds of SHA-256) and AES-256-GCM. Plaintext keys are never stored in the database.
3. **Capability Truth Layer**: A runtime evaluation barrier verifies that tools and models actually exist and are executable before advertising them to the model, preventing tool hallucinations.
4. **Sandboxed Code Execution**: Strict CSP sandbox ensures that generated JavaScript code cannot open network sockets or read browser cookies.

---

## 8. Deployment & Accessibility

- **Target OS**: Windows 11 on ARM64 (Snapdragon X Elite / X Plus).
- **Deployment Modalities**:
  - Local Standalone Native Application (packaged via Tauri/Electron ARM64).
  - High-performance local web server running via native Node.js on ARM64.
- **Accessibility & UX**:
  - Full keyboard accessibility via `CommandPalette` (`Ctrl+K` / `Cmd+K`).
  - Native dark and light mode themes adhering to WCAG 2.1 AA contrast standards.
  - Multi-modal streaming voice interaction for hands-free workflow.

---

## 9. Demonstration Workflow

1. **Air-Gapped Document Intelligence**: The user disconnects from all network connections on an HP Snapdragon laptop.
2. **Ingestion of Complex Data**: A 50-page technical PDF and a confidential customer CSV are dropped into the chat.
3. **Autonomous Local Agent Execution**: The user prompts: *"Extract our Q3 margin figures, find anomalies, and aggregate revenue by territory."*
4. **Real-Time Tool Orchestration**: The local model invokes `file_get_schema`, `file_aggregate`, and `file_find_duplicates`, displaying progress in the `ThinkingPanel`.
5. **Interactive Artifact Generation**: The model outputs an interactive, client-side dashboard rendered live in the sandboxed preview studio.
6. **Zero Data Transmission**: The entire workflow completes with zero bytes transferred outside the physical device.

---

## 10. Technical Roadmap

- **Phase 1 (Current / Implemented)**: Unified multi-model runtime, Ollama local adapter, QueryEngine tool loop, zero-binary PDF/CSV parser, 13 file tools, sandboxed artifacts, BYOK AES encryption.
- **Phase 2 (Snapdragon Target / Active Adaptation)**: Packaging Qualcomm AI Hub ONNX models with QNN Execution Provider on Windows on ARM64; local vector embedding engine for on-device RAG.
- **Phase 3 (Post-Challenge Horizon)**: Local multimodal screen agent; peer-to-peer encrypted synchronization across personal Snapdragon devices.

---

## 11. Repository & Verification Information

- **GitHub Repository**: [https://github.com/Kanani-Shubham/Makkari-ai](https://github.com/Kanani-Shubham/Makkari-ai)
- **Primary Source Code References**:
  - Local Provider Adapter: `lib/ai/providers/ollama.ts`
  - Multi-Turn Agent Loop: `lib/ai/runtime/query-engine.ts`
  - Zero-Binary PDF Parser: `lib/files/parsers/pdf-parser.ts`
  - RFC 4180 CSV Engine: `lib/files/parsers/csv-parser.ts`
  - Canonical File Tools: `lib/ai/tools/builtin/file-tools.ts`
  - Sandboxed Preview: `components/artifacts/artifact-preview.tsx`
  - BYOK Encryption: `lib/ai/encryption.ts`
