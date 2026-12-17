# Makkari AI — Pitch Presentation PPTX Specification
**Document ID**: `/hackthon_docs/presentation_ppt.md`  
**Purpose**: Production blueprint for building the 12-slide PowerPoint presentation (`.pptx`) for the Qualcomm Snapdragon® AI Lab Build & Present Challenge.

---

## 1. Global Master Slide & Canvas Settings

- **Slide Dimensions**: Widescreen 16:9 (`13.333 inches × 7.500 inches` / `33.867 cm × 19.050 cm`)
- **Default Resolution**: 1920 × 1080 px at 144 DPI
- **Slide Margin Safe Zone**:
  - Top Margin: `0.60 inches` (1.52 cm)
  - Bottom Margin: `0.60 inches` (1.52 cm)
  - Left Margin: `0.80 inches` (2.03 cm)
  - Right Margin: `0.80 inches` (2.03 cm)
- **Global Theme Palette**:
  - Background: Dark Space Slate (`#0A0F1D`)
  - Container / Card Surface: Obsidian Grey (`#111827`)
  - Card Border: Subtle Slate (`#1F2937`)
  - Text Primary: Pure Snow (`#F9FAFB`)
  - Text Secondary: Muted Fog (`#9CA3AF`)
  - Primary Accent: Snapdragon Coral (`#E11D48`)
  - Secondary Accent: Electric Cyan (`#06B6D4`)
  - Indigo Accent: Neural Indigo (`#6366F1`)
- **Global Font Hierarchy**:
  - Title Font: `Inter` or `Segoe UI Variable Display` (Bold, 36–44 pt)
  - Section Header: `Inter` or `Segoe UI` (Semi-bold, 13 pt, All-caps, Tracking: 2.0 pt, Color: `#06B6D4`)
  - Body Text: `Inter` or `Segoe UI Variable Text` (Regular, 14–16 pt, Line spacing: 1.25)
  - Code / Metrics Font: `JetBrains Mono` or `Consolas` (Medium, 12–14 pt)

---

## 2. Slide-by-Slide PPTX Build Guide

---

### Slide 1: Title & Hero
- **Layout**: Full-bleed hero layout with right-hand workspace visual container.
- **Header Badge**:
  - Position: `X: 0.80", Y: 0.70", W: 4.50", H: 0.35"`
  - Text: `QUALCOMM SNAPDRAGON® AI LAB 2026 | HP PC TRACK`
  - Style: Rounded pill shape (Radius: 10px), Background: `#1E1B4B`, Text: `#A5B4FC`, 10pt Bold.
- **Main Title**:
  - Position: `X: 0.80", Y: 1.40", W: 6.20", H: 1.20"`
  - Text: `Makkari AI`
  - Style: 56pt Bold, `#FFFFFF`.
- **Subtitle**:
  - Position: `X: 0.80", Y: 2.65", W: 6.20", H: 0.90"`
  - Text: `The Private Edge AI Workspace for Snapdragon®-Powered HP PCs`
  - Style: 22pt Semi-bold, `#06B6D4`.
- **Value Cards (3 Stacked Horizontal Cards)**:
  - Position: `X: 0.80", Y: 3.80", W: 6.00", H: 2.70"`
  - Card 1: `⚡ 45 TOPS Hexagon NPU Target` — Dedicated on-device INT4 tensor acceleration.
  - Card 2: `📂 Zero-Binary Document Engines` — Pure TypeScript PDF & CSV file intelligence.
  - Card 3: `🔒 100% Offline Data Sovereignty` — Confidential code and data never leave device.
  - Style: Card fill `#111827`, border 1px solid `#1F2937`, padding `0.20"`.
- **Hero Graphic Container (Right Pane)**:
  - Position: `X: 7.20", Y: 1.20", W: 5.33", H: 5.40"`
  - Content: Clean mockup screenshot of Makkari AI dark mode interface showing active local model badge and artifact workspace split view.
- **Footer**:
  - Position: `X: 0.80", Y: 6.75", W: 11.73", H: 0.35"`
  - Text: `Developer: Shubham Kanani | GitHub: Kanani-Shubham/Makkari-ai | Hardware: HP OmniBook X / EliteBook Ultra`
- **Animation**: Subtle fade-in of Title followed by staggered wipe-down of the 3 Value Cards.
- **Speaker Notes**: Refer to `presentation.md` Slide 1.

---

### Slide 2: The Problem: Cloud-Locked AI
- **Layout**: Two equal comparison columns (Split Screen).
- **Header**:
  - Position: `X: 0.80", Y: 0.60", W: 11.73", H: 0.30"`
  - Text: `THE PROBLEM & INDUSTRY FRICTION`
- **Slide Title**:
  - Position: `X: 0.80", Y: 0.95", W: 11.73", H: 0.60"`
  - Text: `Why Cloud-Centric AI Fails Modern Enterprise & Edge Workflows`
- **Left Column Container (Cloud Vulnerabilities)**:
  - Position: `X: 0.80", Y: 1.80", W: 5.60", H: 4.80"`
  - Style: Fill `#111827`, Top border 3px solid `#E11D48` (Coral Accent), radius 8px.
  - Title: `Cloud-Locked AI Limitations` (20pt Bold, `#F87171`)
  - Items:
    - 🔴 **Data Residency Risk**: Codebases, invoices, and resumes uploaded to third-party clouds.
    - 🔴 **The Offline Blind Spot**: 0% productivity on flights, commutes, or remote locations.
    - 🔴 **Compounding Costs**: High token fees for repeated document queries.
    - 🔴 **Idle Silicon**: Snapdragon Copilot+ 45 TOPS NPU runs at 0% utilization.
- **Right Column Container (Primitive Local GUIs)**:
  - Position: `X: 6.93", Y: 1.80", W: 5.60", H: 4.80"`
  - Style: Fill `#111827`, Top border 3px solid `#6B7280`, radius 8px.
  - Title: `Existing Local AI Interface Gaps` (20pt Bold, `#9CA3AF`)
  - Items:
    - ⚠️ **Shallow Tooling**: Plain text chat boxes with no multi-turn tool loops.
    - ⚠️ **Zero Sandboxed Execution**: Cannot preview or test generated code live.
    - ⚠️ **No Standard Integration**: Lacks Model Context Protocol (MCP) support.
    - ⚠️ **Heavy Environments**: Require multi-gigabyte Python containers on ARM64.
- **Animation**: Fade-in Left Card first, then Right Card.
- **Speaker Notes**: Refer to `presentation.md` Slide 2.

---

### Slide 3: The Solution: Silicon-Aware Edge Workspace
- **Layout**: Top concept banner + 3 vertical feature cards below.
- **Header**: `THE MAKKARI AI SOLUTION`
- **Slide Title**: `Local-First Intelligence Powered by Snapdragon Silicon`
- **Top Concept Banner**:
  - Position: `X: 0.80", Y: 1.70", W: 11.73", H: 0.85"`
  - Style: Fill `#1E1B4B`, border 1px solid `#4338CA`, radius 8px.
  - Text: *"Local by Default, Cloud by Exception — Autonomous edge agent runtime that keeps private code and data on-device while scaling to cloud models only when requested."*
- **Card 1: On-Device NPU Compute**:
  - Position: `X: 0.80", Y: 2.85", W: 3.65", H: 3.80"`
  - Content: Qualcomm AI Hub quantized models (`Llama-3.2-3B`, `Phi-3.5`) executing on 45 TOPS Hexagon NPU.
- **Card 2: Zero-Binary In-Memory Tools**:
  - Position: `X: 4.84", Y: 2.85", W: 3.65", H: 3.80"`
  - Content: 13 built-in file intelligence tools parsing PDFs and CSVs in pure TypeScript without Python.
- **Card 3: Sandboxed Artifact Studio**:
  - Position: `X: 8.88", Y: 2.85", W: 3.65", H: 3.80"`
  - Content: Live interactive HTML/CSS/JS preview in CSP-isolated iframe with multi-viewport testing.
- **Animation**: Top banner fades in, followed by simultaneous bottom card pop-up.
- **Speaker Notes**: Refer to `presentation.md` Slide 3.

---

### Slide 4: Current State: What Makkari Does TODAY
- **Layout**: 2 × 2 grid of verified feature blocks with status badges.
- **Header**: `CURRENT CODEBASE REALITY`
- **Slide Title**: `Production Capabilities Already Running in Makkari AI`
- **Grid Layout**:
  - **Block 1 (Top-Left)**: `Multi-Model Runtime` (`lib/ai/providers/`)
    - Implemented adapters for local Ollama + 6 cloud providers (Gemini, Groq, OpenAI, Anthropic, OpenRouter, Puter).
  - **Block 2 (Top-Right)**: `Multi-Turn QueryEngine Loop` (`lib/ai/runtime/`)
    - State-machine loop: stream → parse XML tool call → execute → append results → re-invoke model.
  - **Block 3 (Bottom-Left)**: `13 In-Memory File Tools` (`lib/files/`)
    - Schema detection, page extraction, sorting, filtering, aggregation, and duplicate detection.
  - **Block 4 (Bottom-Right)**: `Sandboxed Interactive Workspace` (`components/artifacts/`)
    - Live iframe execution with strict CSP, responsive device toggles, and ZIP export.
- **Visual Emphasis**: Each box has a green badge `[VERIFIED IN REPO]`.
- **Speaker Notes**: Refer to `presentation.md` Slide 4.

---

### Slide 5: Architecture & Runtime Foundation
- **Layout**: Horizontal architecture pipeline diagram with callout panel.
- **Header**: `SYSTEM ARCHITECTURE`
- **Slide Title**: `Modular Intelligence Operating System Pipeline`
- **Pipeline Boxes**:
  - Box 1: `Next.js 16 UI` (`ChatBox`, `ArtifactWorkspace`, `ThinkingPanel`)
  - Box 2: `Route Controller` (Auth, Key Decryption, File Resolution)
  - Box 3: `Capability Truth Layer` (Strict tool & model permission barrier)
  - Box 4: `QueryEngine Loop` (Parallel tool dispatch & state machine)
  - Box 5: `Canonical Event Bus` (Typed SSE: `TEXT_DELTA`, `TOOL_RESULT`, `ARTIFACT_CREATE`)
- **Callout Card (Bottom)**:
  - Position: `X: 0.80", Y: 5.30", W: 11.73", H: 1.40"`
  - Text: *"The Capability Truth Layer guarantees that unavailable or unauthenticated tools are never advertised to the model, eliminating agent hallucinations before prompt injection."*
- **Speaker Notes**: Refer to `presentation.md` Slide 5.

---

### Slide 6: AI Engine: Local vs. Cloud Orchestration
- **Layout**: Split decision architecture: Local Silicon Tier vs. Cloud Frontier Tier.
- **Header**: `AI ENGINE ORCHESTRATION`
- **Slide Title**: `Hybrid Routing: Exploiting On-Device Speed with Cloud Scale`
- **Content Blocks**:
  - **Local Silicon Tier (Hexagon NPU)**: Sub-second response, zero network egress, 0 token costs, <10W power draw. Ideal for: Document search, math, file filtering, private code evaluation.
  - **Cloud Frontier Tier (Selective Fallback)**: Gemini 2.5 Flash/Pro, Claude 3.5 Sonnet. Ideal for: 1M+ token context windows, deep web research, cloud MCP connectors.
- **Diagram**: Flowchart showing input classification and routing.
- **Speaker Notes**: Refer to `presentation.md` Slide 6.

---

### Slide 7: Why Snapdragon? Hardware Acceleration Advantage
- **Layout**: 3 feature columns with hardware specification badges.
- **Header**: `SILICON ACCELERATION`
- **Slide Title**: `Transforming Snapdragon HP Laptops into AI Workstations`
- **Columns**:
  - **Column 1: 45 TOPS Hexagon™ NPU**: Runs INT4/INT8 quantized neural networks at under 10W total system power vs. 60W+ discrete GPUs.
  - **Column 2: Unified LPDDR5x Memory**: Up to 64GB unified memory at 8448 MT/s eliminates PCIe bus bottlenecks.
  - **Column 3: Native ARM64 Execution**: Pure TypeScript and WebCrypto engines execute natively on Windows 11 on ARM64 with zero emulation penalty.
- **Notice Badge (Bottom)**: *"Snapdragon hardware profiling on HP OmniBook X is currently in active progress."*
- **Speaker Notes**: Refer to `presentation.md` Slide 7.

---

### Slide 8: Innovation & Competitive Differentiation
- **Layout**: Full-width high-contrast comparison table.
- **Header**: `MARKET INNOVATION`
- **Slide Title**: `How Makkari AI Stands Apart from Existing Tools`
- **Table Structure**:
  - 5 Rows: On-Device Privacy & Offline, Zero-Binary Document Tools, Sandboxed Interactive Canvas, Modern MCP Client, 3-Tier Persistent Memory.
  - 4 Columns: Capability, ChatGPT/Claude Web, Generic Ollama WebUIs, Makkari AI (Snapdragon).
- **Speaker Notes**: Refer to `presentation.md` Slide 8.

---

### Slide 9: Deployment & Universal Accessibility
- **Layout**: Two equal columns: Deployment Architecture & Accessibility Standards.
- **Header**: `DEPLOYMENT & ACCESSIBILITY`
- **Slide Title**: `Optimized for HP Snapdragon PCs (Windows 11 on ARM64)`
- **Content**:
  - Left: Windows on ARM64 native package, one-command setup, automated NPU driver detection.
  - Right: Full keyboard accessibility (`CommandPalette` `Ctrl+K`), fluid voice engine with dynamic audio visualizer, WCAG AA contrast themes.
- **Speaker Notes**: Refer to `presentation.md` Slide 9.

---

### Slide 10: Flagship Demonstration: Air-Gapped Financial Audit
- **Layout**: 5-step visual workflow timeline with outcome badge.
- **Header**: `FLAGSHIP DEMONSTRATION`
- **Slide Title**: `Autonomous Document Audit on an Offline Snapdragon HP Laptop`
- **Steps**:
  - `1. Wi-Fi Off` → `2. Drop PDF/CSV` → `3. Prompt Analysis` → `4. Autonomous Tool Loop` → `5. Sandboxed Dashboard`
- **Outcome Callout**: *"50-page financial PDF and 1,000-row CSV analyzed in seconds. Duplicate payments identified and rendered as an interactive ROI calculator. Zero bytes left the laptop."*
- **Speaker Notes**: Refer to `presentation.md` Slide 10.

---

### Slide 11: Technical Roadmap: Snapdragon NPU Acceleration
- **Layout**: 3 horizontal milestone phases.
- **Header**: `ENGINEERING ROADMAP`
- **Slide Title**: `Honest Technical Progression: From Local Daemon to NPU Silicon`
- **Phases**:
  - **Phase 1: Foundation [IMPLEMENTED]**: Ollama adapter, QueryEngine loop, pure-TS parsers, 13 file tools, sandboxed artifacts.
  - **Phase 2: Snapdragon NPU Integration [ACTIVE / TARGET]**: Qualcomm AI Hub ONNX models (`Llama-3.2-3B`, `Phi-3.5`) via `QNNExecutionProvider`; local 384-dim vector embeddings on NPU.
  - **Phase 3: Ecosystem Horizon [FUTURE]**: Local multimodal screen agent; peer-to-peer encrypted workspace synchronization.
- **Speaker Notes**: Refer to `presentation.md` Slide 11.

---

### Slide 12: Vision & Closing Summary
- **Layout**: Clean closing hero layout with key takeaways and contact/repository links.
- **Header**: `SUMMARY & IMPACT`
- **Slide Title**: `Makkari AI: Private. Autonomous. Powered by Snapdragon.`
- **Content**:
  - Unlocks the 45 TOPS Hexagon NPU for daily user workflows.
  - Guarantees complete data sovereignty for enterprise code and data.
  - Delivers all-day battery efficiency and true offline reliability.
- **Repository Card**:
  - `GitHub: Kanani-Shubham/Makkari-ai` | `License: MIT` | `Qualcomm Snapdragon AI Lab 2026`
- **Speaker Notes**: Refer to `presentation.md` Slide 12.
