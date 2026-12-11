// 渲染层酷狗 KRC 解码：解压通过 Main 的 zlib 桥完成。

import { parseLyric } from '@common/utils/lyricUtils/kgParse'

const enc_key = Buffer.from([0x40, 0x47, 0x61, 0x77, 0x5e, 0x32, 0x74, 0x47, 0x51, 0x36, 0x31, 0x2d, 0xce, 0xd2, 0x6e, 0x69], 'binary')

const decodeLyric = async(str) => {
  if (!str.length) return ''
  const bufStr = Buffer.from(str, 'base64').subarray(4)
  for (let i = 0, len = bufStr.length; i < len; i++) {
    bufStr[i] = bufStr[i] ^ enc_key[i % 16]
  }
  const result = await window.fmd.zlib.inflate({ data: bufStr })
  return Buffer.from(result).toString()
}

export const decodeKrc = async(data) => {
  return parseLyric(await decodeLyric(data))
}
