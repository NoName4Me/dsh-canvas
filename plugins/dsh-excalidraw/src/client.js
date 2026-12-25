window.__ModuleLoader__.load({
  id: '@jonge/dsh-excalidraw',
  factory(require) {
    var module = { exports: {} };
    var exports = module.exports;
    const React = require('react');
    const ReactDOM = (() => {
      try { return require('react-dom'); } catch { return null; }
    })();
    const h = React.createElement;
    const PANEL_ID = 'dsh-excalidraw';
    const CHAT_SLOT = 'dsh-excalidraw.conversation';
    const PREFIX = '/dsh-excalidraw';
    const CanvasSelection = React.createContext(null);
    const TOOL_NAMES = [
      'excalidraw_create',
      'excalidraw_get_selection',
      'excalidraw_get_diagram',
      'excalidraw_edit',
      'excalidraw_open',
    ];
    const CREATE_TOOLS = ['excalidraw_create'];
    const RESULT_TOOLS = ['excalidraw_create', 'excalidraw_open', 'excalidraw_edit'];
    const STORAGE_KEY = 'dsh-canvas.excalidraw.boards.v1';
    const SELECTION_DEBOUNCE_MS = 140;
    const SAVE_DEBOUNCE_MS = 800;

    const CSS = `
      .dc-excal-root { display:flex; width:100%; height:100%; min-width:0; min-height:0;
        overflow:hidden; background:var(--dsw-alias-bg-base,#fff); color:var(--dsw-alias-text-primary,#111); }
      .dc-excal-left { display:flex; flex:0 1 auto; flex-direction:column; min-width:0; min-height:0;
        background:var(--dsw-alias-bg-base,#fff); }
      .dc-excal-head { display:flex; flex:0 0 auto; align-items:center; gap:8px; min-height:48px;
        padding:6px 12px; box-sizing:border-box; border-bottom:1px solid var(--dsw-alias-border-secondary,#ddd);
        background:linear-gradient(180deg,var(--dsw-alias-bg-elevated,#fff),var(--dsw-alias-bg-base,#fbfbfa)); }
      .dc-excal-title { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:15px;
        font-weight:650; letter-spacing:-.01em; }
      .dc-excal-meta { margin-left:auto; color:var(--dsw-alias-text-secondary,#555); font-size:12px; white-space:nowrap; }
      .dc-excal-status { display:flex; align-items:center; gap:8px; min-height:30px; padding:0 12px;
        box-sizing:border-box; border-bottom:1px solid var(--dsw-alias-border-secondary,#eee);
        color:var(--dsw-alias-text-secondary,#555); font-size:12px; }
      .dc-excal-dot { width:7px; height:7px; border-radius:50%; background:#c58b00; }
      .dc-excal-dot[data-ready="true"] { background:#15803d; }
      .dc-excal-error { color:#b42318; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .dc-excal-frame-wrap { position:relative; flex:1; min-height:0; background:#fcfaf7; }
      .dc-excal-frame { display:block; width:100%; height:100%; border:0; background:#fff; }
      .dc-excal-split { width:8px; cursor:col-resize; touch-action:none; flex:0 0 8px;
        background:var(--dsw-alias-border-secondary,#e6e8eb); }
      .dc-excal-split:hover { background:var(--dsw-alias-bg-hover,#ececec); }
      .dc-excal-chat { display:flex; flex:1 0 min(320px,48%); flex-direction:column; min-width:0; min-height:0;
        background:var(--dsw-alias-bg-elevated,#fff); }
      .dc-excal-chat-bar { display:flex; align-items:center; min-height:48px; padding:0 16px;
        gap:10px; box-sizing:border-box; border-bottom:1px solid var(--dsw-alias-border-secondary,#ddd);
        font-size:13px; }
      .dc-excal-chat-body { position:relative; flex:1; min-height:0; overflow:hidden; }
      .dc-excal-chat-content { position:absolute; inset:0; display:flex; flex-direction:column; min-width:0; }
      .dc-excal-chat-content [data-conversation-content] { height:100%; min-width:0; }
      .dc-excal-chat-content [data-conversation-scroll] { min-height:0; overflow-y:auto; }
      .dc-excal-chat-content [data-composer-seat] { position:sticky; bottom:0; flex:none; }
      .dc-excal-selection-dock { display:flex; flex-wrap:wrap; align-items:center; gap:6px; padding:0 10px 0 8px; margin-top:-2px; margin-bottom:-4px; }
      .dc-excal-selection-chip, .dc-excal-sent-selection { display:inline-flex; min-width:0; max-width:100%;
        box-sizing:border-box; align-items:center; gap:6px; padding:3px 4px 3px 10px; border:1px solid #d4b96a;
        border-radius:5px; color:#423618; background:#fdf6dc; font-size:12px; line-height:1.4; }
      .dc-excal-sent-selection { display:flex; width:max-content; margin:5px 16px 0 auto; padding:4px 8px; user-select:none; }
      [data-message-bubble] > .dc-excal-sent-selection { max-width:calc(100% + 8px); margin:-4px 0 6px -8px; padding:2px 8px; white-space:nowrap; }
      .dc-excal-selection-chip > span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .dc-excal-selection-chip button { flex:none; display:grid; place-items:center; width:26px; height:26px;
        border:0; border-radius:5px; background:transparent; color:inherit; cursor:pointer; }
      .dc-excal-selection-chip button:hover { background:#f5e6ad; }
      .dc-excal-action { border:0; border-radius:6px; background:transparent; color:#7c4a1d;
        padding:5px 8px; cursor:pointer; font:inherit; white-space:nowrap; }
      .dc-excal-action:hover { background:var(--dsw-alias-bg-hover,#f8efe4); }
      .dc-excal-action:disabled { cursor:default; opacity:.55; }
      .dc-excal-empty { display:flex; flex-direction:column; align-items:center; justify-content:center;
        gap:12px; width:100%; height:100%; padding:24px; box-sizing:border-box; text-align:center; }
      .dc-excal-card { border:1px solid var(--dsw-alias-border-secondary,#d9dde3); border-radius:12px;
        padding:12px 14px; margin:8px 0; background:var(--dsw-alias-bg-elevated,#fff);
        box-shadow:0 1px 2px rgba(15,23,42,.04),0 8px 24px rgba(15,23,42,.035); }
      .dc-excal-card-row { display:flex; align-items:center; gap:10px; }
      .dc-excal-card-title { font-weight:600; min-width:0; overflow-wrap:anywhere; }
      .dc-excal-card-copy { margin-top:4px; color:var(--dsw-alias-text-secondary,#666); font-size:12px; }
      .dc-excal-card button.dc-excal-action { border:1px solid #e2c8a2; border-radius:8px;
        background:#fbf4e9; color:#6d421a; padding:5px 10px; font-size:12px; font-weight:600; }
      .dc-excal-card button.dc-excal-action:hover { background:#f5e7d0; }
      @media (max-width: 720px) {
        .dc-excal-head { flex-wrap:wrap; }
        .dc-excal-title { flex-basis:100%; }
        .dc-excal-meta { margin-left:0; margin-right:auto; }
      }
    `;

    function ensureStyles() {
      if (typeof document === 'undefined' || !document.head) return;
      if (document.querySelector('style[data-dsh-excalidraw-css]') !== null) return;
      const style = document.createElement('style');
      style.dataset.dshExcalidrawCss = '';
      style.textContent = CSS;
      document.head.appendChild(style);
    }

    function boundedBoard(value) {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
      if (typeof value.boardId !== 'string'
        || typeof value.sessionId !== 'string'
        || !Number.isSafeInteger(value.revision)
        || typeof value.title !== 'string') return undefined;
      return {
        boardId: value.boardId.slice(0, 64),
        sessionId: value.sessionId.slice(0, 512),
        revision: Math.max(1, value.revision),
        pageId: typeof value.pageId === 'string' ? value.pageId.slice(0, 128) : 'scene-1',
        pageName: typeof value.pageName === 'string' ? value.pageName.slice(0, 200) : value.title.slice(0, 200),
        title: value.title.slice(0, 200),
      };
    }

    function readStoredBoards() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw === null) return new Map();
        const value = JSON.parse(raw);
        const boards = new Map();
        if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
          for (const item of Object.values(value)) {
            const board = boundedBoard(item);
            if (board !== undefined) boards.set(board.sessionId, board);
          }
        }
        return boards;
      } catch {
        return new Map();
      }
    }

    const listeners = new Set();
    const storedBoards = readStoredBoards();
    let latestBoard;
    function persistBoards() {
      try {
        const value = {};
        for (const [sessionId, board] of storedBoards) value[sessionId] = board;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
      } catch {
        // Ignore storage errors in private browsing.
      }
    }
    const boardStore = {
      notify() {
        for (const listener of [...listeners]) listener();
      },
      getSnapshot() { return latestBoard; },
      getForSession(sessionId) {
        return typeof sessionId === 'string' ? storedBoards.get(sessionId) : undefined;
      },
      subscribe(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      publish(next) {
        latestBoard = next;
        if (next === undefined) storedBoards.clear();
        else storedBoards.set(next.sessionId, next);
        persistBoards();
        this.notify();
      },
      activate(value, { preserveRevision = false } = {}) {
        const next = boundedBoard(value);
        if (next === undefined) return false;
        const current = storedBoards.get(next.sessionId);
        if (current?.boardId === next.boardId
          && current.revision > next.revision
          && preserveRevision) return false;
        if (current?.boardId === next.boardId && current.revision === next.revision && current.title === next.title) {
          latestBoard = current;
          return false;
        }
        this.publish(next);
        return true;
      },
      note(value) {
        const next = boundedBoard(value);
        if (next === undefined) return;
        const current = storedBoards.get(next.sessionId);
        if (current?.boardId === next.boardId && current.revision >= next.revision) return;
        this.publish(next);
      },
    };

    function useBoard(sessionId) {
      const [, refresh] = React.useState(0);
      React.useEffect(() => boardStore.subscribe(() => refresh(value => value + 1)), []);
      return typeof sessionId === 'string'
        ? boardStore.getForSession(sessionId)
        : boardStore.getSnapshot();
    }

    const selectionSyncControllers = new Map();
    function registerSelectionSyncController(sessionId, boardId, controller) {
      selectionSyncControllers.set(sessionId, { boardId, controller });
    }
    function unregisterSelectionSyncController(sessionId, controller) {
      if (selectionSyncControllers.get(sessionId)?.controller === controller) {
        selectionSyncControllers.delete(sessionId);
      }
    }
    function currentSelectionSyncController(sessionId) {
      return typeof sessionId === 'string'
        ? selectionSyncControllers.get(sessionId)?.controller
        : undefined;
    }
    function canGateCanvasSubmit(event, input, session, draft) {
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.repeat) return false;
      if (event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return false;
      if (session?.running || input?.phase !== 'plain') return false;
      return !String(draft ?? '').trimStart().startsWith('/');
    }

    function apiUrl(board, suffix = '') {
      return `${PREFIX}/api/excalidraw/boards/${encodeURIComponent(board.boardId)}${suffix}`;
    }

    async function readJsonResponse(response) {
      const value = await response.json().catch(() => undefined);
      if (!response.ok) {
        const error = new Error(
          typeof value?.message === 'string' ? value.message : `白板请求失败（${response.status}）。`,
        );
        error.code = value?.code;
        error.status = response.status;
        error.details = value?.details;
        throw error;
      }
      return value;
    }

    async function fetchBoard(board, { etag = '' } = {}) {
      const headers = etag ? { 'if-none-match': etag } : undefined;
      const response = await fetch(
        `${apiUrl(board)}?session=${encodeURIComponent(board.sessionId)}`,
        { credentials: 'same-origin', cache: 'no-store', headers },
      );
      if (response.status === 304) return { notModified: true, etag };
      const value = await readJsonResponse(response);
      if (value?.board?.scene?.type !== 'excalidraw') throw new Error('白板响应缺少 Excalidraw 场景。');
      return {
        notModified: false,
        board: value.board,
        etag: response.headers?.get?.('etag') ?? '',
      };
    }

    async function fetchActiveBoard(sessionId) {
      const response = await fetch(
        `${PREFIX}/api/excalidraw/active?session=${encodeURIComponent(sessionId)}`,
        { credentials: 'same-origin', cache: 'no-store' },
      );
      const value = await readJsonResponse(response);
      if (value?.board?.scene?.type !== 'excalidraw') throw new Error('活动白板响应缺少 Excalidraw 场景。');
      return value.board;
    }

    async function activateBoard(board) {
      const response = await fetch(apiUrl(board, '/activate'), {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', 'x-dsh-excalidraw': '1' },
        body: JSON.stringify({ sessionId: board.sessionId }),
      });
      return readJsonResponse(response);
    }

    async function saveBoardScene(board, expectedRevision, scene) {
      const response = await fetch(apiUrl(board), {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', 'x-dsh-excalidraw': '1' },
        body: JSON.stringify({
          sessionId: board.sessionId,
          expectedRevision,
          scene,
        }),
      });
      return (await readJsonResponse(response)).board;
    }

    async function postSelection(board, revision, elements) {
      const response = await fetch(apiUrl(board, '/selection'), {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', 'x-dsh-excalidraw': '1' },
        body: JSON.stringify({
          sessionId: board.sessionId,
          revision,
          pageId: board.pageId,
          elements,
        }),
      });
      return readJsonResponse(response);
    }

    async function openCanvas(board, selectPanel) {
      const activated = await activateBoard(board);
      boardStore.activate(activated);
      selectPanel(PANEL_ID);
    }

    function findBoardCall(snapshot, turn, names, allowPending = false) {
      if (turn === undefined) return undefined;
      const keys = snapshot.locations.getTurn(turn);
      for (let index = keys.length - 1; index >= 0; index -= 1) {
        const node = snapshot.nodes.get(keys[index]);
        if (node?.kind !== 'tool-call') continue;
        const call = node.data.root;
        if (!names.includes(call.call?.name ?? call.name)) continue;
        if (allowPending || (call.kind === 'tool-result' && !call.isError && call.meta?.boardId)) return call;
      }
      return undefined;
    }

    const lastAutoOpened = new Map();
    function useAutoCanvas(props, selectPanel, insideCanvas = false) {
      const running = props.useSession(state => state.running);
      const wasRunningRef = React.useRef(false);
      const calls = props.useChat(snapshot => {
        const turnId = snapshot.timeline.turnOrder.at(-1);
        return {
          createCall: findBoardCall(snapshot, turnId, CREATE_TOOLS, false),
          latestCall: findBoardCall(snapshot, turnId, RESULT_TOOLS, false),
        };
      });
      React.useEffect(() => {
        const { createCall, latestCall } = calls;
        const latestBoard = boundedBoard(latestCall?.meta);
        if (latestBoard?.sessionId === props.sessionId) {
          boardStore.note(latestBoard);
        }
        if (running) {
          wasRunningRef.current = true;
          return;
        }
        if (!wasRunningRef.current) return;
        wasRunningRef.current = false;
        if (createCall === undefined || latestBoard?.sessionId !== props.sessionId) return;
        if (lastAutoOpened.get(props.sessionId) === createCall.callId) return;
        lastAutoOpened.set(props.sessionId, createCall.callId);
        if (!insideCanvas) selectPanel(PANEL_ID);
      }, [calls, running, props.sessionId, selectPanel, insideCanvas]);
    }

    const PRIMARY_CARD_TOOLS = new Set(['excalidraw_create', 'excalidraw_edit']);
    const thinkingCardListeners = new Set();
    const thinkingCards = new Map();
    function notifyThinkingCards() {
      for (const listener of [...thinkingCardListeners]) listener();
    }
    function upsertThinkingCardCall(slotKey, callId, entry) {
      if (!callId) return;
      for (const [key, slot] of thinkingCards) {
        if (key !== slotKey && slot.calls.has(callId)) {
          slot.calls.delete(callId);
          if (slot.ownerCallId === callId) {
            slot.ownerCallId = slot.calls.keys().next().value;
          }
          if (slot.calls.size === 0) thinkingCards.delete(key);
        }
      }
      let slot = thinkingCards.get(slotKey);
      if (!slot) {
        slot = { ownerCallId: callId, calls: new Map() };
        thinkingCards.set(slotKey, slot);
      }
      slot.calls.set(callId, entry);
      if (!slot.ownerCallId || !slot.calls.has(slot.ownerCallId)) {
        slot.ownerCallId = callId;
      }
      notifyThinkingCards();
    }
    function removeThinkingCardCall(callId) {
      if (!callId) return;
      let changed = false;
      for (const [key, slot] of thinkingCards) {
        if (!slot.calls.has(callId)) continue;
        slot.calls.delete(callId);
        if (slot.ownerCallId === callId) {
          slot.ownerCallId = slot.calls.keys().next().value;
        }
        if (slot.calls.size === 0) thinkingCards.delete(key);
        changed = true;
      }
      if (changed) notifyThinkingCards();
    }
    function useThinkingCardSlot(slotKey, callId, entry) {
      const [, refresh] = React.useState(0);
      React.useEffect(() => {
        const listener = () => refresh(v => v + 1);
        thinkingCardListeners.add(listener);
        return () => thinkingCardListeners.delete(listener);
      }, []);
      React.useEffect(() => {
        upsertThinkingCardCall(slotKey, callId, entry);
      }, [slotKey, callId, entry.toolName, entry.phase, entry.isError, entry.meta?.boardId, entry.meta?.revision, entry.meta?.title]);
      React.useEffect(() => () => {
        removeThinkingCardCall(callId);
      }, [callId]);
      const slot = thinkingCards.get(slotKey);
      if (!slot) return { isOwner: true, latest: entry };
      const entries = [...slot.calls.values()];
      return {
        isOwner: slot.ownerCallId === callId,
        latest: entries.at(-1) ?? entry,
      };
    }

    function ExcalidrawEditor({ board, onStatus, controllerRef }) {
      const frameRef = React.useRef(null);
      const boardRef = React.useRef(board);
      const revisionRef = React.useRef(board.revision);
      const loadedRevisionRef = React.useRef(0);
      const readyRef = React.useRef(false);
      const disposedRef = React.useRef(false);
      const pendingSceneRef = React.useRef(null);
      const saveTimerRef = React.useRef(null);
      const selTimerRef = React.useRef(null);
      const savingRef = React.useRef(false);
      const queuedSaveRef = React.useRef(null);
      const latestSceneRef = React.useRef(null);
      const pendingSaveSceneRef = React.useRef(null);
      const dirtyRef = React.useRef(false);
      const dirtyGenerationRef = React.useRef(0);
      const saveConflictRef = React.useRef(false);
      const exportWaitersRef = React.useRef(new Map());
      const exportSeqRef = React.useRef(1);
      const selectionRef = React.useRef([]);
      const selectionSyncedRef = React.useRef(true);
      const deferredClearSyncRef = React.useRef(false);
      const selectionQueueRef = React.useRef(Promise.resolve());
      boardRef.current = board;
      revisionRef.current = board.revision;

      const postToFrame = React.useCallback(message => {
        frameRef.current?.contentWindow?.postMessage(
          { channel: 'dsh-excalidraw', ...message },
          window.location.origin,
        );
      }, []);

      const persistSelection = React.useCallback(async snapshot => {
        try {
          await postSelection(snapshot.board, snapshot.revision, snapshot.elements);
          selectionSyncedRef.current = true;
          if (!disposedRef.current && readyRef.current) {
            onStatus(prev => ({ ...prev, status: '白板已就绪', detail: `选区已同步 · ${snapshot.elements.length} 个元素` }));
          }
        } catch (error) {
          selectionSyncedRef.current = false;
          if (disposedRef.current) return;
          if (error.status === 409) {
            onStatus(prev => ({ ...prev, status: '选区冲突', detail: '选区基于较旧修订，正在等待白板刷新。' }));
          } else {
            onStatus(prev => ({ ...prev, status: '选区同步失败', detail: error.message }));
          }
          throw error;
        }
      }, [onStatus]);

      const queueSelectionSync = React.useCallback((elements, { immediate = false } = {}) => {
        selectionRef.current = elements;
        selectionSyncedRef.current = false;
        const snapshot = {
          board: { ...boardRef.current },
          revision: revisionRef.current,
          elements,
        };
        if (selTimerRef.current !== null) clearTimeout(selTimerRef.current);
        if (immediate) {
          selTimerRef.current = null;
          const attempt = selectionQueueRef.current.then(() => persistSelection(snapshot));
          selectionQueueRef.current = attempt.catch(() => undefined);
          return attempt;
        }
        selTimerRef.current = setTimeout(() => {
          selTimerRef.current = null;
          const attempt = selectionQueueRef.current.then(() => persistSelection(snapshot));
          selectionQueueRef.current = attempt.catch(() => undefined);
        }, SELECTION_DEBOUNCE_MS);
        return selectionQueueRef.current;
      }, [persistSelection]);

      const clearSelection = React.useCallback(({ deferSync = false } = {}) => {
        if (selTimerRef.current !== null) clearTimeout(selTimerRef.current);
        selTimerRef.current = null;
        selectionRef.current = [];
        onStatus(prev => ({ ...prev, selection: [] }));
        if (deferSync) {
          deferredClearSyncRef.current = true;
          selectionSyncedRef.current = false;
        } else {
          deferredClearSyncRef.current = false;
        }
        postToFrame({ action: 'clearSelection' });
        if (!deferSync) {
          void queueSelectionSync([], { immediate: true }).catch(() => undefined);
        }
      }, [onStatus, postToFrame, queueSelectionSync]);

      const flushDeferredClearSync = React.useCallback(() => {
        if (!deferredClearSyncRef.current) return;
        deferredClearSyncRef.current = false;
        if (selectionRef.current.length === 0) {
          void queueSelectionSync([], { immediate: true }).catch(() => undefined);
        }
      }, [queueSelectionSync]);

      const loadLatest = React.useCallback(async () => {
        try {
          onStatus(prev => ({ ...prev, status: '正在载入白板…', detail: '' }));
          const fetched = await fetchBoard(boardRef.current);
          if (disposedRef.current || fetched.notModified) return;
          const fresh = fetched.board;
          revisionRef.current = fresh.revision;
          loadedRevisionRef.current = fresh.revision;
          latestSceneRef.current = fresh.scene;
          pendingSaveSceneRef.current = null;
          dirtyRef.current = false;
          saveConflictRef.current = false;
          queuedSaveRef.current = null;
          boardStore.activate(fresh);
          if (Array.isArray(fresh.selection?.elements) && fresh.selection.elements.length > 0
            && selectionRef.current.length === 0 && !deferredClearSyncRef.current) {
            selectionSyncedRef.current = false;
            void queueSelectionSync([], { immediate: true }).catch(() => undefined);
          }
          if (readyRef.current) {
            postToFrame({ action: 'load', scene: fresh.scene });
            onStatus({ status: '白板已就绪', detail: '', selection: selectionRef.current });
          } else {
            pendingSceneRef.current = fresh.scene;
          }
        } catch (error) {
          if (!disposedRef.current) {
            onStatus(prev => ({ ...prev, status: '载入失败', detail: error.message }));
          }
        }
      }, [onStatus, postToFrame, queueSelectionSync]);

      const flushSave = React.useCallback(async (scene, generation = dirtyGenerationRef.current) => {
        if (saveConflictRef.current) return;
        if (savingRef.current) {
          queuedSaveRef.current = { scene, generation };
          return;
        }
        savingRef.current = true;
        onStatus(prev => ({ ...prev, status: '正在保存…', detail: '' }));
        try {
          const saved = await saveBoardScene(boardRef.current, revisionRef.current, scene);
          if (disposedRef.current) return;
          revisionRef.current = saved.revision;
          loadedRevisionRef.current = saved.revision;
          latestSceneRef.current = saved.scene;
          boardRef.current = { ...boardRef.current, revision: saved.revision };
          if (dirtyGenerationRef.current === generation) {
            dirtyRef.current = false;
            pendingSaveSceneRef.current = null;
          }
          boardStore.activate(saved);
          if (selectionRef.current.length > 0) {
            void queueSelectionSync(selectionRef.current, { immediate: true }).catch(() => undefined);
          }
          onStatus(prev => ({ ...prev, status: '白板已就绪', detail: `已保存修订 ${saved.revision}` }));
        } catch (error) {
          if (disposedRef.current) return;
          if (error.status === 409) {
            saveConflictRef.current = true;
            onStatus(prev => ({ ...prev, status: '版本冲突', detail: error.message }));
          } else {
            onStatus(prev => ({ ...prev, status: '保存失败', detail: error.message }));
          }
        } finally {
          savingRef.current = false;
          if (queuedSaveRef.current !== null && !disposedRef.current && !saveConflictRef.current) {
            const next = queuedSaveRef.current;
            queuedSaveRef.current = null;
            void flushSave(next.scene, next.generation);
          }
        }
      }, [onStatus, queueSelectionSync]);

      const exportFormat = React.useCallback(format => {
        if (!readyRef.current || disposedRef.current) {
          return Promise.reject(new Error('白板编辑器尚未就绪。'));
        }
        const requestId = `exp-${exportSeqRef.current++}`;
        return new Promise((resolve, reject) => {
          const timer = window.setTimeout(() => {
            exportWaitersRef.current.delete(requestId);
            reject(new Error(`导出 ${format.toUpperCase()} 超时。`));
          }, 8000);
          exportWaitersRef.current.set(requestId, { resolve, reject, timer });
          postToFrame({ action: 'export', format, requestId });
        });
      }, [postToFrame]);

      React.useEffect(() => {
        disposedRef.current = false;
        const mountedBoard = { ...board };
        const controller = {
          reloadLatest: () => void loadLatest(),
          hasSelection: () => selectionRef.current.length > 0,
          clearSelection,
          flushDeferredClearSync,
          getScene: () => latestSceneRef.current,
          exportFormat,
          hasUnsyncedSelection: () => !selectionSyncedRef.current || selTimerRef.current !== null || deferredClearSyncRef.current,
          ensureCurrentSelection: () => {
            deferredClearSyncRef.current = false;
            return queueSelectionSync(selectionRef.current, { immediate: true });
          },
        };
        controllerRef.current = controller;
        registerSelectionSyncController(board.sessionId, board.boardId, controller);
        return () => {
          if (dirtyRef.current && !saveConflictRef.current && pendingSaveSceneRef.current !== null) {
            const sceneToSave = pendingSaveSceneRef.current;
            dirtyRef.current = false;
            pendingSaveSceneRef.current = null;
            try {
              void fetch(apiUrl(mountedBoard), {
                method: 'PUT',
                credentials: 'same-origin',
                keepalive: true,
                headers: { 'content-type': 'application/json', 'x-dsh-excalidraw': '1' },
                body: JSON.stringify({
                  sessionId: mountedBoard.sessionId,
                  expectedRevision: revisionRef.current,
                  scene: sceneToSave,
                }),
              }).catch(() => undefined);
            } catch {
              // Ignore keepalive rejection on teardown.
            }
          }
          for (const waiter of exportWaitersRef.current.values()) {
            clearTimeout(waiter.timer);
            waiter.reject(new Error('白板已关闭。'));
          }
          exportWaitersRef.current.clear();
          disposedRef.current = true;
          controllerRef.current = null;
          unregisterSelectionSyncController(board.sessionId, controller);
        };
      }, [board.boardId, board.sessionId, clearSelection, controllerRef, exportFormat, flushDeferredClearSync, loadLatest, queueSelectionSync]);

      React.useEffect(() => {
        if (board.revision === loadedRevisionRef.current && latestSceneRef.current !== null) return;
        if (dirtyRef.current && loadedRevisionRef.current > 0 && board.revision > loadedRevisionRef.current) {
          saveConflictRef.current = true;
          onStatus(prev => ({
            ...prev,
            status: '版本冲突',
            detail: '白板有来自模型或其他窗口的新修订；本地编辑仍保留，尚未覆盖。',
          }));
          return;
        }
        void loadLatest();
      }, [board.boardId, board.revision, loadLatest, onStatus]);

      React.useEffect(() => {
        const onMessage = event => {
          if (event.origin !== window.location.origin) return;
          if (event.source !== frameRef.current?.contentWindow) return;
          const data = event.data;
          if (!data || data.channel !== 'dsh-excalidraw') return;
          if (data.event === 'ready') {
            readyRef.current = true;
            const scene = pendingSceneRef.current ?? latestSceneRef.current;
            if (scene) {
              pendingSceneRef.current = null;
              postToFrame({ action: 'load', scene });
            }
            onStatus(prev => ({ ...prev, status: '白板已就绪', detail: '' }));
            return;
          }
          if (data.event === 'exported') {
            const waiter = exportWaitersRef.current.get(data.requestId);
            if (!waiter) return;
            clearTimeout(waiter.timer);
            exportWaitersRef.current.delete(data.requestId);
            if (data.error) waiter.reject(new Error(data.error));
            else waiter.resolve(data);
            return;
          }
          if (data.event === 'selection') {
            const elements = Array.isArray(data.elements) ? data.elements : [];
            if (elements.length === 0 && deferredClearSyncRef.current) {
              selectionRef.current = [];
              onStatus(prev => ({ ...prev, selection: [] }));
              return;
            }
            if (elements.length > 0) deferredClearSyncRef.current = false;
            onStatus(prev => ({ ...prev, selection: elements }));
            void queueSelectionSync(elements).catch(() => undefined);
            return;
          }
          if (data.event === 'change' && data.scene?.type === 'excalidraw') {
            latestSceneRef.current = data.scene;
            pendingSaveSceneRef.current = data.scene;
            dirtyRef.current = true;
            dirtyGenerationRef.current += 1;
            const generation = dirtyGenerationRef.current;
            clearTimeout(saveTimerRef.current);
            saveTimerRef.current = setTimeout(() => {
              saveTimerRef.current = null;
              void flushSave(data.scene, generation);
            }, SAVE_DEBOUNCE_MS);
          }
        };
        window.addEventListener('message', onMessage);
        return () => {
          window.removeEventListener('message', onMessage);
          clearTimeout(saveTimerRef.current);
          clearTimeout(selTimerRef.current);
        };
      }, [flushSave, onStatus, postToFrame, queueSelectionSync]);

      return h('div', { className: 'dc-excal-frame-wrap' },
        h('iframe', {
          ref: frameRef,
          className: 'dc-excal-frame',
          title: board.title || 'Excalidraw 白板',
          src: `${PREFIX}/editor/index.html`,
          referrerPolicy: 'no-referrer',
        }),
      );
    }

    function FixedChatConversationView(props) {
      return props.renderSlot('conversation.session', { view: 'chat' });
    }

    function ExcalidrawSelectionChip({ cells, clear }) {
      const preview = cells.slice(0, 2).map(el => el.label || el.id).join('、');
      const extra = cells.length > 2 ? ` 等 ${cells.length} 项` : '';
      return h('div', { className: 'dc-excal-selection-chip' },
        h('span', { role: 'status' }, `白板选区：${preview}${extra}`),
        h('button', {
          type: 'button',
          'aria-label': '清空选区',
          title: '清空选区',
          onClick: () => clear?.(),
        }, '×'),
      );
    }

    function useComposerSelectionDock(chatRootRef, hasSelection) {
      const hostElRef = React.useRef(null);
      const [dockHost, setDockHost] = React.useState(null);
      React.useEffect(() => {
        const root = chatRootRef.current;
        if (root === null || !hasSelection || typeof document === 'undefined') {
          hostElRef.current?.remove();
          setDockHost(null);
          return undefined;
        }
        const ensureHost = () => {
          const card = root.querySelector('[data-composer-card]');
          if (card === null) {
            hostElRef.current?.remove();
            setDockHost(current => current === null ? current : null);
            return;
          }
          let host = hostElRef.current;
          if (host === null) {
            host = document.createElement('div');
            host.className = 'dc-excal-selection-dock';
            host.dataset.excalidrawSelectionDock = '';
            hostElRef.current = host;
          }
          const inputAnchor = [...card.children]
            .find(child => child !== host && child.querySelector('[data-composer-input]') !== null) ?? null;
          if (host.parentElement !== card || (inputAnchor !== null && host.nextElementSibling !== inputAnchor)) {
            card.insertBefore(host, inputAnchor);
          }
          setDockHost(current => current === host ? current : host);
        };
        ensureHost();
        const observer = new MutationObserver(ensureHost);
        observer.observe(root, { childList: true, subtree: true });
        return () => {
          observer.disconnect();
          hostElRef.current?.remove();
        };
      }, [chatRootRef, hasSelection]);
      return dockHost;
    }

    function sentSelectionCounts(snapshot) {
      const counts = new Map();
      for (const node of snapshot.nodes.values()) {
        const source = node.kind === 'context' ? node.data.source : undefined;
        const location = node.location;
        if (source?.kind !== PANEL_ID || location.kind !== 'step') continue;
        const count = source.selectedCellCount;
        if (!Number.isSafeInteger(count) || count < 1 || count > 512) continue;
        const keys = snapshot.locations.getStep(location.turn.turn, location.step.step);
        let prompt;
        for (const key of keys) {
          const candidate = snapshot.nodes.get(key);
          if ((candidate?.kind === 'user' || candidate?.kind === 'steering')
            && candidate.data.seq < node.data.seq
            && (prompt === undefined || candidate.data.seq > prompt.data.seq)) prompt = candidate;
        }
        if (prompt !== undefined) counts.set(prompt.key, count);
      }
      return counts;
    }

    function latestNodeSeq(snapshot, predicate) {
      let max = -1;
      for (const node of snapshot.nodes.values()) {
        if (!predicate(node)) continue;
        const seq = node.data?.seq;
        if (typeof seq === 'number' && seq > max) max = seq;
      }
      return max;
    }

    function useClearSelectionOnSend(sessionId, session, useChat) {
      const prevRef = React.useRef({
        sessionId: undefined,
        running: false,
        userSeq: -1,
        contextSeq: -1,
        pendingIds: new Set(),
      });
      const timerRef = React.useRef(undefined);
      const snapshot = useChat(value => value);
      const userSeq = latestNodeSeq(snapshot, node => node?.kind === 'user' || node?.kind === 'steering');
      const contextSeq = latestNodeSeq(snapshot, node => node?.kind === 'context' && node.data?.source?.kind === PANEL_ID);
      const running = session?.running === true;
      const pendingList = Array.isArray(session?.pendingSubmissions)
        ? session.pendingSubmissions
          .filter(item => item?.placement !== 'queued' && typeof item?.requestId === 'string')
          .map(item => item.requestId)
        : [];
      const pendingKey = pendingList.join('\0');
      React.useEffect(() => {
        const pendingIds = new Set(pendingKey === '' ? [] : pendingKey.split('\0'));
        const prev = prevRef.current;
        if (prev.sessionId !== sessionId) {
          if (timerRef.current !== undefined) {
            clearTimeout(timerRef.current);
            timerRef.current = undefined;
          }
          prevRef.current = { sessionId, running, userSeq, contextSeq, pendingIds };
          return;
        }
        const hasNewPending = [...pendingIds].some(id => !prev.pendingIds.has(id));
        const hasNewUser = userSeq > prev.userSeq;
        const hasNewContext = contextSeq > prev.contextSeq;
        const startedRunning = !prev.running && running;
        const stoppedRunning = prev.running && !running;
        prevRef.current = { sessionId, running, userSeq, contextSeq, pendingIds };
        const controller = currentSelectionSyncController(sessionId);
        if (hasNewPending || hasNewUser || startedRunning) {
          if (controller?.hasSelection?.() === true) {
            if (hasNewContext) {
              if (timerRef.current !== undefined) {
                clearTimeout(timerRef.current);
                timerRef.current = undefined;
              }
              controller.clearSelection({ deferSync: false });
            } else {
              controller.clearSelection({ deferSync: true });
              if (timerRef.current !== undefined) clearTimeout(timerRef.current);
              timerRef.current = window.setTimeout(() => {
                timerRef.current = undefined;
                currentSelectionSyncController(sessionId)?.flushDeferredClearSync?.();
              }, 2500);
            }
          }
        }
        if (hasNewContext || stoppedRunning) {
          if (timerRef.current !== undefined) {
            clearTimeout(timerRef.current);
            timerRef.current = undefined;
          }
          controller?.flushDeferredClearSync?.();
        }
      }, [sessionId, running, userSeq, contextSeq, pendingKey]);
      React.useEffect(() => () => {
        if (timerRef.current !== undefined) {
          clearTimeout(timerRef.current);
          timerRef.current = undefined;
        }
      }, []);
    }

    function useSentSelectionBadges(useChat, rootRefOrSessionId) {
      const snapshot = useChat(value => value);
      React.useEffect(() => {
        const isRef = typeof rootRefOrSessionId === 'object' && rootRefOrSessionId !== null;
        const sessionId = typeof rootRefOrSessionId === 'string' ? rootRefOrSessionId : null;
        const observeTarget = isRef
          ? rootRefOrSessionId.current
          : (typeof document !== 'undefined' ? document.body : null);
        if (observeTarget === null || observeTarget === undefined) return undefined;
        const counts = sentSelectionCounts(snapshot);
        const collectRoots = () => {
          if (isRef) return rootRefOrSessionId.current !== null ? [rootRefOrSessionId.current] : [];
          if (sessionId === null || typeof document === 'undefined') return [];
          return [...document.querySelectorAll('[data-conversation-session]')]
            .filter(el => el.getAttribute('data-conversation-session') === sessionId);
        };
        const update = () => {
          for (const root of collectRoots()) {
            for (const row of root.querySelectorAll('[data-chat-flow-kind="user"],[data-chat-flow-kind="steering"]')) {
              const count = counts.get(row.getAttribute('data-chat-node-key'));
              const badge = row.querySelector('[data-excalidraw-sent-selection]');
              if (count === undefined) {
                badge?.remove();
                continue;
              }
              const bubble = row.querySelector('[data-message-bubble]');
              const target = bubble ?? row;
              if (badge !== null && badge.parentElement === target
                && badge.dataset.excalidrawSentSelection === String(count)) continue;
              const label = badge ?? document.createElement('span');
              label.className = 'dc-excal-sent-selection';
              label.dataset.excalidrawSentSelection = String(count);
              label.textContent = `白板选区 · ${count} 个元素`;
              if (label.parentElement !== target) {
                if (bubble !== null) bubble.prepend(label);
                else row.append(label);
              }
            }
          }
        };
        update();
        const observer = new MutationObserver(update);
        observer.observe(observeTarget, { childList: true, subtree: true });
        return () => observer.disconnect();
      }, [snapshot, rootRefOrSessionId]);
    }

    function ConversationSlotPanel(props) {
      useAutoCanvas(props, props.selectPanel, true);
      React.useEffect(() => { ensureStyles(); }, []);
      const session = props.useSession(value => value);
      const conversation = props.useConversation(value => value);
      const input = props.useInput(value => value);
      const selection = React.useContext(CanvasSelection);
      const [sendError, setSendError] = React.useState('');
      const chatRootRef = React.useRef(null);
      const hasSelection = Array.isArray(selection?.cells) && selection.cells.length > 0;
      const dockHost = useComposerSelectionDock(chatRootRef, hasSelection);
      useClearSelectionOnSend(props.sessionId, session, props.useChat);
      useSentSelectionBadges(props.useChat, chatRootRef);
      const submitBarrierRef = React.useRef(false);
      const currentDraft = input?.draft ?? '';
      const active = conversation.activeTargets.size > 0
        || (!session.blank && !session.awaitingFirstTurn)
        || session.running;
      const shellPhase = active ? 'active' : session.promptAttempted ? 'engaging' : 'blank';
      const summaryBlank = props.useSessions(state => state.byId[props.sessionId]?.blank);
      const settling = shellPhase === 'blank' && session.openState === 'loading' && summaryBlank !== true;
      const hero = shellPhase === 'blank'
        && (session.openState === 'open' || summaryBlank === true);
      const phase = settling ? 'settling' : hero ? 'hero' : 'active';
      React.useEffect(() => {
        if (props.inputActions === undefined) return undefined;
        const onSubmitGesture = event => {
          const target = event.target;
          if (!(target instanceof Element)) return;
          if (target.closest('[data-excalidraw-selection-dock]') !== null) return;
          if (target.closest('[data-dsh-excalidraw]') === null
            || !canGateCanvasSubmit(event, input, session, currentDraft)) return;
          if (event.type === 'keydown') {
            if (event.key !== 'Enter' || target.closest('[data-composer-input][contenteditable=true]') === null) {
              return;
            }
          } else {
            const card = target.closest('[data-composer-card]');
            const button = target.closest('button');
            if (card === null || button === null) return;
            const enabled = [...card.querySelectorAll('button:not(:disabled)')];
            if (enabled.at(-1) !== button) return;
          }
          const controller = currentSelectionSyncController(props.sessionId);
          if (controller?.hasUnsyncedSelection() !== true) return;
          event.preventDefault();
          event.stopPropagation();
          event.stopImmediatePropagation();
          if (submitBarrierRef.current) return;
          submitBarrierRef.current = true;
          setSendError('');
          controller.ensureCurrentSelection()
            .then(() => props.inputActions.submit())
            .catch(error => {
              setSendError(`选区同步失败，消息未发送：${error.message}`);
            })
            .finally(() => {
              submitBarrierRef.current = false;
            });
        };
        window.addEventListener('keydown', onSubmitGesture, true);
        window.addEventListener('click', onSubmitGesture, true);
        return () => {
          window.removeEventListener('keydown', onSubmitGesture, true);
          window.removeEventListener('click', onSubmitGesture, true);
        };
      }, [currentDraft, input, props.inputActions, props.sessionId, session]);
      return h('div', { className: 'dc-excal-chat-content', ref: chatRootRef },
        sendError === '' ? null : h('div', {
          role: 'status',
          style: {
            padding: '5px 14px',
            color: '#b42318',
            fontSize: '12px',
            borderBottom: '1px solid var(--dsw-alias-border-secondary,#ddd)',
          },
        }, sendError),
        props.renderFactorySlot(
          'conversation.content',
          { variant: 'embedded', phase, hero },
          { slots: { views: FixedChatConversationView } },
        ),
        dockHost !== null && hasSelection && ReactDOM?.createPortal
          ? ReactDOM.createPortal(
            h(ExcalidrawSelectionChip, { cells: selection.cells, clear: selection.clear }),
            dockHost,
          )
          : null,
      );
    }

    function ExcalidrawCanvasPanel(props) {
      React.useEffect(() => { ensureStyles(); }, []);
      const sessionId = props.sessionId ?? boardStore.getSnapshot()?.sessionId;
      const board = useBoard(sessionId);
      const sessions = props.sessions ?? props;
      const layout = props.layout ?? props;
      const [reference, setReference] = React.useState(undefined);
      const [referenceError, setReferenceError] = React.useState('');
      const [splitPercent, setSplitPercent] = React.useState(68);
      const [status, setStatus] = React.useState({ status: '正在初始化…', detail: '', selection: [] });
      const rootRef = React.useRef(null);
      const dragRef = React.useRef(undefined);
      const editorControllerRef = React.useRef(null);
      const collapsedSidebarRef = React.useRef(false);
      const etagRef = React.useRef('');

      React.useEffect(() => {
        const appFrame = document.querySelector('[data-shell-bottom]')?.parentElement;
        if (appFrame !== undefined
          && appFrame.hasAttribute('data-sidebar-collapsed') === false
          && typeof layout?.toggleSidebar === 'function') {
          layout.toggleSidebar();
          collapsedSidebarRef.current = true;
        }
        return () => {
          if (!collapsedSidebarRef.current) return;
          const currentFrame = document.querySelector('[data-shell-bottom]')?.parentElement;
          if (currentFrame?.getAttribute('data-sidebar-collapsed') === 'true'
            && typeof layout?.toggleSidebar === 'function') {
            layout.toggleSidebar();
          }
          collapsedSidebarRef.current = false;
        };
      }, [layout]);

      React.useEffect(() => {
        if (sessionId === undefined) {
          setReference(undefined);
          setReferenceError('');
          return undefined;
        }
        const controller = new AbortController();
        let retained;
        setReference(undefined);
        setReferenceError('');
        try {
          retained = sessions.retain(sessionId, {
            source: 'excalidrawCanvas',
            signal: controller.signal,
          });
          setReference(retained);
        } catch (error) {
          setReferenceError(error.message);
          return () => controller.abort();
        }
        retained.ready.catch(error => {
          if (!controller.signal.aborted) setReferenceError(error.message);
        });
        return () => {
          controller.abort(new Error('白板已关闭。'));
          retained?.release();
        };
      }, [sessionId, sessions]);

      React.useEffect(() => {
        if (board !== undefined || typeof props.sessionId !== 'string') return undefined;
        const controller = new AbortController();
        fetchActiveBoard(props.sessionId).then(value => {
          if (!controller.signal.aborted) boardStore.note(value);
        }).catch(() => undefined);
        return () => controller.abort();
      }, [board?.boardId, props.sessionId]);

      React.useEffect(() => {
        etagRef.current = '';
      }, [board?.boardId]);

      React.useEffect(() => {
        if (board === undefined) return undefined;
        let cancelled = false;
        const poll = async () => {
          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
          try {
            const res = await fetchBoard(board, { etag: etagRef.current });
            if (cancelled) return;
            if (res.etag) etagRef.current = res.etag;
            if (res.notModified) return;
            const value = res.board;
            if (value.revision > board.revision
              || value.title !== board.title
              || value.pageId !== board.pageId) {
              boardStore.note(value);
            }
          } catch {
            // Editor owns visible fetch errors.
          }
        };
        const timer = window.setInterval(poll, 1500);
        const onFocus = () => { void poll(); };
        const onVisibility = () => {
          if (document.visibilityState === 'visible') void poll();
        };
        window.addEventListener('focus', onFocus);
        document.addEventListener('visibilitychange', onVisibility);
        void poll();
        return () => {
          cancelled = true;
          clearInterval(timer);
          window.removeEventListener('focus', onFocus);
          document.removeEventListener('visibilitychange', onVisibility);
        };
      }, [board?.boardId, board?.revision, board?.sessionId]);

      React.useEffect(() => {
        const onMove = event => {
          if (dragRef.current === undefined) return;
          const rect = rootRef.current?.getBoundingClientRect();
          if (rect === undefined || rect.width <= 0) return;
          const next = ((event.clientX - rect.left) / rect.width) * 100;
          setSplitPercent(Math.max(32, Math.min(82, next)));
        };
        const onUp = () => { dragRef.current = undefined; };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);
        return () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onUp);
        };
      }, []);

      const onStatus = React.useCallback(next => {
        setStatus(current => typeof next === 'function' ? next(current) : next);
      }, []);

      if (board === undefined) {
        return h('div', { className: 'dc-excal-empty', 'data-dsh-excalidraw': '' },
          h('h2', { style: { margin: 0 } }, 'Excalidraw 白板'),
          h('p', { style: { margin: 0, color: '#666' } }, '请先在对话中创建或打开一个白板。'),
          h('button', {
            type: 'button',
            className: 'dc-excal-action',
            onClick: () => layout.selectPanel(null),
          }, '返回聊天'),
        );
      }

      const safeFilenameBase = (board.title || 'whiteboard').replace(/[^\w\u4e00-\u9fa5-]+/gu, '_');
      const triggerDownload = (href, filename, revoke = false) => {
        const link = document.createElement('a');
        link.href = href;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        if (revoke) setTimeout(() => URL.revokeObjectURL(href), 1000);
      };
      const exportCurrent = () => {
        const scene = editorControllerRef.current?.getScene();
        if (!scene) return;
        const blob = new Blob([JSON.stringify(scene, null, 2)], { type: 'application/json' });
        triggerDownload(URL.createObjectURL(blob), `${safeFilenameBase}.excalidraw`, true);
        setStatus(prev => ({ ...prev, status: '白板已就绪', detail: '已导出 .excalidraw 文件' }));
      };
      const exportImage = async format => {
        try {
          const result = await editorControllerRef.current?.exportFormat(format);
          if (!result) return;
          if (format === 'svg' && typeof result.svg === 'string') {
            const blob = new Blob([result.svg], { type: 'image/svg+xml;charset=utf-8' });
            triggerDownload(URL.createObjectURL(blob), `${safeFilenameBase}.svg`, true);
            setStatus(prev => ({ ...prev, status: '白板已就绪', detail: '已导出 .svg 文件' }));
          } else if (format === 'png' && typeof result.dataUrl === 'string') {
            triggerDownload(result.dataUrl, `${safeFilenameBase}.png`, false);
            setStatus(prev => ({ ...prev, status: '白板已就绪', detail: '已导出 .png 文件' }));
          }
        } catch (error) {
          setStatus(prev => ({ ...prev, status: '导出失败', detail: error.message }));
        }
      };

      return h('div', {
        ref: rootRef,
        className: 'dc-excal-root',
        'data-dsh-excalidraw': '',
        'data-excalidraw-board-id': board.boardId,
        'data-excalidraw-revision': String(board.revision),
        'data-excalidraw-selection-count': String(status.selection.length),
      },
      h('section', {
        className: 'dc-excal-left',
        style: { flexBasis: `${splitPercent}%` },
        'aria-label': 'Excalidraw 白板',
      },
      h('div', { className: 'dc-excal-head' },
        h('span', { className: 'dc-excal-title' }, board.title ?? 'Excalidraw 白板'),
        h('span', { className: 'dc-excal-meta' }, `修订 ${board.revision}`),
        h('button', {
          type: 'button',
          className: 'dc-excal-action',
          onClick: () => { void exportImage('svg'); },
        }, '导出 SVG'),
        h('button', {
          type: 'button',
          className: 'dc-excal-action',
          onClick: () => { void exportImage('png'); },
        }, '导出 PNG'),
        h('button', {
          type: 'button',
          className: 'dc-excal-action',
          onClick: exportCurrent,
        }, '导出 .excalidraw'),
        h('button', {
          type: 'button',
          className: 'dc-excal-action',
          onClick: () => layout.selectPanel(null),
        }, '返回聊天'),
      ),
      h('div', { className: 'dc-excal-status' },
        h('span', {
          className: 'dc-excal-dot',
          'data-ready': status.status === '白板已就绪' ? 'true' : 'false',
        }),
        h('span', null, status.status),
        status.detail === '' ? null : h('span', {
          className: /失败|冲突/.test(status.detail) ? 'dc-excal-error' : '',
          title: status.detail,
        }, status.detail),
        /冲突/u.test(status.status) ? h('button', {
          type: 'button',
          className: 'dc-excal-action',
          onClick: () => editorControllerRef.current?.reloadLatest(),
        }, '重新载入最新白板') : null,
      ),
      h(ExcalidrawEditor, { key: board.boardId, board, onStatus, controllerRef: editorControllerRef }),
      ),
      h('div', {
        className: 'dc-excal-split',
        role: 'separator',
        'aria-orientation': 'vertical',
        'aria-valuenow': Math.round(splitPercent),
        onPointerDown: event => {
          event.preventDefault();
          dragRef.current = event.pointerId;
          event.currentTarget.setPointerCapture?.(event.pointerId);
        },
      }),
      h('section', { className: 'dc-excal-chat', 'aria-label': '原会话' },
        h('div', { className: 'dc-excal-chat-bar' },
          h('strong', null, '白板对话'),
        ),
        h('div', { className: 'dc-excal-chat-body' },
          referenceError !== '' ? h('div', { className: 'dc-excal-empty' },
            h('span', { className: 'dc-excal-error' }, `无法绑定原会话：${referenceError}`),
          ) : reference === undefined ? h('div', { className: 'dc-excal-empty' },
            h('span', null, '正在绑定原会话…'),
          ) : h(CanvasSelection.Provider, {
            value: {
              cells: status.selection,
              clear: () => editorControllerRef.current?.clearSelection({ deferSync: false }),
            },
          }, h(props.SessionProvider, { session: reference },
            props.renderSlot(CHAT_SLOT, {}),
          )),
        ),
      ));
    }

    function ExcalidrawSessionObserver(props) {
      React.useEffect(() => { ensureStyles(); }, []);
      useAutoCanvas(props, props.selectPanel);
      useSentSelectionBadges(props.useChat, props.sessionId);
      return null;
    }

    function ExcalidrawTurnCard(props) {
      React.useEffect(() => { ensureStyles(); }, []);
      const call = props.useChat(snapshot => findBoardCall(snapshot, props.turn.turn, RESULT_TOOLS));
      const board = boundedBoard(call?.meta);
      const [error, setError] = React.useState('');
      if (board === undefined || board.sessionId !== props.sessionId || props.turn.status !== 'closed') return null;
      const toolName = call?.call?.name ?? call?.name;
      return h('div', { className: 'dc-excal-card', 'data-excalidraw-turn-card': board.boardId },
        h('div', { className: 'dc-excal-card-row' },
          h('div', null,
            h('div', { className: 'dc-excal-card-copy', style: { marginTop: 0 } },
              toolName === 'excalidraw_edit' ? '已更新白板' : 'Excalidraw 白板'),
            h('strong', { className: 'dc-excal-card-title' }, board.title),
          ),
          h('button', {
            type: 'button',
            className: 'dc-excal-action',
            style: { marginLeft: 'auto' },
            onClick: () => {
              setError('');
              openCanvas(board, props.selectPanel).catch(cause => setError(cause.message));
            },
          }, '打开白板'),
        ),
        error === '' ? null : h('div', { role: 'status', className: 'dc-excal-card-copy' }, error),
      );
    }

    function ExcalidrawToolCard(props) {
      const { toolName, phase, block, callId } = props;
      const meta = phase === 'result' ? boundedBoard(block?.meta) : undefined;
      const isPrimary = PRIMARY_CARD_TOOLS.has(toolName);
      const slotKey = meta?.boardId ?? '__pending__';
      const entry = {
        callId,
        toolName,
        phase,
        isError: block?.isError === true,
        meta,
      };
      const [activating, setActivating] = React.useState(false);
      const [error, setError] = React.useState('');
      if (!isPrimary) return null;
      return h(ExcalidrawPrimaryToolCard, {
        slotKey,
        callId,
        entry,
        selectPanel: props.selectPanel,
        activating,
        setActivating,
        error,
        setError,
      });
    }

    function ExcalidrawPrimaryToolCard({ slotKey, callId, entry, selectPanel, activating, setActivating, error, setError }) {
      React.useEffect(() => { ensureStyles(); }, []);
      const { isOwner, latest } = useThinkingCardSlot(slotKey, callId, entry);
      if (!isOwner) return null;
      const titles = {
        excalidraw_create: '创建 Excalidraw 白板',
        excalidraw_edit: '更新白板元素',
      };
      const running = latest.phase !== 'result';
      const failed = latest.phase === 'result' && latest.isError === true;
      const meta = latest.meta;
      const copy = error !== ''
        ? `无法激活白板：${error}`
        : failed
          ? '白板操作失败，未写入不完整或过期的修改。'
          : running
            ? '正在处理当前会话绑定的白板…'
            : meta === undefined
              ? '没有收到可用的白板绑定。'
              : `${meta.title} · 修订 ${meta.revision}`;
      return h('div', {
        className: 'dc-excal-card',
        'data-excalidraw-tool-card': latest.toolName,
        'data-excalidraw-call-id': latest.callId,
      },
      h('div', { className: 'dc-excal-card-row' },
        h('span', { 'aria-hidden': true }, '✎'),
        h('span', { className: 'dc-excal-card-title' }, titles[latest.toolName] ?? 'Excalidraw 白板'),
        meta === undefined ? null : h('button', {
          type: 'button',
          className: 'dc-excal-action',
          style: { marginLeft: 'auto' },
          disabled: activating,
          onClick: async () => {
            if (activating) return;
            setError('');
            setActivating(true);
            try {
              await openCanvas(meta, selectPanel);
            } catch (cause) {
              setError(cause.message);
            } finally {
              setActivating(false);
            }
          },
        }, activating ? '正在打开…' : '进入白板'),
      ),
      h('div', { className: 'dc-excal-card-copy' }, copy),
      );
    }

    module.exports = {
      inject: ['slots', 'sessions', 'layout'],
      apply(ctx) {
        const sessions = ctx.get('sessions') ?? ctx.sessions;
        const layout = ctx.get('layout') ?? ctx.layout;
        const selectPanel = panelId => layout.selectPanel(panelId);

        ctx.slots.inject(CHAT_SLOT, () => ctx.slots.register({
          name: CHAT_SLOT,
        }, props => h(ConversationSlotPanel, { ...props, selectPanel })));

        ctx.slots.inject('conversation.chat.turnTail', () => ctx.slots.register({
          name: 'conversation.chat.turnTail',
          id: PANEL_ID,
        }, props => h(ExcalidrawTurnCard, { ...props, selectPanel })));

        ctx.slots.inject('main', function* () {
          yield ctx.slots.register({
            name: 'main',
            key: PANEL_ID,
            children: {
              [CHAT_SLOT]: { kind: 'single', scope: 'session' },
            },
          }, props => h(ExcalidrawCanvasPanel, {
            ...props,
            sessions,
            layout,
          }));
        });

        ctx.slots.inject('tool.call.toolview', function* () {
          for (const toolName of TOOL_NAMES) {
            yield ctx.slots.register({
              name: 'tool.call.toolview',
              key: toolName,
            }, props => h(ExcalidrawToolCard, {
              ...props,
              selectPanel,
            }));
          }
        });

        ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
          name: 'conversation.session.header.actions',
          id: 'dsh-excalidraw',
          order: 21,
        }, props => h(ExcalidrawSessionObserver, {
          ...props,
          selectPanel,
        })));

        ctx.effect(() => () => {
          boardStore.publish(boardStore.getSnapshot());
        }, 'dsh-excalidraw: client store');

        if (sessions === undefined || typeof sessions.retain !== 'function') {
          throw new Error('dsh-excalidraw: DSH sessions.retain 不可用。');
        }
      },
    };
    return module.exports;
  },
});
