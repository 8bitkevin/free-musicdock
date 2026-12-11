// 酷狗 KRC 歌词解析（纯逻辑，解压由调用方提供）。

import { decodeName } from './util'

const headExp = /^.*\[id:\$\w+\]\n/

export const parseLyric = str => {
  str = str.replace(/\r/g, '')
  if (headExp.test(str)) str = str.replace(headExp, '')
  const trans = str.match(/\[language:([\w=\\/+]+)\]/)
  let lyric
  let rlyric
  let tlyric
  if (trans) {
    str = str.replace(/\[language:[\w=\\/+]+\]\n/, '')
    const json = JSON.parse(Buffer.from(trans[1], 'base64').toString())
    for (const item of json.content) {
      switch (item.type) {
        case 0:
          rlyric = item.lyricContent
          break
        case 1:
          tlyric = item.lyricContent
          break
      }
    }
  }
  let i = 0
  let fmdlyric = str.replace(/\[((\d+),\d+)\].*/g, str => {
    const result = str.match(/\[((\d+),\d+)\].*/)
    let time = parseInt(result[2])
    const ms = (time % 1000).toString().padStart(3, '0')
    time /= 1000
    const m = parseInt(time / 60).toString().padStart(2, '0')
    time %= 60
    const s = parseInt(time).toString().padStart(2, '0')
    const formatted = `${m}:${s}.${ms}`
    if (rlyric) rlyric[i] = `[${formatted}]${rlyric[i]?.join('') ?? ''}`
    if (tlyric) tlyric[i] = `[${formatted}]${tlyric[i]?.join('') ?? ''}`
    i++
    return str.replace(result[1], formatted)
  })
  rlyric = rlyric ? rlyric.join('\n') : ''
  tlyric = tlyric ? tlyric.join('\n') : ''
  fmdlyric = fmdlyric.replace(/<(\d+,\d+),\d+>/g, '<$1>')
  fmdlyric = decodeName(fmdlyric)
  lyric = fmdlyric.replace(/<\d+,\d+>/g, '')
  rlyric = decodeName(rlyric)
  tlyric = decodeName(tlyric)
  return {
    lyric,
    tlyric,
    rlyric,
    fmdlyric,
  }
}
