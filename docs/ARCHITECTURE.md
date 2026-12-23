# dsh-canvas 架构指导文档

> **仓库地址**：`https://github.com/NoName4Me/dsh-canvas`  
> **共享包命名**：`@jonge/dsh-canvas-{ir,theme,layout,kit}`  
> **首批 DSH 插件**：`@jonge/dsh-drawio`（正式工程图表）、`@jonge/dsh-excalidraw`（轻快白板草图）

本文档用于约束 `dsh-canvas` Monorepo 的分层边界、数据协议、布局规范、视觉系统与插件共存契约，避免后续迭代中出现过度抽象或双插件冲突。

---

## 1. 愿景与非目标

### 愿景
为 DeepSeek Harness（DSH）提供一套**可扩展的多画布协同绘图底座**：
- 底层沉淀引擎无关的 **语义图 IR + 视觉设计 Token + CJK 感知自动布局 + DSH 宿主基础设施**，所有共享包均可独立发布到 npm。
- 上层按“产品心智”拆分为独立的 DSH 插件（`dsh-drawio`、`dsh-excalidraw`，以及未来可扩展的 `dsh-mermaid`、`dsh-flow` 等），每个插件可独立打包成零 `workspace:*` 残留的离线 `.tgz`。
- 统一覆盖五类高频图形态：**流程图 (`flowchart`)、系统架构图 (`architecture`)、时序图 (`sequence`)、思维导图 (`mindmap`)、自由白板 (`whiteboard`)**。

### 非目标（明确不做）
- **不做“万能无损双向同步 IR”**：公共 IR + Layout 只负责 **初稿生成、结构化新增、自动重排**；用户在编辑器内的精细原生操作（draw.io 多页/云图标/自定义控制点，Excalidraw 涂鸦/自由贴图）由各自插件的原生格式持久化与原生编辑工具接管。
- **不强行共享前端编辑器 UI**：draw.io（`iframe` + mxGraph XML）与 Excalidraw（React 组件 + 扁平 JSON）交互机制迥异，各自在同源 `iframe` 中运行并独立桥接，不抽象臃肿的通用画布组件。
- **不用 3D 引擎做通用流程图**：Three.js 不属于本仓库默认底座；若未来需要 3D 拓扑，应作为独立垂直插件接入。

---

## 2. Monorepo 目录拓扑与依赖方向

```text
dsh-canvas/
├── docs/
│   └── ARCHITECTURE.md          # 本指导文档
├── packages/                    # 可独立发包的共享底座 (@jonge/dsh-canvas-*)
│   ├── ir/                      # @jonge/dsh-canvas-ir     语义图 IR Schema / 规范化 / 校验
│   ├── theme/                   # @jonge/dsh-canvas-theme  设计 Token / 角色色板 / 样式映射器
│   ├── layout/                  # @jonge/dsh-canvas-layout CJK 文本度量 / ELK / 专用确定性布局
│   └── kit/                     # @jonge/dsh-canvas-kit    DSH 宿主胶水（原子写/并发锁/同源校验/上下文）
├── plugins/                     # 独立 DSH 插件（各自打包为 standalone .tgz）
│   ├── dsh-drawio/              # @jonge/dsh-drawio        专业工程图插件 (/dsh-drawio)
│   └── dsh-excalidraw/          # @jonge/dsh-excalidraw    白板/草图插件 (/dsh-excalidraw)
├── fixtures/                    # 五类图的跨引擎回归测试集
├── mise.toml                    # Node / pnpm 版本锁定（保持不动）
├── pnpm-workspace.yaml
└── package.json
```

### 严格单向依赖图

```mermaid
flowchart LR
  IR["@jonge/dsh-canvas-ir"] --> LAYOUT["@jonge/dsh-canvas-layout"]
  THEME["@jonge/dsh-canvas-theme"] --> LAYOUT
  IR --> DRAWIO["plugins/dsh-drawio"]
  THEME --> DRAWIO
  LAYOUT --> DRAWIO
  KIT["@jonge/dsh-canvas-kit"] --> DRAWIO
  IR --> EXCAL["plugins/dsh-excalidraw"]
  THEME --> EXCAL
  LAYOUT --> EXCAL
  KIT --> EXCAL
```

- `packages/ir`、`packages/theme`、`packages/kit` 零外部运行时依赖。
- `packages/layout` 仅依赖 `@jonge/dsh-canvas-ir`、`@jonge/dsh-canvas-theme` 与 `elkjs`（使用 `elkjs/lib/elk.bundled.js` 以兼容 Node 24 ESM 与 `esbuild` 打包）。
- 禁止 `packages/*` 反向依赖 `plugins/*`，禁止插件之间互相依赖。

---

## 3. 共享边界：该共享 vs 不该共享

| 层级 | 必须共享（`packages/*`） | 禁止强行共享（留在 `plugins/*`） |
| :--- | :--- | :--- |
| 数据语义 | 五类图的最小公共 IR、角色枚举、引用校验 | 编辑器私有属性（mxGraph 专属 stencil、Excalidraw 涂鸦路径） |
| 排版计算 | CJK 文本换行宽高估算、ELK 分组正交布局、时序/导图/白板确定性布局 | 编辑器内部实时拖拽吸附、撤销重做栈 |
| 视觉系统 | 四套克制主题、角色配色 Token、draw.io  legacy 粉彩色净化 | 编辑器工具栏皮肤与内部 CSS |
| DSH 宿主 | 原子 JSON 写入、会话归属校验、乐观锁 `revision`、同源防护、静态资源 CSP、`pre-step` 选区/禁画守卫 | 各插件专属 HTTP 路由前缀、工具名与 `postMessage` 桥接协议 |

---

## 4. 统一语义 IR 规范（`@jonge/dsh-canvas-ir`）

规范化后的 `DiagramDocument`（`version: 1`）统一覆盖 5 类图：

| 字段 | 说明 | 适用图类型 |
| :--- | :--- | :--- |
| `type` | `'flowchart' \| 'architecture' \| 'sequence' \| 'mindmap' \| 'whiteboard'` | 全部 |
| `title` / `description` | 图表标题与简介 | 全部 |
| `theme` | `'auto' \| 'editorial' \| 'technical' \| 'warm' \| 'monochrome'` | 全部 |
| `direction` | `'TB' \| 'LR' \| 'BT' \| 'RL'` | `flowchart` / `architecture` / `mindmap` |
| `groups[]` | `{ id, label, parentId?, role?, style?, x?, y?, width?, height? }` | `flowchart`（泳道/阶段）、`architecture`（VPC/集群/域）、`sequence`（alt/loop 框）、`whiteboard`（分区 frame） |
| `nodes[]` | `{ id, label, role, groupId?, parentId?, x?, y?, width?, height?, style?, metadata? }` | `flowchart` / `architecture` / `mindmap` / `whiteboard` |
| `edges[]` | `{ id, source, target, label?, kind?, lineStyle?, bidirectional?, style? }` | `flowchart` / `architecture` / `mindmap` / `whiteboard` |
| `participants[]` | `{ id, label, role }` | `sequence` |
| `messages[]` | `{ id, from, to, label, kind: 'sync'\|'async'\|'reply'\|'self', groupId? }` | `sequence` |
| `notes[]` | `{ id, text, targetId?, role, x?, y?, width?, height? }` | 全部（尤其 `whiteboard` 便签/批注） |

### 关键校验不变量
- `groups`、`nodes`、`participants`、`notes` 全局 ID 唯一且仅含安全字符（`^[A-Za-z0-9_.:@-]{1,512}$`）。
- 所有 `parentId`、`groupId`、`source`、`target`、`from`、`to`、`targetId` 必须指向已声明 ID；`parentId` 不得成环。
- 文本字段剔除非法控制字符并限制合理长度，避免 LLM 异常输出破坏序列化。

---

## 5. 自动布局与 CJK 排版规则（`@jonge/dsh-canvas-layout`）

1. **CJK 感知文本度量（`measureTextBox`）**
   - 全角/CJK 字符宽度约 `1.0 * fontSize`，半角 Latin/数字约 `0.58 * fontSize`。
   - 支持显式 `\n` 换行与最大行宽自动折行；`decision` 菱形自动附加尺寸放大系数，防止文字贴边溢出。
2. **分类型布局策略**
   - `flowchart` / `architecture`：优先使用 **ELK（`layered` + `INCLUDE_CHILDREN` + `ORTHOGONAL`）** 计算嵌套分组包围盒与正交连线拐点；若所有节点已显式传入有限 `x`/`y`（兼容旧版坐标直传），则严格保留原始坐标，仅补全尺寸与整体包围盒。
   - `sequence`：确定性布局——参与者横向排布（相邻列消息文本较长时自动加宽间距）、垂直生命线、自上而下有序消息箭头（含自调用折线 `from === to`）及分组框架框体。
   - `mindmap`：基于 `parentId` 或有向边构建树，中心节点居中，`LR` 向右展开，其它方向左右均衡分配分支，计算不重叠子树包络。
   - `whiteboard`：尊重任何已显式定位的元素；未定位的分区和便签/概念卡片自动按多列整洁排布；绑定 `targetId` 的批注紧贴目标节点右侧避让放置。
3. **绝对坐标输出 & 边距归一化**
   - 统一输出全局绝对坐标（`bounds` + 归一化 origin margin = 40px）。
   - draw.io 转换器在写入分组子节点时需按 mxGraph 约定转为**相对于父分组的坐标**；Excalidraw 直接使用绝对坐标并绑定 `containerId` / `boundElements`。

---

## 6. 统一视觉设计系统（`@jonge/dsh-canvas-theme`）

- 四套内置主题：
  - `editorial`（默认 `auto`）：克制纸感，适合金融、法律、战略与通用报告。
  - `technical`：冷灰蓝工程感，适合技术架构、API/系统设计。
  - `warm`：温润米棕，适合教育、科普、生活与教学白板。
  - `monochrome`：低饱和黑白灰，适合正式印刷或严谨评审报告。
- **语义角色全覆盖**：`start`、`end`、`process`、`decision`、`outcome`、`warning`、`note`、`service`、`storage`、`queue`、`client`、`gateway`、`external`、`actor`、`topic`、`subtopic`、`sticky`、`frame`。
- **禁用默认粉彩**：自动净化 draw.io 历史默认色 `#dae8fc`、`#d5e8d4`、`#e1d5e7`、`#fff2cc`、`#f8cecc`，除非用户显式要求并传入 `preserveDrawioPalette: true`。

---

## 7. 多插件共存与意图路由规范

当 `dsh-drawio` 与 `dsh-excalidraw` 同时安装在同一个 DSH 实例中时，靠以下三条规则避免“抢意图”：

1. **工具描述互斥边界（正反双写）**
   - **`dsh-drawio`（`drawio_*`）**：明确声明用于**正式文档交付、复杂流程图/泳道、UML/ER、系统与云架构、多页图表、高密度节点（>15 个）或导出标准 `.drawio`**；明确声明**不用于**头脑风暴白板、自由涂鸦与轻概念草图。
   - **`dsh-excalidraw`（`excalidraw_*`）**：明确声明用于**概念讲解、手绘草图、产品线框、头脑风暴、低密度示意图（≤15 个节点）与自由批注**；明确声明**不用于**复杂泳道、多页工程图表、高密度系统架构或正式 `.drawio` 交付件。
2. **会话/画布粘性**
   - 同一会话内一旦已经激活或创建了某一个画布，后续修改必须锁定当前画布引擎，除非用户明确提出更换引擎重画。
3. **显式禁画守卫**
   - 两插件均通过 `@jonge/dsh-canvas-kit` 的 `explicitlyForbidsDrawing` 在 `agent/pre-step` 中识别“不要画/不用绘图/do not draw”等语句并拦截新建调用。

---

## 8. DSH 插件运行时与独立打包契约

1. **导出契约**：每个插件 `plugin.js` 必须同时提供命名导出（`name`、`inject`、`apply`）与默认导出（`export default { name, inject, apply }`），以兼容 Cordis 不同加载方式。
2. **前端槽位**：使用 `window.__ModuleLoader__.load({ id, factory })` 注册 5 个槽位（并挂载输入框内选区条与消息气泡角标）：
   - `main`（主分栏面板）
   - `<plugin>.conversation`（右侧原生会话槽位）
   - `conversation.chat.turnTail`（回合卡片入口）
   - 输入框内选区条（通过 portal 挂载在 `[data-composer-card]` 内）与已发送选区角标（挂载在 `[data-message-bubble]` 内），不再使用独立的 `conversation.input.dock` 槽位
   - `tool.call.toolview`（工具调用卡片）
   - `conversation.session.header.actions`（会话头部入口，`dsh-drawio` 使用 `order: 20`，`dsh-excalidraw` 使用 `order: 21`）
3. **同源离线与安全策略**：
   - 所有编辑器静态资产均同源挂载（`/dsh-drawio/drawio/*`、`/dsh-excalidraw/editor/*`），启用严格 `default-src 'self'` CSP（无外链 CDN 依赖）。
   - 所有变更 API 强制校验自定义请求头（`x-dsh-drawio: 1` / `x-dsh-excalidraw: 1`）、`Sec-Fetch-Site`、`Origin` 与会话归属。
4. **开发期 vs 发布期分离**
   - **开发期（`pnpm dev`）**：直接从源码运行（`src/plugin.js` 自动兼容 `./drawio` 与 `../drawio`、`./editor` 与 `../editor`），通过 `dsh plugin --profile <name> add link:<plugin-dir>` 自动挂载进本地 DSH profile 并启动 Web 版 DSH；`drawio/` 仅解压一次，`editor/` 软链 CSS/字体并用 `esbuild` 增量 watch 编译。
   - **发布与分发**：推送 `v*` tag 自动触发 `.github/workflows/release.yml` 构建并发布两个 `.tgz` 到 GitHub Releases，用户通过 `dsh plugin --profile web add <Release URL>` 零配置安装。

---

## 9. 未来扩展新插件的标准步骤

新增一个画布形态（例如 `dsh-mermaid`、`dsh-flow`、`dsh-mindmap`）时，只需 4 步：
1. 在 `plugins/<name>/` 下新建独立包，依赖 `@jonge/dsh-canvas-ir`、`@jonge/dsh-canvas-theme`、`@jonge/dsh-canvas-layout`、`@jonge/dsh-canvas-kit`。
2. 编写薄薄一层渲染转换器（`LayoutResult -> 目标引擎原生格式`）与可选的增量编辑逻辑。
3. 使用不同的 HTTP 前缀、请求头、`order` 与互斥工具描述注册 DSH 服务端/前端插件。
4. 在 `fixtures/regression.test.js` 中挂载该转换器，自动获得 5 类双语图的回归保护。
