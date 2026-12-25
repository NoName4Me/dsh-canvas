function charWidth(char, fontSize) {
  const code = char.codePointAt(0) ?? 0
  if (code <= 0x20) return fontSize * 0.32
  if (code <= 0x7e) {
    if (/[ilI1|.,:;'!]/u.test(char)) return fontSize * 0.34
    if (/[mwMW@%#&]/u.test(char)) return fontSize * 0.85
    if (/[A-Z]/u.test(char)) return fontSize * 0.68
    return fontSize * 0.56
  }
  // CJK ideographs, kana, hangul, fullwidth punctuation
  if (code >= 0x2e80) return fontSize * 1.02
  return fontSize * 0.65
}

export function estimateLineWidth(text, fontSize = 14) {
  let width = 0
  for (const char of String(text ?? '')) {
    width += charWidth(char, fontSize)
  }
  return width
}

function isLatinTokenChar(char) {
  const code = char.codePointAt(0) ?? 0
  return code > 0x20 && code <= 0x7e && char !== '-'
}

function tokenizeLine(line) {
  const tokens = []
  let i = 0
  while (i < line.length) {
    const ch = line[i]
    if (ch === ' ' || ch === '\t') {
      let ws = ''
      while (i < line.length && (line[i] === ' ' || line[i] === '\t')) {
        ws += line[i]
        i += 1
      }
      tokens.push({ text: ws, kind: 'ws' })
    } else if (isLatinTokenChar(ch)) {
      let word = ''
      while (i < line.length && isLatinTokenChar(line[i])) {
        word += line[i]
        i += 1
      }
      if (i < line.length && line[i] === '-') {
        word += '-'
        i += 1
      }
      tokens.push({ text: word, kind: 'word' })
    } else {
      tokens.push({ text: ch, kind: 'char' })
      i += 1
    }
  }
  return tokens
}

function wrapSingleLine(line, maxInnerWidth, fontSize) {
  if (estimateLineWidth(line, fontSize) <= maxInnerWidth) return [line]
  const tokens = tokenizeLine(line)
  const out = []
  let current = ''
  let currentWidth = 0

  const flush = () => {
    const trimmed = current.trimEnd()
    if (trimmed !== '') out.push(trimmed)
    current = ''
    currentWidth = 0
  }

  for (const token of tokens) {
    const w = estimateLineWidth(token.text, fontSize)
    if (current !== '' && currentWidth + w <= maxInnerWidth) {
      current += token.text
      currentWidth += w
      continue
    }
    if (token.kind === 'ws') {
      flush()
      continue
    }
    if (current !== '') {
      flush()
    }
    if (w <= maxInnerWidth) {
      current = token.text
      currentWidth = w
    } else {
      // Single token exceeds line width: break by character
      for (const char of token.text) {
        const cw = charWidth(char, fontSize)
        if (current !== '' && currentWidth + cw > maxInnerWidth) {
          flush()
        }
        current += char
        currentWidth += cw
      }
    }
  }
  flush()
  return out.length > 0 ? out : ['']
}

export function measureTextBox(text, {
  fontSize = 14,
  lineHeight = 1.45,
  paddingX = 22,
  paddingY = 16,
  minWidth = 120,
  minHeight = 52,
  maxWidth = 280,
  role = 'process',
} = {}) {
  const raw = String(text ?? '').trim()
  const maxInner = Math.max(48, maxWidth - paddingX * 2)
  const paragraphs = raw === '' ? [''] : raw.split(/\r?\n/u)
  const lines = []
  for (const paragraph of paragraphs) {
    lines.push(...wrapSingleLine(paragraph, maxInner, fontSize))
  }
  const widestLine = lines.reduce((max, line) => Math.max(max, estimateLineWidth(line, fontSize)), 0)
  let width = Math.max(minWidth, Math.ceil(widestLine + paddingX * 2))
  let height = Math.max(minHeight, Math.ceil(lines.length * fontSize * lineHeight + paddingY * 2))

  if (role === 'decision') {
    // Rhombus loses usable width near top/bottom corners.
    width = Math.max(156, Math.ceil(width * 1.28))
    height = Math.max(88, Math.ceil(height * 1.38))
  } else if (role === 'storage') {
    height = Math.max(70, height + 14)
  } else if (role === 'topic') {
    width = Math.max(168, Math.ceil(widestLine + 44))
    height = Math.max(62, Math.ceil(lines.length * fontSize * lineHeight + 28))
  } else if (role === 'start' || role === 'end' || role === 'actor') {
    width = Math.max(112, Math.ceil(widestLine + 36))
    height = Math.max(48, Math.ceil(lines.length * fontSize * lineHeight + 22))
  } else if (role === 'sticky' || role === 'note') {
    width = Math.max(176, Math.min(300, width))
    height = Math.max(72, height + 6)
  }

  return { width, height, lines }
}
