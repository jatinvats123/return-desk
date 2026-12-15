// Independent round trip: the pass QR is drawn with `qr` and decoded with jsQR (a separate implementation), from the
// exact SVG path the screen renders. No mocks.
import jsQR from 'jsqr'
import { describe, expect, it } from 'vitest'
import examples from '@/config/receipt-examples.json'
import { QUIET_ZONE, qrPath, receiptCodeFor, receiptQrMatrix } from './pass-qr'

/** Rasterise the rendered path (M x y h w v1 h -w z runs) at `scale` px per module, white background. */
function rasterise(path: string, n: number, scale = 6) {
  const w = n * scale
  const data = new Uint8ClampedArray(w * w * 4).fill(255)
  for (const m of path.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
    const [x0, y0, run] = [Number(m[1]), Number(m[2]), Number(m[3])]
    for (let y = y0 * scale; y < (y0 + 1) * scale; y++)
      for (let x = x0 * scale; x < (x0 + run) * scale; x++) data.fill(0, (y * w + x) * 4, (y * w + x) * 4 + 3)
  }
  return { data, width: w, height: w }
}

const decode = (code: string) => {
  const matrix = receiptQrMatrix(code)
  const img = rasterise(qrPath(matrix), matrix.length)
  return jsQR(img.data, img.width, img.height)?.data
}

describe('return pass QR', () => {
  it('decodes to exactly each real example code', () => {
    expect(decode(examples.prior)).toBe(examples.prior)
    expect(decode(examples.second)).toBe(examples.second)
  })

  it('round-trips an arbitrary valid receipt and keeps a 4-module quiet zone', () => {
    const code = `rd:receipt:v1:desk1:PB-03:${'0'.repeat(63)}1`
    expect(decode(code)).toBe(code)
    const m = receiptQrMatrix(code)
    expect(QUIET_ZONE).toBe(4)
    for (let i = 0; i < QUIET_ZONE; i++) {
      expect(m[i].some(Boolean)).toBe(false)
      expect(m[m.length - 1 - i].some(Boolean)).toBe(false)
      expect(m.some((row) => row[i] || row[row.length - 1 - i])).toBe(false)
    }
  })

  it('path covers exactly the dark modules', () => {
    const m = receiptQrMatrix(examples.prior)
    const dark = m.flat().filter(Boolean).length
    const covered = [...qrPath(m).matchAll(/h(\d+)v1/g)].reduce((t, x) => t + Number(x[1]), 0)
    expect(covered).toBe(dark)
  })

  it.each([
    ['item tag', 'rd:v1:desk1:PB-07'],
    ['link', 'https://example.com/rd:receipt:v1:desk1:PB-07:' + 'a'.repeat(64)],
    ['uppercase ID', 'rd:receipt:v1:desk1:PB-07:' + 'A'.repeat(64)],
    ['short ID', 'rd:receipt:v1:desk1:PB-07:' + 'a'.repeat(63)],
    ['all zero', 'rd:receipt:v1:desk1:PB-07:' + '0'.repeat(64)],
    ['unknown desk', 'rd:receipt:v1:desk9:PB-07:' + 'a'.repeat(64)],
    ['padded', ' ' + examples.prior],
    ['extra data', examples.prior + ':5000'],
  ])('refuses to encode %s', (_, text) => {
    expect(() => receiptQrMatrix(text)).toThrow(/valid receipt/)
  })

  it('builds the code with the scanner grammar only', () => {
    const id = examples.second.split(':').pop()!
    expect(receiptCodeFor({ deskId: 'desk1', assetId: 'PB-07', loanId: id })).toBe(examples.second)
    expect(receiptCodeFor({ deskId: 'desk1', assetId: 'PB-07', loanId: 'xyz' })).toBeNull()
    expect(receiptCodeFor({ deskId: 'desk1', assetId: 'PB-99', loanId: id })).toBeNull()
  })
})
