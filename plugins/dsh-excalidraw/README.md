# @jonge/dsh-excalidraw

独立 DSH 白板/草图插件（`/dsh-excalidraw`）：同源离线运行 Excalidraw 编辑器，底层复用 `@jonge/dsh-canvas-ir`、`@jonge/dsh-canvas-theme`、`@jonge/dsh-canvas-layout` 与 `@jonge/dsh-canvas-kit`。

- 适用场景：概念讲解、手绘草图、产品线框、头脑风暴、低密度流程图/导图与自由批注。
- 互斥边界：正式工程图表、复杂多泳道、高密度系统架构与 `.drawio` 导出请使用兄弟插件 `@jonge/dsh-drawio`。

## 安装（GitHub Releases）

```bash
dsh plugin --profile web add https://github.com/NoName4Me/dsh-canvas/releases/download/v1.0.0/jonge-dsh-excalidraw-1.0.0.tgz
```

## 构建

```bash
pnpm --filter "@jonge/dsh-excalidraw" build
```

产物输出至 `dist/jonge-dsh-excalidraw-*.tgz`，已内联全部 `@jonge/dsh-canvas-*`、`elkjs` 与本地静态 Excalidraw 资源，可直接离线安装。
