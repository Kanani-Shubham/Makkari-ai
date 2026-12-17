# Makkari AI — Hackathon Submission Design System
**Visual Identity, Typography, Color Palette, and Layout Specifications**  
**Document ID**: `/hackthon_docs/design_system.md`

---

## 1. Brand Direction & Design Philosophy

The visual identity of Makkari AI for the Snapdragon® AI Lab Challenge reflects:
- **Edge Silicon & Hardware Precision**: Inspired by high-performance neural computing, silicon die architecture, and hardware-accelerated processing.
- **Developer-Native & High-Contrast**: Clean, high-legibility developer aesthetic reminiscent of state-of-the-art terminal and IDE tooling.
- **Purposeful Minimalism**: Eliminates gratuitous glowing orbs, generic robot vectors, and decorative fluff in favor of sharp architectural diagrams, data-dense metrics, and authentic code representations.
- **Independent Identity**: Avoids infringing on or copying official Qualcomm or HP logos while maintaining visual harmony with Snapdragon Copilot+ PC hardware aesthetics (deep space slates, electric cyan, and clean performance red accents).

---

## 2. Color Palette (Exact Hexadecimal Values)

| Role | Color Name | HEX Code | RGB | Usage Description |
|---|---|---|---|---|
| **Background (Dark)** | Space Void Slate | `#0A0F1D` | `rgb(10, 15, 29)` | Primary presentation and document dark background |
| **Surface Level 1** | Obsidian Charcoal | `#111827` | `rgb(17, 24, 39)` | Cards, diagram container blocks, table rows |
| **Surface Level 2** | Deep Midnight | `#1E293B` | `rgb(30, 41, 59)` | Interactive elements, elevated badges, hover states |
| **Border / Stroke** | Subtle Slate Border | `#1F2937` | `rgb(31, 41, 55)` | Structural outlines, table dividers, card strokes |
| **Border Active** | Cyan Glow Border | `#06B6D4` | `rgb(6, 182, 212)` | Active states, selected tabs, highlighted architecture nodes |
| **Primary Accent** | Snapdragon Coral | `#E11D48` | `rgb(225, 29, 72)` | Hardware focus callouts, NPU acceleration tags, primary buttons |
| **Secondary Accent** | Electric Cyan | `#06B6D4` | `rgb(6, 182, 212)` | Data pipelines, live streaming tags, speed & latency metrics |
| **Tertiary Accent** | Neural Indigo | `#6366F1` | `rgb(99, 102, 241)` | Multi-model orchestration, skill indicators, MCP badges |
| **Text Primary** | Pure Snow | `#F9FAFB` | `rgb(249, 250, 251)` | High-contrast headings, active values, primary reading text |
| **Text Secondary** | Muted Silver | `#9CA3AF` | `rgb(156, 163, 175)` | Subtitles, descriptions, secondary metadata, table headers |
| **Text Tertiary** | Dark Muted | `#6B7280` | `rgb(107, 114, 128)` | Footers, disabled controls, captions, timestamp metadata |
| **Status: Success** | Matrix Emerald | `#10B981` | `rgb(16, 185, 129)` | Verified features, test passes, connected local daemon |
| **Status: Warning** | Amber Caution | `#F59E0B` | `rgb(245, 158, 11)` | Partial implementation, budget limits, pending confirmation |
| **Status: Error** | Crimson Alert | `#EF4444` | `rgb(239, 68, 68)` | Tool failure, connection dropped, loop detected |

---

## 3. Typography Hierarchy

### Font Families:
- **Primary Headings & UI**: `Inter`, `Segoe UI Variable Display`, or `system-ui`
- **Body & Longform Text**: `Inter`, `Segoe UI Variable Text`, or `sans-serif`
- **Code, Schemas, & Metrics**: `JetBrains Mono`, `Consolas`, `monospace`

### Type Scales & Specifications:

| Level | Size (pt / px) | Weight | Line Height | Letter Spacing | Color |
|---|---|---|---|---|---|
| **Display / Hero Title** | 56pt / 75px | Bold (700) | 1.10 | -0.03em | `#F9FAFB` |
| **Heading 1 (H1)** | 36pt / 48px | Bold (700) | 1.15 | -0.02em | `#F9FAFB` |
| **Heading 2 (H2)** | 24pt / 32px | Semi-bold (600) | 1.20 | -0.01em | `#06B6D4` |
| **Heading 3 (H3)** | 18pt / 24px | Semi-bold (600) | 1.30 | 0.00em | `#F9FAFB` |
| **Section Label (Kicker)**| 11pt / 15px | Bold (700) | 1.00 | +0.15em (Caps) | `#E11D48` |
| **Body Large** | 15pt / 20px | Regular (400) | 1.45 | 0.00em | `#F9FAFB` |
| **Body Medium** | 13pt / 17px | Regular (400) | 1.50 | 0.00em | `#9CA3AF` |
| **Caption / Footnote** | 10pt / 13px | Medium (500) | 1.40 | +0.02em | `#6B7280` |
| **Code Inline** | 12pt / 16px | Medium (500) | 1.20 | -0.01em | `#06B6D4` on `#1E293B` |
| **Code Block** | 11pt / 15px | Regular (400) | 1.50 | 0.00em | `#F9FAFB` on `#0D1117` |

---

## 4. Layout, Spacing, and Geometry

### Margins:
- **Presentation Slides (16:9 Landscape)**:
  - Top: `0.60"` (15 mm)
  - Bottom: `0.60"` (15 mm)
  - Left / Right: `0.80"` (20 mm)
- **PDF Document Pages (Letter / A4)**:
  - Top / Bottom: `0.75"` (19 mm)
  - Left / Right: `0.75"` (19 mm)

### Border Radii:
- **Pills / Status Chips**: `9999px` (Fully rounded)
- **Buttons & Small Controls**: `6px`
- **Cards & Visual Containers**: `10px`
- **Modal Dialogs & Large Panes**: `14px`

### Shadows & Elevation:
- **Level 1 (Subtle Card Depth)**: `0 1px 3px rgba(0, 0, 0, 0.4), 0 1px 2px rgba(0, 0, 0, 0.24)`
- **Level 2 (Active / Floating Container)**: `0 4px 6px -1px rgba(0, 0, 0, 0.5), 0 2px 4px -1px rgba(0, 0, 0, 0.3)`
- **Level 3 (Modal / Command Palette)**: `0 20px 25px -5px rgba(0, 0, 0, 0.6), 0 10px 10px -5px rgba(0, 0, 0, 0.4)`

---

## 5. UI Component & Card Specifications

### 1. Feature Card (Presentation & PDF):
- **Background**: `#111827`
- **Border**: `1px solid #1F2937`
- **Corner Accent**: Optional 3px solid top border (`#E11D48` for Snapdragon NPU, `#06B6D4` for File Intelligence, `#6366F1` for MCP/Agent)
- **Padding**: `16px` to `24px`

### 2. Status Badge / Tag:
- **Structure**: `[Icon] [Label]`
- **Verified / Implemented**: Fill `#064E3B`, Text `#34D399`, Border `1px solid #059669`
- **Active / Target**: Fill `#1E1B4B`, Text `#A5B4FC`, Border `1px solid #4338CA`
- **Planned / Roadmap**: Fill `#374151`, Text `#9CA3AF`, Border `1px solid #4B5563`

### 3. Architecture Diagrams:
- **Node Fill**: `#111827`
- **Node Border**: `1.5px solid #374151` (Active: `#06B6D4`)
- **Connecting Arrows**: Thin solid lines (`1.5px`, `#4B5563`), arrowheads filled `#06B6D4`
- **Label Boxes**: `#1E293B`, 10pt JetBrains Mono, `#E5E7EB`

---

## 6. Screenshot & Media Framing Guidelines

When presenting screenshots of Makkari AI:
1. **Window Frame**: Clean, dark border with three subtle macOS/Windows style control dots (Red `#EF4444`, Amber `#F59E0B`, Green `#10B981`) or a sleek borderless card.
2. **Crop Focus**: Avoid full-desktop screenshots with taskbars or external application windows. Crop strictly to the Makkari workspace boundary.
3. **High Contrast**: Ensure dark mode is active and font rendering is crisp at 200% resolution.
4. **Callout Pins**: Use Cyan (`#06B6D4`) or Coral (`#E11D48`) numbered circular pins (e.g. `❶`, `❷`, `❸`) with matching text callout boxes below the screenshot.
