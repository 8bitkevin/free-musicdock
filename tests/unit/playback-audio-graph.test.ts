import { describe, expect, it } from 'vitest'
import {
  AudioGraph,
  DEFAULT_EQUALIZER_FREQUENCIES,
  type AudioBufferLike,
  type AudioContextLike,
  type AudioElementLike,
  type AudioNodeLike,
  type AudioParamLike,
  type BiquadFilterNodeLike,
  type ConvolverNodeLike,
  type GainNodeLike,
  type MediaElementAudioSourceNodeLike,
} from '../../src/domain/playback/audio-graph'

class FakeParam implements AudioParamLike {
  value = 0
}

class FakeNode implements AudioNodeLike {
  connections: AudioNodeLike[] = []
  disconnectCount = 0

  connect(destination: AudioNodeLike): AudioNodeLike {
    this.connections.push(destination)
    return destination
  }

  disconnect(): void {
    this.connections = []
    this.disconnectCount += 1
  }
}

class FakeSource extends FakeNode implements MediaElementAudioSourceNodeLike {}

class FakeGain extends FakeNode implements GainNodeLike {
  gain = new FakeParam()
}

class FakeFilter extends FakeNode implements BiquadFilterNodeLike {
  type = 'peaking'
  frequency = new FakeParam()
  Q = new FakeParam()
  gain = new FakeParam()
}

class FakeConvolver extends FakeNode implements ConvolverNodeLike {
  buffer: AudioBufferLike | null = null
}

class FakeAnalyser extends FakeNode {
  fftSize = 0
}

class FakeContext implements AudioContextLike {
  currentTime = 0
  sampleRate = 48000
  state = 'running'
  destination = new FakeNode()
  sources: FakeSource[] = []
  gains: FakeGain[] = []
  filters: FakeFilter[] = []
  convolvers: FakeConvolver[] = []
  analysers: FakeAnalyser[] = []
  mediaElements: AudioElementLike[] = []
  resumeCount = 0
  closeCount = 0

  createMediaElementSource(element: AudioElementLike): FakeSource {
    this.mediaElements.push(element)
    const source = new FakeSource()
    this.sources.push(source)
    return source
  }

  createGain(): FakeGain {
    const node = new FakeGain()
    this.gains.push(node)
    return node
  }

  createBiquadFilter(): FakeFilter {
    const node = new FakeFilter()
    this.filters.push(node)
    return node
  }

  createConvolver(): FakeConvolver {
    const node = new FakeConvolver()
    this.convolvers.push(node)
    return node
  }

  createAnalyser(): FakeAnalyser {
    const node = new FakeAnalyser()
    this.analysers.push(node)
    return node
  }

  async decodeAudioData(): Promise<AudioBufferLike> {
    return { duration: 2, length: 96_000 }
  }

  async resume(): Promise<void> {
    this.resumeCount += 1
    this.state = 'running'
  }

  async close(): Promise<void> {
    this.closeCount += 1
    this.state = 'closed'
  }
}

class FakeElement implements AudioElementLike {
  src = ''
  volume = 1
  muted = false
  playbackRate = 1
  preservesPitch = true
  currentTime = 0
  duration = 180
  paused = true
  loadCount = 0
  playCount = 0
  pauseCount = 0
  sinkIds: string[] = []
  sinkFailuresLeft = 0

  load(): void {
    this.loadCount += 1
  }

  async play(): Promise<void> {
    this.playCount += 1
    this.paused = false
  }

  pause(): void {
    this.pauseCount += 1
    this.paused = true
  }

  async setSinkId(deviceId: string): Promise<void> {
    if (this.sinkFailuresLeft > 0) {
      this.sinkFailuresLeft -= 1
      throw new Error('sink unavailable')
    }
    this.sinkIds.push(deviceId)
  }
}

const createGraph = (options: { volume?: number; muted?: boolean; playbackRate?: number; equalizer?: number[] } = {}) => {
  const context = new FakeContext()
  const element = new FakeElement()
  const graph = new AudioGraph({ context, createElement: () => element, ...options })
  return { context, element, graph }
}

describe('AudioGraph 节点拓扑', () => {
  it('构建 Element → Source → Gain → 10 段 EQ → Analyser → Destination', () => {
    const { context, element, graph } = createGraph()

    expect(context.mediaElements).toEqual([element])
    expect(element.volume).toBe(1)
    expect(element.preservesPitch).toBe(true)

    expect(context.gains).toHaveLength(1)
    expect(context.filters).toHaveLength(DEFAULT_EQUALIZER_FREQUENCIES.length)
    expect(context.analysers).toHaveLength(1)

    const gain = context.gains[0]
    const analyser = context.analysers[0]
    expect(gain).toBeDefined()
    expect(analyser).toBeDefined()
    expect(graph.audio).toBe(element)

    expect(context.sources[0]?.connections).toEqual([gain])
    expect(gain?.connections[0]).toBe(context.filters[0])

    context.filters.forEach((filter, index) => {
      expect(filter.type).toBe('peaking')
      expect(filter.frequency.value).toBe(DEFAULT_EQUALIZER_FREQUENCIES[index])
      expect(filter.Q.value).toBe(1)
      expect(filter.gain.value).toBe(0)
      if (index < context.filters.length - 1) {
        expect(filter.connections[0]).toBe(context.filters[index + 1])
      }
    })

    expect(context.filters.at(-1)?.connections).toEqual([analyser])
    expect(analyser?.connections).toEqual([context.destination])
  })

  it('应用初始音量、静音与 EQ', () => {
    const { context, graph } = createGraph({ volume: 0.35, muted: true, equalizer: [3, -4] })

    expect(graph.volume).toBe(0.35)
    expect(graph.muted).toBe(true)
    expect(context.gains[0]?.gain.value).toBe(0)
    expect(context.filters[0]?.gain.value).toBe(3)
    expect(context.filters[1]?.gain.value).toBe(-4)
  })
})

describe('AudioGraph 音量与播放控制', () => {
  it('音量钳制在 0..1，静音切换恢复原音量', () => {
    const { context, graph } = createGraph({ volume: 0.5 })

    graph.setVolume(1.5)
    expect(graph.volume).toBe(1)
    expect(context.gains[0]?.gain.value).toBe(1)

    graph.setVolume(-1)
    expect(graph.volume).toBe(0)
    expect(context.gains[0]?.gain.value).toBe(0)

    graph.setVolume(0.6)
    graph.setMuted(true)
    expect(context.gains[0]?.gain.value).toBe(0)
    graph.setMuted(false)
    expect(context.gains[0]?.gain.value).toBe(0.6)
  })

  it('play 在上下文挂起时先恢复，pause 直接暂停元素', async () => {
    const { context, element, graph } = createGraph()
    context.state = 'suspended'

    await graph.play()
    expect(context.resumeCount).toBe(1)
    expect(element.playCount).toBe(1)
    expect(graph.paused).toBe(false)

    graph.pause()
    expect(element.pauseCount).toBe(1)
    expect(graph.paused).toBe(true)
  })

  it('load 设置地址并触发加载', () => {
    const { element, graph } = createGraph()
    graph.load('https://example.com/a.mp3')

    expect(element.src).toBe('https://example.com/a.mp3')
    expect(element.loadCount).toBe(1)
  })

  it('seek 钳制在有效区间', () => {
    const { element, graph } = createGraph()
    element.duration = 100

    graph.seek(-5)
    expect(graph.position).toBe(0)
    graph.seek(30)
    expect(graph.position).toBe(30)
    graph.seek(500)
    expect(graph.position).toBe(100)

    element.duration = Number.NaN
    graph.seek(12)
    expect(graph.position).toBe(12)
  })

  it('变速钳制在 0.5..2 并保持音高', () => {
    const { element, graph } = createGraph()

    graph.setPlaybackRate(0.1)
    expect(element.playbackRate).toBe(0.5)
    graph.setPlaybackRate(3)
    expect(element.playbackRate).toBe(2)
    expect(element.preservesPitch).toBe(true)
    expect(graph.playbackRate).toBe(2)
  })
})

describe('AudioGraph EQ 与混响', () => {
  it('EQ 增益按频段写入并钳制，reset 归零', () => {
    const { context, graph } = createGraph()
    graph.setEqualizer([20, -20, 4])

    expect(context.filters[0]?.gain.value).toBe(12)
    expect(context.filters[1]?.gain.value).toBe(-12)
    expect(context.filters[2]?.gain.value).toBe(4)

    graph.resetEqualizer()
    expect(context.filters.every(filter => filter.gain.value === 0)).toBe(true)
  })

  it('设置混响后改走 Convolver，清除后恢复直连', () => {
    const { context, graph } = createGraph()
    const analyser = context.analysers[0]
    const eqOutput = context.filters.at(-1)
    const buffer: AudioBufferLike = { duration: 2, length: 96_000 }

    graph.setReverbBuffer(buffer)
    expect(context.convolvers).toHaveLength(1)
    const convolver = context.convolvers[0]
    expect(convolver?.buffer).toBe(buffer)
    expect(eqOutput?.connections).toEqual([convolver])
    expect(convolver?.connections).toEqual([analyser])

    graph.clearReverb()
    expect(convolver?.buffer).toBeNull()
    expect(eqOutput?.connections).toEqual([analyser])
  })

  it('setReverbImpulse 解码后挂载混响', async () => {
    const { context, graph } = createGraph()
    await graph.setReverbImpulse(new ArrayBuffer(8))

    expect(context.convolvers).toHaveLength(1)
    expect(context.convolvers[0]?.buffer).not.toBeNull()
  })
})

describe('AudioGraph 输出设备与释放', () => {
  it('设备切换成功时更新设备 id', async () => {
    const { element, graph } = createGraph()
    const result = await graph.setOutputDevice('device-1')

    expect(result).toEqual({ ok: true, deviceId: 'device-1' })
    expect(graph.outputDevice).toBe('device-1')
    expect(element.sinkIds).toEqual(['device-1'])
  })

  it('切换失败时回退默认设备并返回 ok=false', async () => {
    const { element, graph } = createGraph()
    element.sinkFailuresLeft = 1

    const result = await graph.setOutputDevice('device-2')

    expect(result).toEqual({ ok: false, deviceId: 'default' })
    expect(graph.outputDevice).toBe('default')
    expect(element.sinkIds).toEqual(['default'])
  })

  it('元素不支持 setSinkId 时返回 ok=false', async () => {
    const context = new FakeContext()
    const element = new FakeElement()
    Object.defineProperty(element, 'setSinkId', { value: undefined })
    const graph = new AudioGraph({ context, createElement: () => element })

    const result = await graph.setOutputDevice('device-3')
    expect(result).toEqual({ ok: false, deviceId: 'default' })
    expect(graph.outputDevice).toBe('default')
  })

  it('dispose 暂停并断开全部节点', () => {
    const { context, element, graph } = createGraph()

    graph.dispose()

    expect(element.pauseCount).toBe(1)
    expect(context.sources[0]?.connections).toHaveLength(0)
    expect(context.gains[0]?.connections).toHaveLength(0)
    expect(context.filters.every(filter => filter.connections.length === 0)).toBe(true)
    expect(context.analysers[0]?.connections).toHaveLength(0)
  })
})
