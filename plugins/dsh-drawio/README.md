# @jonge/dsh-drawio

独立 DSH 工程图表插件（`/dsh-drawio`）：同源离线运行 draw.io 编辑器，底层复用 `@jonge/dsh-canvas-ir`、`@jonge/dsh-canvas-theme`、`@jonge/dsh-canvas-layout` 与 `@jonge/dsh-canvas-kit`。

- 适用场景：正式工程文档、复杂流程图/泳道图、系统与云架构图、多层嵌套分组、时序图、高密度节点与 `.drawio` 文件导出。
- 互斥边界：轻量头脑风暴、手绘草图与自由白板请使用兄弟插件 `@jonge/dsh-excalidraw`。

## 安装（GitHub Releases）

```bash
dsh plugin --profile web add https://github.com/NoName4Me/dsh-canvas/releases/download/v1.1.0/jonge-dsh-drawio-1.1.0.tgz
```

## 构建

```bash
pnpm --filter "@jonge/dsh-drawio" build
```

产物输出至 `dist/jonge-dsh-drawio-*.tgz`，已内联全部 `@jonge/dsh-canvas-*` 与 `elkjs` 依赖，可直接离线安装。
