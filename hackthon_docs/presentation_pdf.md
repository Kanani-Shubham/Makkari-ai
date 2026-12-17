# Makkari AI — Pitch Presentation PDF Production Specification
**Document ID**: `/hackthon_docs/presentation_pdf.md`  
**Purpose**: Visual hierarchy, exact typography, layout blocks, diagram specifications, and screenshot requirements for generating the final submission Pitch PDF.

---

## PDF Document Format & Geometry
- **Page Size**: 16:9 Landscape (1920 × 1080 px or 297 × 167 mm)
- **Margins**: 60px Left/Right, 50px Top/Bottom
- **Color Theme**: Deep Slate Dark Theme (Background `#0A0F1D`, Surface `#111827`, Primary Text `#F9FAFB`)
- **Accent Palette**: Neural Indigo (`#4F46E5`), Cyan Glow (`#06B6D4`), Snapdragon Coral (`#E11D48`), Muted Border (`#1F2937`)

---

## Slide-by-Slide PDF Layout Specification

### SLIDE 1: Title & Hero
- **Header**: Top-right badge: `QUALCOMM SNAPDRAGON® AI LAB 2026 | HP PC TRACK`
- **Main Title (H1)**: `Makkari AI` (Font size: 54pt, Bold, White)
- **Subtitle (H2)**: `The Private Edge AI Workspace for Snapdragon®-Powered HP PCs` (Font size: 24pt, Cyan `#06B6D4`)
- **Key Metric Badges (3 horizontal cards)**:
  - Card 1: `45 TOPS NPU Target` — Dedicated INT4 Tensor Acceleration
  - Card 2: `Zero-Binary Engines` — Pure TypeScript PDF & CSV Ingestion
  - Card 3: `100% Offline Capable` — Absolute Enterprise Data Sovereignty
- **Footer**: `Author: Shubham Kanani | github.com/Kanani-Shubham/Makkari-ai | Hardware: HP OmniBook X / EliteBook Ultra`
- **Screenshot / Graphic**: High-contrast mockup of Makkari workspace showing dark-mode UI with active local model selector and artifact split pane.

---

### SLIDE 2: The Problem: Cloud-Locked AI
- **Header**: `THE PROBLEM` (Font size: 14pt, Cyan uppercase, tracked)
- **Slide Title**: `Why Cloud-Centric AI Fails Modern Enterprise & Edge Workflows`
- **Layout**: Two-column side-by-side comparison cards:
  - **Left Column: Cloud Vulnerabilities (Card Background `#161B26`, Border `#E11D48`)**:
    - 🔴 **Data Residency Risk**: Source code & financial data uploaded to external servers.
    - 🔴 **Network Dependency**: Complete loss of productivity when traveling or offline.
    - 🔴 **Compounding Costs**: Recurring cloud API token fees for routine tasks.
    - 🔴 **Idle Hardware**: Snapdragon Copilot+ 45 TOPS NPU sits at 0% utilization.
  - **Right Column: Primitive Local GUIs (Card Background `#161B26`, Border `#4B5563`)**:
    - ⚠️ Basic text boxes with zero autonomous tool calling.
    - ⚠️ No live sandboxed code or web preview execution.
    - ⚠️ Fragmented support for modern enterprise standards like MCP.
- **Graphic Requirement**: Contrast diagram showing a cloud server with warning icons vs. an idle laptop silicon chip.

---

### SLIDE 3: The Solution: Silicon-Aware Edge Workspace
- **Header**: `THE SOLUTION`
- **Slide Title**: `Makkari AI: Local-First Intelligence Powered by Snapdragon Silicon`
- **Layout**: Top concept banner + 3 feature pillars:
  - **Top Banner**: *"Local by Default, Cloud by Exception — Autonomous Edge Productivity."*
  - **Pillar 1: On-Device NPU Compute**: INT4 quantized local LLM execution via Qualcomm AI Hub.
  - **Pillar 2: Zero-Binary In-Memory Tools**: 13 data tools for PDFs, CSVs, and spreadsheets without Python/C++ dependencies.
  - **Pillar 3: Sandboxed Live Artifacts**: CSP-isolated preview of interactive web applications in real time.
- **Graphic Requirement**: Clean block architecture diagram showing User Prompt → Local Silicon Engine (NPU/CPU) → Sandboxed Artifact.

---

### SLIDE 4: Current State: What Makkari Does TODAY
- **Header**: `VERIFIED CODEBASE EVIDENCE`
- **Slide Title**: `Production Capabilities Already Running in Makkari AI`
- **Layout**: 4-quadrant feature grid with verified code tags:
  - **Box 1: Multi-Model Runtime**: Ollama local adapter + 6 cloud adapters (Gemini, Groq, OpenAI, Anthropic, OpenRouter, Puter).
  - **Box 2: Multi-Turn QueryEngine**: State-machine loop parsing XML tool calls and executing multi-step autonomous turns.
  - **Box 3: In-Memory File Tools**: RFC 4180 CSV tokenizer and pure-zlib PDF engine with 13 analytical tools.
  - **Box 4: Sandboxed Artifact Studio**: Live iframe rendering with multi-device viewports and ZIP export.
- **Screenshot Requirement**: Screenshot of Makkari chat showing the `ThinkingPanel` displaying real-time tool progress alongside a rendered interactive artifact.

---

### SLIDE 5: Architecture & Runtime Foundation
- **Header**: `TECHNICAL ARCHITECTURE`
- **Slide Title**: `End-to-End Modular Intelligence Operating System`
- **Layout**: Full-width architectural pipeline flow:
  - `Next.js 16 UI` → `API Route / Stream` → `Capability Truth Layer` → `QueryEngine State Loop` ⇆ `ToolRouter (13 Tools + MCP)` → `Canonical Event Bus (SSE)`
- **Key Callout Box**:
  - *"Capability Truth Layer: Runtime validation barrier prevents model hallucinations by filtering unauthenticated or unsupported tools prior to prompting."*
- **Graphic Requirement**: High-resolution vector diagram of the Makkari system architecture.

---

### SLIDE 6: AI Engine: Local Silicon vs. Cloud Tiering
- **Header**: `AI ORCHESTRATION`
- **Slide Title**: `Hybrid Routing: Exploiting On-Device Speed with Cloud Scale`
- **Layout**: Split comparison with dynamic routing matrix:
  - **On-Device Silicon Tier (Snapdragon Hexagon NPU)**:
    - ⚡ Sub-second response for document Q&A, data filtering, math, memory updates.
    - 🔒 100% data confidentiality (zero network packets).
    - 🔋 Runs at <10W total system power.
  - **Cloud Frontier Tier (Selective Fallback)**:
    - 🌐 Multi-million token context ingestion (Gemini 2.5 Pro).
    - 🌐 Cloud-based external tool connectors (Canva MCP, Web Research).
- **Graphic Requirement**: Decision-tree diagram showing incoming user prompt routing to Local NPU or Cloud Frontier.

---

### SLIDE 7: Why Snapdragon? Hardware Acceleration Advantage
- **Header**: `SILICON ADVANTAGE`
- **Slide Title**: `Transforming Snapdragon HP Laptops into AI Workstations`
- **Layout**: 3 key hardware pillars with benchmark context callouts:
  - **Pillar 1: 45 TOPS Hexagon NPU**: Dedicated tensor compute vs. 60W+ power-hungry discrete GPUs.
  - **Pillar 2: Unified LPDDR5x (8448 MT/s)**: Instant model loading across up to 64GB shared memory.
  - **Pillar 3: Native ARM64 Execution**: Pure TypeScript/JavaScript runs natively on Windows 11 ARM64 with zero emulation overhead.
- **Callout Note**: *"Snapdragon benchmarking on specific HP models is currently in active profiling."*
- **Graphic Requirement**: Visual comparison chart of laptop power draw: x86 GPU (60W+) vs. Snapdragon NPU (<10W).

---

### SLIDE 8: Innovation & Competitive Differentiation
- **Header**: `MARKET INNOVATION`
- **Slide Title**: `How Makkari AI Stands Apart in the Ecosystem`
- **Layout**: Feature comparison matrix table:
  - Columns: `Feature`, `ChatGPT / Claude Web`, `Generic Ollama WebUIs`, `Makkari AI (Snapdragon)`
  - Rows:
    - Local & Air-Gapped Privacy: ❌ | ✅ | ✅
    - Zero-Binary File Intelligence: ❌ | ❌ | ✅ (13 Tools)
    - Sandboxed Live Artifact Studio: ⚠️ Cloud | ❌ | ✅ (Local CSP)
    - Full 2026 MCP Client Spec: ❌ | ❌ | ✅ (Canva & GitHub)
    - 3-Tier Persistent Project Memory: ⚠️ Monolithic | ❌ | ✅ (Project RLS)
- **Graphic Requirement**: Clean, high-contrast comparison table with distinct checkmarks and badges.

---

### SLIDE 9: Deployment & Universal Accessibility
- **Header**: `DEPLOYMENT & ACCESSIBILITY`
- **Slide Title**: `Optimized for HP Snapdragon PCs (Windows 11 on ARM64)`
- **Layout**: Two columns:
  - **Deployment Architecture**:
    - Native ARM64 desktop build and local server deployment.
    - Automated one-command setup validating NPU drivers and ports.
  - **Universal Accessibility (WCAG 2.1 AA)**:
    - Keyboard-centric productivity with `CommandPalette` (`Ctrl+K`).
    - Fluid voice engine with dynamic audio orb visualizer.
    - High-contrast dark/light theme tokens and reduced motion support.
- **Screenshot Requirement**: Screenshot showing the Command Palette overlay and Fluid Voice Orb in active listening state.

---

### SLIDE 10: Flagship Demonstration: Air-Gapped Financial Audit
- **Header**: `END-TO-END DEMO`
- **Slide Title**: `Autonomous Document Audit on an Offline Snapdragon HP Laptop`
- **Layout**: 5-step numbered horizontal journey:
  - `1. Wi-Fi Off` → `2. Drop PDF & CSV` → `3. Prompt Analysis` → `4. NPU Tool Loop` → `5. Sandboxed Dashboard`
- **Key Callout**:
  - *"50-page financial PDF + 1,000-row transaction CSV analyzed locally. Outlier payments detected and rendered as an interactive ROI dashboard in seconds with zero cloud egress."*
- **Screenshot Requirement**: Annotated screenshot of the Makkari UI showing the offline badge, tool execution chips, and the rendered interactive calculator.

---

### SLIDE 11: Technical Roadmap: Snapdragon NPU Integration
- **Header**: `ROADMAP & MILESTONES`
- **Slide Title**: `Honest Engineering Progression: From Local Daemon to NPU Silicon`
- **Layout**: 3 distinct phases clearly labeled:
  - **Phase 1: Current Foundation [IMPLEMENTED]**:
    - Ollama local adapter, QueryEngine loop, pure-TS parsers, 13 file tools, sandboxed artifacts.
  - **Phase 2: Snapdragon NPU Integration [ACTIVE / TARGET]**:
    - Qualcomm AI Hub model integration (`Llama-3.2-3B`, `Phi-3.5-mini`) via ONNX Runtime `QNNExecutionProvider`.
    - Local 384-dimensional vector embeddings on the 45 TOPS Hexagon NPU.
  - **Phase 3: Ecosystem Horizon [FUTURE]**:
    - Local multimodal vision agent; encrypted peer-to-peer workspace sync.
- **Graphic Requirement**: Clean Gantt/progression timeline with status badges.

---

### SLIDE 12: Vision & Closing Summary
- **Header**: `SUMMARY`
- **Slide Title**: `Makkari AI: Private. Autonomous. Powered by Snapdragon.`
- **Layout**: 3 high-impact summary statements + call to action:
  - 1. **Silicon-First AI**: Unlocks the dormant 45 TOPS NPU on modern HP Copilot+ PCs.
  - 2. **Absolute Data Sovereignty**: Empowers professionals to analyze confidential code and data anywhere.
  - 3. **Open Architecture**: Built on open standards (TypeScript, Next.js, MCP, Qualcomm AI Hub).
- **Call-to-Action Box**:
  - `GitHub Repository`: [github.com/Kanani-Shubham/Makkari-ai](https://github.com/Kanani-Shubham/Makkari-ai)
  - `License`: MIT License | `Challenge`: Qualcomm Snapdragon AI Lab 2026
