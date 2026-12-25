import React from 'react'
import { createRoot } from 'react-dom/client'
import { Excalidraw, exportToBlob, exportToSvg } from '@excalidraw/excalidraw'

window.EXCALIDRAW_ASSET_PATH = '/dsh-excalidraw/editor/'

function summarizeSelection(elements, selectedIds) {
  const active = Array.isArray(elements) ? elements.filter(el => el && el.isDeleted !== true) : []
  const textByContainer = new Map()
  for (const el of active) {
    if (el.type === 'text' && el.containerId) {
      textByContainer.set(el.containerId, el.text ?? '')
    }
  }
  const picked = []
  for (const el of active) {
    if (!selectedIds?.[el.id]) continue
    if (el.type === 'text' && el.containerId && selectedIds[el.containerId]) continue
    picked.push({
      id: el.id,
      type: el.type,
      label: el.type === 'text' ? (el.text ?? '') : (textByContainer.get(el.id) ?? ''),
    })
  }
  return picked
}

function EditorApp() {
  const apiRef = React.useRef(null)
  const suppressingChangeRef = React.useRef(false)
  const lastSelectionKeyRef = React.useRef('')
  const lastElementsVersionRef = React.useRef('')

  const postParent = React.useCallback(message => {
    window.parent?.postMessage({ channel: 'dsh-excalidraw', ...message }, window.location.origin)
  }, [])

  React.useEffect(() => {
    const onMessage = event => {
      if (event.origin !== window.location.origin) return
      const data = event.data
      if (!data || data.channel !== 'dsh-excalidraw') return
      const api = apiRef.current
      if (!api) return
      if (data.action === 'load' && data.scene?.type === 'excalidraw') {
        suppressingChangeRef.current = true
        api.updateScene({
          elements: data.scene.elements ?? [],
          appState: data.scene.appState ?? {},
        })
        lastElementsVersionRef.current = (data.scene.elements ?? [])
          .map(el => `${el.id}:${el.version ?? 0}:${el.isDeleted ? 1 : 0}`)
          .join('|')
        setTimeout(() => {
          api.scrollToContent(data.scene.elements ?? [], { fitToContent: true })
          suppressingChangeRef.current = false
        }, 60)
      } else if (data.action === 'clearSelection') {
        api.updateScene({ appState: { selectedElementIds: {} } })
        lastSelectionKeyRef.current = ''
        postParent({ event: 'selection', elements: [] })
      } else if (data.action === 'export' && (data.format === 'svg' || data.format === 'png')) {
        const requestId = data.requestId
        const format = data.format
        ;(async () => {
          try {
            const elements = (api.getSceneElements?.() ?? []).filter(el => el && el.isDeleted !== true)
            const appState = api.getAppState?.() ?? {}
            const files = api.getFiles?.() ?? {}
            const exportAppState = {
              exportBackground: true,
              viewBackgroundColor: appState.viewBackgroundColor ?? '#FCFAF7',
              exportPadding: 24,
            }
            if (format === 'svg') {
              const svgEl = await exportToSvg({ elements, appState: exportAppState, files })
              const svg = new XMLSerializer().serializeToString(svgEl)
              postParent({ event: 'exported', format, requestId, svg })
            } else {
              const blob = await exportToBlob({
                elements,
                appState: exportAppState,
                files,
                mimeType: 'image/png',
              })
              const dataUrl = await new Promise((resolve, reject) => {
                const reader = new FileReader()
                reader.onload = () => resolve(String(reader.result ?? ''))
                reader.onerror = () => reject(reader.error ?? new Error('PNG encoding failed'))
                reader.readAsDataURL(blob)
              })
              postParent({ event: 'exported', format, requestId, dataUrl })
            }
          } catch (error) {
            postParent({
              event: 'exported',
              format,
              requestId,
              error: error instanceof Error ? error.message : String(error),
            })
          }
        })()
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [postParent])

  const handleChange = React.useCallback((elements, appState, files) => {
    const selIds = appState?.selectedElementIds ?? {}
    const selKey = Object.keys(selIds).filter(k => selIds[k]).sort().join(',')
    if (selKey !== lastSelectionKeyRef.current) {
      lastSelectionKeyRef.current = selKey
      postParent({ event: 'selection', elements: summarizeSelection(elements, selIds) })
    }
    if (suppressingChangeRef.current) return
    const versionKey = (elements ?? [])
      .map(el => `${el.id}:${el.version ?? 0}:${el.isDeleted ? 1 : 0}`)
      .join('|')
    if (versionKey === lastElementsVersionRef.current) return
    lastElementsVersionRef.current = versionKey
    postParent({
      event: 'change',
      scene: {
        type: 'excalidraw',
        version: 2,
        source: 'dsh-excalidraw',
        elements,
        appState: {
          viewBackgroundColor: appState?.viewBackgroundColor ?? '#FCFAF7',
          gridSize: appState?.gridSize ?? null,
        },
        files: files ?? {},
      },
    })
  }, [postParent])

  return (
    <div style={{ width: '100%', height: '100%' }}>
      <Excalidraw
        excalidrawAPI={api => {
          apiRef.current = api
          postParent({ event: 'ready' })
        }}
        langCode="zh-CN"
        onChange={handleChange}
        UIOptions={{
          canvasActions: {
            saveToActiveFile: false,
            loadScene: false,
            export: { saveFileToDisk: true },
          },
        }}
      />
    </div>
  )
}

createRoot(document.getElementById('root')).render(<EditorApp />)
