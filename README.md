<div align="center">

# dsh-canvas

**面向 DeepSeek Harness（DSH）的多画布协同绘图 Monorepo**

统一的语义图 IR · CJK 感知自动布局 · 四套克制视觉主题 · 双画布独立插件（`draw.io` + `Excalidraw`）

**简体中文** · [English](./README.en.md)

[![CI](https://github.com/NoName4Me/dsh-canvas/actions/workflows/ci.yml/badge.svg)](https://github.com/NoName4Me/dsh-canvas/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/NoName4Me/dsh-canvas?include_prereleases&label=release&color=0f766e)](https://github.com/NoName4Me/dsh-canvas/releases)
[![Node](https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![pnpm](https://img.shields.io/badge/pnpm-10.x-F69220?logo=pnpm&logoColor=white)](https://pnpm.io/)
[![License: MIT](https://img.shields.io/badge/License-MIT-1e293b.svg)](./LICENSE)

<br />

<img src="./docs/assets/hero-banner.jpg" alt="dsh-canvas — Structured draw.io diagrams and hand-drawn Excalidraw whiteboards powered by a shared core" width="92%" />

</div>

---

## ✨ 核心特性

- **语义与渲染解耦**：Agent 只需输出引擎无关的高层语义图 IR，不必心算像素坐标、XML 或连线拐点；底层由统一的布局引擎算出无重叠坐标与分组包围盒。
- **CJK 感知排版**：针对中英文混排估算换行宽度与菱形决策框留白，并自动避让节点与连线区域放置关联便签。
- **双插件互斥共存**：正式工程图表（`@jonge/dsh-drawio`）与轻快白板草图（`@jonge/dsh-excalidraw`）独立打包、按需安装；工具描述写明互斥边界，配合会话粘性与显式禁画守卫，避免 Agent 选错引擎。
- **克制、一致的视觉系统**：内置 `editorial`、`technical`、`warm`、`monochrome` 四套语义角色色板，自动净化 draw.io 默认粉彩色。
- **清爽的 DSH 协同交互**：
  - 思考过程中同一画板仅聚合展示 **1 个状态框**（只读/辅助调用不刷屏）。
  - **整轮对话结束后**才自动打开新建画布，不打断模型推理。
  - 移除冗余顶部按钮，所有入口严格一图一卡收口在对应回复末尾。
  - 支持左画布 + 右对话分栏、选区实时回传、乐观并发锁（`revision` 冲突防护）与文件导出。
- **同源离线运行**：两个插件均在严格 `default-src 'self'` CSP 下离线托管全部编辑器静态资产与字体，无外链 CDN 依赖。

---

## 🧭 双插件怎么选？

| 维度 | `@jonge/dsh-drawio` | `@jonge/dsh-excalidraw` |
| :--- | :--- | :--- |
| **产品心智** | 正式工程图表（Diagramming） | 轻快空间白板（Whiteboarding） |
| **适用场景** | 复杂流程图/泳道图、系统与云架构、多层嵌套容器、UML/时序图、高密度节点（>15 个）、正式交付文档 | 概念讲解、头脑风暴、产品线框、教学示意图、低密度图（≤15 个）、自由便签批注 |
| **默认风格** | 规整矢量、克制专业 | 手绘草图（`sketch`）/ 规整矢量（`clean`） |
| **导出格式** | `.drawio` | `.excalidraw` |
| **HTTP 前缀** | `/dsh-drawio` | `/dsh-excalidraw` |
| **工具命名** | `drawio_*` | `excalidraw_*` |

> 两个插件可同时安装：一旦某会话中已创建或打开其中一种画布，后续修改会锁定当前引擎，除非你明确要求切换重画。

---

## 📐 支持的 5 类图形态

两套插件共享同一份语义图 IR 与布局管线，统一覆盖：

| 图类型 (`type`) | 布局引擎 | 典型场景 |
| :--- | :--- | :--- |
| `flowchart` | ELK（`layered` + 正交折线） | 审批流程、业务分支、阶段泳道（`TB` / `LR` / `BT` / `RL`） |
| `architecture` | ELK（`INCLUDE_CHILDREN` 嵌套分组） | 微服务拓扑、VPC/网络分层、服务/存储/队列/网关架构 |
| `sequence` | 确定性时序布局 | API 调用、OAuth2 回调、异步/返回/自调用消息与 `alt/loop` 框 |
| `mindmap` | 确定性平衡树布局 | 方案拆解、产品路线图、知识体系梳理 |
| `whiteboard` | 确定性分区自动排布 | 头脑风暴、方案讨论、自由概念卡片与防重叠便签 |

---

## 🏗️ 架构概览

严格保持单向依赖，`packages/*` 可独立发布到 npm，上层插件通过 `esbuild` 打包为自包含 `.tgz`：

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

详细分层边界、IR 规范、共存路由策略与新增插件指南见 [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)。

---

## 🚀 快速开始

### 1. 直接安装到 DSH（推荐，零配置直链）

每次推送 `v*` tag 后，GitHub Actions 会自动测试、打包并发布两个自包含 `.tgz` 到 [GitHub Releases](https://github.com/NoName4Me/dsh-canvas/releases)（**无需配置 `.npmrc` 或 Token**）：

```bash
# 安装正式工程图表插件（draw.io）
dsh plugin --profile web add https://github.com/NoName4Me/dsh-canvas/releases/download/<tag>/jonge-dsh-drawio-<version>.tgz

# 安装轻快白板草图插件（Excalidraw）
dsh plugin --profile web add https://github.com/NoName4Me/dsh-canvas/releases/download/<tag>/jonge-dsh-excalidraw-<version>.tgz
```

> 若此前在本机用旧的无 scope 名称挂过本地开发链接，请先清理一次：  
> `dsh plugin --profile web remove dsh-drawio dsh-excalidraw`

### 2. 本地开发联调（无需打 `.tgz`）

要求：Node.js `>=22`、pnpm `>=10`（仓库内置 `mise.toml` 锁定版本）。

```bash
pnpm install
pnpm dev                         # 准备资源 + 自动 link 两个插件 + 启动 Web 版 DSH
```

常用开发选项：

```bash
pnpm dev -- --only excalidraw    # 仅联调 Excalidraw 插件
pnpm dev -- --only drawio        # 仅联调 draw.io 插件
pnpm dev -- --profile <name>     # 指定目标 DSH profile（默认 web）
pnpm dev:link                    # 仅准备静态资源并 link，不启动服务
pnpm dev:prepare                 # 仅准备 drawio/ 与 editor/ 静态资源
```

### 3. 测试、构建与发版

```bash
pnpm test                        # 运行 4 个共享包 + 2 个插件 + 5 份双语回归测试
pnpm build                       # 打包两份零 workspace:* 残留的离线 .tgz

# 推送 tag 自动触发 GitHub Actions 发布 Release
git tag v0.1.0
git push --tags
```

---

## 📦 Monorepo 包清单

| 目录 | 包名 | 职责 |
| :--- | :--- | :--- |
| [`packages/ir`](./packages/ir) | `@jonge/dsh-canvas-ir` | 语义图 IR Schema、规范化与校验（零依赖） |
| [`packages/theme`](./packages/theme) | `@jonge/dsh-canvas-theme` | 四套视觉主题、角色色板与双端样式映射（零依赖） |
| [`packages/layout`](./packages/layout) | `@jonge/dsh-canvas-layout` | CJK 文本度量、`elkjs` 分组正交布局与专用确定性布局 |
| [`packages/kit`](./packages/kit) | `@jonge/dsh-canvas-kit` | DSH 宿主基础设施（原子写、并发锁、同源/CSP 防护、禁画守卫） |
| [`plugins/dsh-drawio`](./plugins/dsh-drawio) | `@jonge/dsh-drawio` | 离线同源 draw.io 工程图表插件 |
| [`plugins/dsh-excalidraw`](./plugins/dsh-excalidraw) | `@jonge/dsh-excalidraw` | 离线同源 Excalidraw 白板草图插件 |
| [`fixtures/`](./fixtures) | — | 5 类中英双语图的跨引擎布局回归测试集 |

---

## 📄 许可与致谢

- 本项目基于 [MIT License](./LICENSE) 开源 · © 2026 [NoName4Me](https://github.com/NoName4Me)
- `plugins/dsh-drawio` 内置的离线 draw.io 编辑器资产来自 Apache-2.0 协议的 [jgraph/drawio](https://github.com/jgraph/drawio)（经由 [`@next-ai-drawio/mcp-server`](https://github.com/DayuanJiang/next-ai-draw-io) 固定版本归档并校验 SHA-256，原始许可证保留在产物目录中）。
- `plugins/dsh-excalidraw` 集成 MIT 协议的 [excalidraw/excalidraw](https://github.com/excalidraw/excalidraw)。
