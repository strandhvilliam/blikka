import { describe, expect, it } from 'vitest'
import { parseCustomContactSheetUploadedKeys } from './contracts'

describe('parseCustomContactSheetUploadedKeys', () => {
  const valid8 = Array.from({ length: 8 }, (_, orderIndex) => ({
    orderIndex,
    key: `demo/custom-staging/batch-1/0${orderIndex + 1}.jpg`,
  }))

  it('accepts a complete set of domain-scoped staging keys', () => {
    const result = parseCustomContactSheetUploadedKeys(valid8, 'demo', 8)
    expect(result).toEqual({ ok: true, uploadedKeys: valid8 })
  })

  it('rejects keys outside the domain custom-staging prefix', () => {
    const tampered = [
      { orderIndex: 0, key: 'other-domain/custom-staging/batch-1/01.jpg' },
      ...valid8.slice(1),
    ]
    const result = parseCustomContactSheetUploadedKeys(tampered, 'demo', 8)
    expect(result.ok).toBe(false)
  })

  it('rejects path traversal in staging keys', () => {
    const tampered = [
      { orderIndex: 0, key: 'demo/custom-staging/../secret.jpg' },
      ...valid8.slice(1),
    ]
    const result = parseCustomContactSheetUploadedKeys(tampered, 'demo', 8)
    expect(result.ok).toBe(false)
  })

  it('rejects duplicate slot indexes', () => {
    const dup = [{ orderIndex: 1, key: 'demo/custom-staging/batch-1/01.jpg' }, ...valid8.slice(1)]
    const result = parseCustomContactSheetUploadedKeys(dup, 'demo', 8)
    expect(result.ok).toBe(false)
  })
})
