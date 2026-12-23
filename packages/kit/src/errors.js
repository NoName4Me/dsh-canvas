export function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

export function canvasError(code, message, status = 409, details) {
  return Object.assign(new Error(message), { code, status, details })
}

export function boundedIdentifier(value, name) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 512
    || /[\u0000-\u001f\u007f]/u.test(value)) {
    throw canvasError('invalid-input', `${name} 必须是 1 至 512 个安全字符。`, 400)
  }
  return value
}

export function finiteInteger(value, name, { minimum = 0, maximum = Number.MAX_SAFE_INTEGER } = {}) {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw canvasError('invalid-input', `${name} 必须是 ${minimum} 至 ${maximum} 之间的整数。`, 400)
  }
  return value
}
