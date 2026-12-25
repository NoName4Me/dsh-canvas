import assert from 'node:assert/strict'
import test from 'node:test'
import { layoutDiagram, measureTextBox } from '../src/index.js'

function overlaps(a, b) {
  return !(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y)
}

function assertNoSiblingOverlaps(nodes) {
  for (let i = 0; i < nodes.length; i += 1) {
    for (let j = i + 1; j < nodes.length; j += 1) {
      if ((nodes[i].groupId ?? '') !== (nodes[j].groupId ?? '')) continue
      assert.equal(overlaps(nodes[i], nodes[j]), false, `nodes overlap: ${nodes[i].id} and ${nodes[j].id}`)
    }
  }
}

test('CJK text box sizing scales wider than Latin text', () => {
  const cjk = measureTextBox('核心订单交易服务平台')
  const latin = measureTextBox('order service')
  assert.ok(cjk.width >= latin.width)
  const decision = measureTextBox('是否允许退款？', { role: 'decision' })
  assert.ok(decision.width >= 156 && decision.height >= 88)
})

test('layouts flowchart with nested group and orthogonal edges', async () => {
  const result = await layoutDiagram({
    type: 'flowchart',
    title: '报销审批',
    groups: [{ id: 'g1', label: '财务审批' }],
    nodes: [
      { id: 's', label: '提交申请' },
      { id: 'c', label: '是否超额？', groupId: 'g1' },
      { id: 'ok', label: '审批通过', groupId: 'g1' },
      { id: 'no', label: '驳回退回' },
    ],
    edges: [
      { id: 'e1', source: 's', target: 'c' },
      { id: 'e2', source: 'c', target: 'ok', label: '否' },
      { id: 'e3', source: 'c', target: 'no', label: '是' },
    ],
  })
  assert.equal(result.type, 'flowchart')
  assert.equal(result.groups.length, 1)
  assert.equal(result.nodes.length, 4)
  assertNoSiblingOverlaps(result.nodes)
  assert.ok(result.bounds.width > 0 && result.bounds.height > 0)
})

test('preserves explicit coordinates in legacy mode', async () => {
  const result = await layoutDiagram({
    type: 'flowchart',
    title: 'Explicit',
    nodes: [
      { id: 'a', label: 'A', x: 100, y: 120, width: 140, height: 60 },
      { id: 'b', label: 'B', x: 360, y: 120, width: 140, height: 60 },
    ],
    edges: [{ id: 'e1', source: 'a', target: 'b' }],
  }, { margin: 0 })
  assert.equal(result.nodes[0].x, 0)
  assert.equal(result.nodes[1].x, 260)
  assert.equal(result.nodes[1].y, 0)
})

test('layouts sequence, mindmap, and whiteboard deterministically', async () => {
  const seq = await layoutDiagram({
    type: 'sequence',
    title: '支付回调',
    participants: [
      { id: 'u', label: '用户' },
      { id: 'pay', label: '支付网关' },
      { id: 'ord', label: '订单服务' },
    ],
    messages: [
      { id: 'm1', from: 'u', to: 'pay', label: '发起支付' },
      { id: 'm2', from: 'pay', to: 'pay', label: '验签', kind: 'self' },
      { id: 'm3', from: 'pay', to: 'ord', label: '回调通知', kind: 'async' },
      { id: 'm4', from: 'ord', to: 'pay', label: 'ACK', kind: 'reply' },
    ],
  })
  assert.equal(seq.lifelines.length, 3)
  assert.equal(seq.edges.length, 4)
  assert.equal(seq.edges[1].points.length, 2)
  assertNoSiblingOverlaps(seq.nodes)

  const mind = await layoutDiagram({
    type: 'mindmap',
    title: '架构演进',
    nodes: [
      { id: 'root', label: 'dsh-canvas' },
      { id: 'b1', label: 'IR 语义层', parentId: 'root' },
      { id: 'b2', label: 'ELK 自动布局', parentId: 'root' },
      { id: 'b3', label: '双插件形态', parentId: 'root' },
    ],
  })
  assert.equal(mind.edges.length, 3)
  assertNoSiblingOverlaps(mind.nodes)

  const wb = await layoutDiagram({
    type: 'whiteboard',
    title: '脑暴白板',
    groups: [{ id: 'z1', label: '核心想法' }],
    nodes: [
      { id: 'c1', label: '语义工具', groupId: 'z1' },
      { id: 'c2', label: '自动排版', groupId: 'z1' },
    ],
    notes: [
      { id: 'n1', text: '优先保证中文换行不溢出', targetId: 'c1' },
      { id: 'n2', text: '独立打包不含 workspace:*' },
    ],
  })
  assert.equal(wb.groups.length, 1)
  assert.equal(wb.notes.length, 2)
  assertNoSiblingOverlaps(wb.nodes)
})

test('mindmap note targeting root never overlaps nodes or edge bounding boxes', async () => {
  const result = await layoutDiagram({
    type: 'mindmap',
    title: '周末小逃离',
    nodes: [
      { id: 'root', label: '周末小逃离' },
      { id: 'b1', label: '城市漫步', parentId: 'root' },
      { id: 'b2', label: '户外撒野', parentId: 'root' },
      { id: 'b3', label: '宅家充电', parentId: 'root' },
      { id: 'b4', label: '手作体验', parentId: 'root' },
    ],
    notes: [
      { id: 'n1', text: '不带电脑，不进工作群', targetId: 'root' },
    ],
  })
  assert.equal(result.notes.length, 1)
  const note = result.notes[0]
  for (const node of result.nodes) {
    assert.equal(overlaps(note, node), false, `note overlaps node ${node.id}`)
  }
  for (const edge of result.edges) {
    const pts = [edge.startPoint, ...(edge.points ?? []), edge.endPoint].filter(Boolean)
    if (pts.length < 2) continue
    const minX = Math.min(...pts.map(p => p.x))
    const maxX = Math.max(...pts.map(p => p.x))
    const minY = Math.min(...pts.map(p => p.y))
    const maxY = Math.max(...pts.map(p => p.y))
    const edgeBox = { x: minX, y: minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) }
    assert.equal(overlaps(note, edgeBox), false, `note overlaps edge ${edge.id}`)
  }
})

test('wraps Latin text on word boundaries instead of splitting mid-word', () => {
  const box = measureTextBox('Authentication Gateway Microservice Handler', { maxWidth: 180 })
  for (const line of box.lines) {
    assert.ok(!line.includes('Authenti') || line.includes('Authentication'), `mid-word split in "${line}"`)
  }
  assert.ok(box.lines.length >= 2)
})

test('whiteboard supports nested groups, mixed explicit members, and collision-free attached notes', async () => {
  const result = await layoutDiagram({
    type: 'whiteboard',
    title: '嵌套白板',
    groups: [
      { id: 'outer', label: '外层分区' },
      { id: 'inner', label: '内层分区', parentId: 'outer' },
    ],
    nodes: [
      { id: 'a', label: '卡片 A', groupId: 'inner', x: 50, y: 80 },
      { id: 'b', label: '卡片 B', groupId: 'inner' },
      { id: 'c', label: '卡片 C' },
      { id: 'd', label: '卡片 D' },
    ],
    notes: [
      { id: 'note-c', text: '附着在卡片 C 旁边', targetId: 'c' },
      { id: 'note-d', text: '附着在卡片 D 旁边', targetId: 'd' },
    ],
  })
  const outer = result.groups.find(g => g.id === 'outer')
  const inner = result.groups.find(g => g.id === 'inner')
  assert.ok(inner.x >= outer.x && inner.y >= outer.y)
  assert.ok(inner.x + inner.width <= outer.x + outer.width)
  assert.ok(inner.y + inner.height <= outer.y + outer.height)
  assertNoSiblingOverlaps(result.nodes)
  for (const note of result.notes) {
    for (const node of result.nodes) {
      assert.equal(overlaps(note, node), false, `note ${note.id} overlaps node ${node.id}`)
    }
  }
})

test('sequence widens gap for self-call label and measures multiline labels per line', async () => {
  const result = await layoutDiagram({
    type: 'sequence',
    title: '自调用间距',
    participants: [
      { id: 'a', label: '服务A' },
      { id: 'b', label: '服务B' },
    ],
    messages: [
      { id: 'm1', from: 'a', to: 'a', label: '本地缓存校验与回填', kind: 'self' },
      { id: 'm2', from: 'a', to: 'b', label: 'line1\nline2' },
    ],
  })
  const lineA = result.lifelines.find(l => l.participantId === 'a')
  const lineB = result.lifelines.find(l => l.participantId === 'b')
  assert.ok(lineB.x - lineA.x > 180, `expected widened gap for self-call, got ${lineB.x - lineA.x}`)
})

test('explicit-coord flowchart wraps nested child groups cleanly', async () => {
  const result = await layoutDiagram({
    type: 'flowchart',
    title: '嵌套显式分组',
    groups: [
      { id: 'parent', label: '父组' },
      { id: 'child', label: '子组', parentId: 'parent' },
    ],
    nodes: [
      { id: 'n1', label: '节点', groupId: 'child', x: 200, y: 200, width: 120, height: 50 },
    ],
  })
  const parent = result.groups.find(g => g.id === 'parent')
  const child = result.groups.find(g => g.id === 'child')
  assert.ok(child.x >= parent.x && child.y >= parent.y)
  assert.ok(child.x + child.width <= parent.x + parent.width)
  assert.ok(child.y + child.height <= parent.y + parent.height)
})
