<div align="center">

# dsh-canvas

**Multi-Canvas Collaborative Diagramming Monorepo for DeepSeek Harness (DSH)**

Unified Semantic IR · CJK-Aware Auto Layout · 4 Curated Themes · Dual Independent Plugins (`draw.io` + `Excalidraw`)

[简体中文](./README.md) · **English**

[![CI](https://github.com/NoName4Me/dsh-canvas/actions/workflows/ci.yml/badge.svg)](https://github.com/NoName4Me/dsh-canvas/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/NoName4Me/dsh-canvas?include_prereleases&label=release&color=0f766e)](https://github.com/NoName4Me/dsh-canvas/releases)
[![Node](https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![pnpm](https://img.shields.io/badge/pnpm-10.x-F69220?logo=pnpm&logoColor=white)](https://pnpm.io/)
[![License: MIT](https://img.shields.io/badge/License-MIT-1e293b.svg)](./LICENSE)

<br />

<img src="./docs/assets/hero-banner.jpg" alt="dsh-canvas — Structured draw.io diagrams and hand-drawn Excalidraw whiteboards powered by a shared core" width="92%" />

</div>

---

## ✨ Highlights

- **Semantics decoupled from rendering**: The agent outputs a clean, engine-agnostic semantic IR instead of guessing pixel coordinates, raw XML, or edge bends. A shared layout pipeline computes overlap-free coordinates and compound group bounds.
- **CJK-aware typography**: Accurately estimates line wrapping and box dimensions for mixed CJK/Latin text (plus rhombus padding for decisions), and places attached notes clear of nodes and edge corridors.
- **Two independent, mutually exclusive plugins**: Formal engineering diagrams (`@jonge/dsh-drawio`) and lightweight whiteboards (`@jonge/dsh-excalidraw`) ship separately with explicit routing boundaries, session stickiness, and an opt-out ("do not draw") guard.
- **Cohesive design system**: Four restrained themes (`editorial`, `technical`, `warm`, `monochrome`) mapped by semantic role, automatically refining legacy draw.io pastel defaults.
- **Low-noise DSH collaboration UX**:
  - Collapses tool calls inside the thinking trace into **one single live status box** per board.
  - **Deferred auto-open**: Opens the newly created canvas only after the turn finishes, never interrupting mid-turn reasoning.
  - One diagram, one turn-tail card — no ambiguous global header buttons.
  - Resizable split-pane view, live selection sync, optimistic revision locking (`409` conflict protection), and native file export.
- **Same-origin & offline-ready**: Both plugins serve all editor scripts, styles, and fonts locally under a strict `default-src 'self'` CSP with zero external CDN dependencies.

---

## 🧭 Choosing Between the Two Plugins

| Dimension | `@jonge/dsh-drawio` | `@jonge/dsh-excalidraw` |
| :--- | :--- | :--- |
| **Product mindset** | Structured diagramming | Spatial whiteboarding |
| **Best for** | Complex flowcharts/swimlanes, cloud & system architecture, nested containers, UML/sequence, high-density graphs (>15 nodes), formal docs | Concept explanations, brainstorming, wireframes, teaching sketches, lightweight diagrams (≤15 nodes), sticky notes |
| **Default aesthetic** | Crisp vector, professional | Hand-drawn (`sketch`) or crisp vector (`clean`) |
| **Export format** | `.drawio` | `.excalidraw` |
| **HTTP prefix** | `/dsh-drawio` | `/dsh-excalidraw` |
| **Tool namespace** | `drawio_*` | `excalidraw_*` |

> Both plugins can be installed side by side. Once a session creates or activates a board, follow-up edits stick to that engine unless you explicitly ask to switch.

---

## 📐 Supported Diagram Types

Both plugins share the same semantic IR and layout engines across all five types:

| Type (`type`) | Layout Engine | Typical Use Cases |
| :--- | :--- | :--- |
| `flowchart` | ELK (`layered` + orthogonal routing) | Approval flows, branching logic, swimlane phases (`TB` / `LR` / `BT` / `RL`) |
| `architecture` | ELK (`INCLUDE_CHILDREN` compound groups) | Microservices, VPC/network layers, service/storage/queue/gateway topologies |
| `sequence` | Deterministic sequence layout | API calls, OAuth2 callbacks, sync/async/reply/self messages, `alt/loop` frames |
| `mindmap` | Deterministic balanced tree layout | Topic breakdown, product roadmaps, knowledge maps |
| `whiteboard` | Deterministic zone auto-packing | Brainstorming, workshops, concept cards, collision-free sticky notes |

---

## 🏗️ Architecture

Strictly unidirectional dependencies: `packages/*` can be published independently, while plugins bundle internal workspace packages and `elkjs` into standalone `.tgz` archives via `esbuild`.

```mermaid
flowchart LR
  IR["@jonge/dsh-canvas-ir"] --> LAYOUT["@jonge/dsh-canvas-layout"]
  THEME["@jonge/dsh-canvas-theme"] --> LAYOUT
  IR --> DRAWIO["@jonge/dsh-drawio"]
  THEME --> DRAWIO
  LAYOUT --> DRAWIO
  KIT["@jonge/dsh-canvas-kit"] --> DRAWIO
  IR --> EXCAL["@jonge/dsh-excalidraw"]
  THEME --> EXCAL
  LAYOUT --> EXCAL
  KIT --> EXCAL
```

For full design boundaries, IR specification, routing rules, and how to add new canvas plugins, see [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) (Chinese).

---

## 🚀 Quick Start

### 1. Install from GitHub Releases (Zero Config)

Every `v*` tag triggers GitHub Actions to run tests, build standalone `.tgz` archives, and publish them to [GitHub Releases](https://github.com/NoName4Me/dsh-canvas/releases) (**no `.npmrc` or token required**):

```bash
# Formal engineering diagrams (draw.io)
dsh plugin --profile web add https://github.com/NoName4Me/dsh-canvas/releases/download/<tag>/jonge-dsh-drawio-<version>.tgz

# Lightweight whiteboards & sketches (Excalidraw)
dsh plugin --profile web add https://github.com/NoName4Me/dsh-canvas/releases/download/<tag>/jonge-dsh-excalidraw-<version>.tgz
```

> If you previously linked unscoped local dev builds, remove them once first:  
> `dsh plugin --profile web remove dsh-drawio dsh-excalidraw`

### 2. Local Development (No `.tgz` Packing Required)

Requirements: Node.js `>=22`, pnpm `>=10` (versions pinned in `mise.toml`).

```bash
pnpm install
pnpm dev                         # Prepare assets + auto-link both plugins + boot Web DSH
```

Useful flags:

```bash
pnpm dev -- --only excalidraw    # Run only the Excalidraw plugin
pnpm dev -- --only drawio        # Run only the draw.io plugin
pnpm dev -- --profile <name>     # Target a specific DSH profile (default: web)
pnpm dev:link                    # Prepare assets and link without booting DSH
pnpm dev:prepare                 # Prepare drawio/ and editor/ static assets only
```

### 3. Test, Build & Release

```bash
pnpm test                        # Run 4 shared packages + 2 plugins + 5 bilingual fixtures
pnpm build                       # Build standalone .tgz bundles with zero workspace:* leaks

# Cut a release automatically via GitHub Actions
git tag v0.1.0
git push --tags
```

---

## 📦 Workspace Packages

| Path | Package | Responsibility |
| :--- | :--- | :--- |
| [`packages/ir`](./packages/ir) | `@jonge/dsh-canvas-ir` | Semantic IR schema, normalization, and validation (zero deps) |
| [`packages/theme`](./packages/theme) | `@jonge/dsh-canvas-theme` | 4 curated themes, role tokens, and style mappers (zero deps) |
| [`packages/layout`](./packages/layout) | `@jonge/dsh-canvas-layout` | CJK text metrics, `elkjs` compound layout, deterministic engines |
| [`packages/kit`](./packages/kit) | `@jonge/dsh-canvas-kit` | DSH host utilities (atomic writes, locks, same-origin/CSP, guards) |
| [`plugins/dsh-drawio`](./plugins/dsh-drawio) | `@jonge/dsh-drawio` | Offline same-origin draw.io diagramming plugin |
| [`plugins/dsh-excalidraw`](./plugins/dsh-excalidraw) | `@jonge/dsh-excalidraw` | Offline same-origin Excalidraw whiteboard plugin |
| [`fixtures/`](./fixtures) | — | Cross-engine regression fixtures for all 5 bilingual diagram types |

---

## 📄 License & Credits

- Licensed under the [MIT License](./LICENSE) · © 2026 [NoName4Me](https://github.com/NoName4Me)
- Vendored offline draw.io assets in `plugins/dsh-drawio` originate from Apache-2.0 [jgraph/drawio](https://github.com/jgraph/drawio) (pinned & SHA-256 verified from [`@next-ai-drawio/mcp-server`](https://github.com/DayuanJiang/next-ai-draw-io); upstream licenses are preserved).
- `plugins/dsh-excalidraw` integrates MIT-licensed [excalidraw/excalidraw](https://github.com/excalidraw/excalidraw).
