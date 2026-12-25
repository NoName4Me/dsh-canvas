import { gunzipSync } from 'node:zlib'

export function tarFiles(bytes) {
  const raw = bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes
  const files = new Map()
  let offset = 0
  let paxPath = null
  let longName = null
  while (offset + 512 <= raw.length) {
    const header = raw.subarray(offset, offset + 512)
    if (header.every(b => b === 0)) break
    const nameRaw = header.subarray(0, 100).toString('utf8').replace(/\0.*$/u, '')
    const prefixRaw = header.subarray(345, 500).toString('utf8').replace(/\0.*$/u, '')
    const sizeRaw = header.subarray(124, 136).toString('utf8').replace(/\0.*$/u, '').trim()
    const typeFlag = String.fromCharCode(header[156])
    const size = sizeRaw ? Number.parseInt(sizeRaw, 8) : 0
    const dataStart = offset + 512
    const dataEnd = dataStart + size
    const data = raw.subarray(dataStart, dataEnd)
    offset = dataStart + Math.ceil(size / 512) * 512
    if (typeFlag === 'L') { longName = data.toString('utf8').replace(/\0.*$/u, ''); continue }
    if (typeFlag === 'x') {
      const m = data.toString('utf8').match(/\d+ path=([^\n]+)\n/u)
      if (m) paxPath = m[1]
      continue
    }
    const path = paxPath ?? longName ?? (prefixRaw ? `${prefixRaw}/${nameRaw}` : nameRaw)
    paxPath = null
    longName = null
    if (typeFlag === '0' || typeFlag === '\0') {
      files.set(path.replace(/^\.\//u, ''), Buffer.from(data))
    }
  }
  return files
}
