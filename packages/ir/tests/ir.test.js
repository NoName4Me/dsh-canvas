import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DIAGRAM_TYPES,
  NODE_ROLES,
  inferNodeRole,
  normalizeDiagram,
} from '../src/index.js'

test('exports all 5 diagram types and role set', () => {
  assert.deepEqual(DIAGRAM_TYPES, ['flowchart', 'architecture', 'sequence', 'mindmap', 'whiteboard'])
  assert.ok(NODE_ROLES.includes('service'))
  assert.ok(NODE_ROLES.includes('sticky'))
  assert.ok(NODE_ROLES.includes('topic'))
})

test('normalizes flowchart, architecture, sequence, mindmap, and whiteboard', () => {
  const flow = normalizeDiagram({
    type: 'flowchart',
    title: '审批流程',
    groups: [{ id: 'g1', label: '申请阶段' }],
    nodes: [
      { id: 'n1', label: '开始', groupId: 'g1' },
      { id: 'n2', label: '是否通过？', groupId: 'g1' },
      { id: 'n3', label: '驳回退回' },
    ],
    edges: [
      { id: 'e1', source: 'n1', target: 'n2' },
      { id: 'e2', source: 'n2', target: 'n3', label: '否' },
    ],
  })
  assert.equal(flow.direction, 'TB')
  assert.equal(flow.nodes[0].role, 'start')
  assert.equal(flow.nodes[1].role, 'decision')
  assert.equal(flow.nodes[2].role, 'warning')

  const arch = normalizeDiagram({
    diagramType: 'architecture',
    title: '微服务架构',
    groups: [{ id: 'vpc', label: 'VPC' }, { id: 'svc', label: '服务层', parentId: 'vpc' }],
    nodes: [
      { id: 'gw', label: 'API Gateway', groupId: 'vpc' },
      { id: 'db', label: 'PostgreSQL', groupId: 'svc' },
    ],
    edges: [{ id: 'e1', source: 'gw', target: 'db', lineStyle: 'solid' }],
  })
  assert.equal(arch.type, 'architecture')
  assert.equal(arch.direction, 'LR')
  assert.equal(arch.nodes[0].role, 'gateway')
  assert.equal(arch.nodes[1].role, 'storage')

  const seq = normalizeDiagram({
    type: 'sequence',
    title: 'OAuth 授权',
    participants: [
      { id: 'u', label: '用户' },
      { id: 'app', label: 'Web App' },
    ],
    messages: [
      { id: 'm1', from: 'u', to: 'app', label: '登录', kind: 'sync' },
      { id: 'm2', from: 'app', to: 'app', label: '校验状态' },
    ],
  })
  assert.equal(seq.participants[0].role, 'actor')
  assert.equal(seq.messages[1].kind, 'self')

  const mind = normalizeDiagram({
    type: 'mindmap',
    title: '产品规划',
    nodes: [
      { id: 'root', label: '2027 路线图' },
      { id: 'a', label: '画布能力', parentId: 'root' },
    ],
  })
  assert.equal(mind.nodes[0].role, 'topic')
  assert.equal(mind.nodes[1].role, 'subtopic')

  const wb = normalizeDiagram({
    type: 'whiteboard',
    title: '头脑风暴',
    notes: [{ id: 'note1', text: '先验证排版体验' }],
  })
  assert.equal(wb.notes[0].role, 'sticky')
})

test('rejects invalid references, duplicate IDs, and cycles', () => {
  assert.throws(() => normalizeDiagram({
    type: 'flowchart',
    title: 'bad ref',
    nodes: [{ id: 'n1', label: 'A' }],
    edges: [{ id: 'e1', source: 'n1', target: 'missing' }],
  }), /unknown-reference|不存在/u)

  assert.throws(() => normalizeDiagram({
    type: 'flowchart',
    title: 'dup',
    nodes: [{ id: 'n1', label: 'A' }, { id: 'n1', label: 'B' }],
  }), /重复/u)

  assert.throws(() => normalizeDiagram({
    type: 'architecture',
    title: 'cycle',
    groups: [
      { id: 'g1', label: '1', parentId: 'g2' },
      { id: 'g2', label: '2', parentId: 'g1' },
    ],
    nodes: [{ id: 'n1', label: 'A' }],
  }), /循环/u)

  assert.equal(inferNodeRole({ label: 'Kafka Queue' }, 'architecture'), 'queue')
})

test('accepts 4000-char description and rejects unsupported theme', () => {
  const doc = normalizeDiagram({
    type: 'flowchart',
    title: 'Long desc',
    description: 'a'.repeat(4000),
    theme: 'technical',
    nodes: [{ id: 'n1', label: 'A' }],
  })
  assert.equal(doc.description.length, 4000)
  assert.equal(doc.theme, 'technical')

  assert.throws(() => normalizeDiagram({
    type: 'flowchart',
    title: 'Bad theme',
    theme: 'neon-pink',
    nodes: [{ id: 'n1', label: 'A' }],
  }), /invalid-visual-theme|theme 必须是/u)
})
