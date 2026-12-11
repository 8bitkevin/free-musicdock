import { describe, expect, it } from 'vitest'
import zhCn from '../../src/lang/zh-cn.json'
import zhTw from '../../src/lang/zh-tw.json'
import enUs from '../../src/lang/en-us.json'
import koKr from '../../src/lang/ko-kr.json'

const locales = {
  'zh-cn': zhCn,
  'zh-tw': zhTw,
  'en-us': enUs,
  'ko-kr': koKr,
}

const baseKeys = Object.keys(zhCn).sort()

describe('i18n messages', () => {
  for (const [locale, messages] of Object.entries(locales)) {
    it(`${locale} 键集合与 zh-cn 一致`, () => {
      expect(Object.keys(messages).sort()).toEqual(baseKeys)
    })

    it(`${locale} 所有文案非空`, () => {
      for (const [key, value] of Object.entries(messages)) {
        expect(String(value).trim(), `${locale}:${key}`).not.toBe('')
      }
    })
  }
})
