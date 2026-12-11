import { describe, expect, it, vi } from 'vitest'
import { compareVer } from '@common/utils'
import { getRandom, isUrl, sizeFormate } from '@common/utils/common'

describe('compareVer', () => {
  it('compares numeric versions', () => {
    expect(compareVer('1.2.3', '1.2.4')).toBe(-1)
    expect(compareVer('2.0.0', '2.0.0')).toBe(0)
    expect(compareVer('2.10.0', '2.9.9')).toBe(1)
  })

  it('treats pre-release suffixes as lower', () => {
    expect(compareVer('1.0.0-beta', '1.0.0')).toBe(-1)
  })
})

describe('sizeFormate', () => {
  it('formats bytes into binary units', () => {
    expect(sizeFormate(0)).toBe('0 B')
    expect(sizeFormate(1024)).toBe('1.00 KiB')
    expect(sizeFormate(1024 * 1024)).toBe('1.00 MiB')
  })
})

describe('isUrl', () => {
  it('accepts http and https only', () => {
    expect(isUrl('https://example.com/a.mp3')).toBe(true)
    expect(isUrl('http://example.com')).toBe(true)
    expect(isUrl('file:///tmp/a.mp3')).toBe(false)
  })
})

describe('getRandom', () => {
  it('returns an integer within [min, max)', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    expect(getRandom(10, 20)).toBe(15)
  })
})
