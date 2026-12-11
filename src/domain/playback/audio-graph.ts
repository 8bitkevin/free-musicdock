/**
 * 音频图领域模型。
 *
 * 纯 TypeScript：不 import DOM / Node / Electron。
 * 通过构造函数注入 `AudioContextLike` 与音频元素工厂，渲染层负责提供真实 Web Audio 实现。
 * 节点拓扑：Element → Source → Gain → EQ(Biquad x10) → Convolver(可选) → Analyser → Destination。
 */

export const DEFAULT_EQUALIZER_FREQUENCIES = [
  31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000,
] as const

export const MIN_PLAYBACK_RATE = 0.5
export const MAX_PLAYBACK_RATE = 2
export const MIN_EQUALIZER_GAIN = -12
export const MAX_EQUALIZER_GAIN = 12
export const DEFAULT_VOLUME = 0.8
export const DEFAULT_FFT_SIZE = 2048

export interface AudioParamLike {
  value: number
  setValueAtTime?(value: number, startTime: number): void
  linearRampToValueAtTime?(value: number, endTime: number): void
}

export interface AudioNodeLike {
  connect(destination: AudioNodeLike): AudioNodeLike
  disconnect(): void
}

export interface GainNodeLike extends AudioNodeLike {
  gain: AudioParamLike
}

export interface BiquadFilterNodeLike extends AudioNodeLike {
  type: string
  frequency: AudioParamLike
  Q: AudioParamLike
  gain: AudioParamLike
}

export interface ConvolverNodeLike extends AudioNodeLike {
  buffer: AudioBufferLike | null
}

export interface AnalyserNodeLike extends AudioNodeLike {
  fftSize: number
}

export interface MediaElementAudioSourceNodeLike extends AudioNodeLike {}

export interface AudioBufferLike {
  readonly duration: number
  readonly length: number
}

export interface AudioContextLike {
  readonly currentTime: number
  readonly sampleRate: number
  readonly state: string
  readonly destination: AudioNodeLike
  createMediaElementSource(element: AudioElementLike): MediaElementAudioSourceNodeLike
  createGain(): GainNodeLike
  createBiquadFilter(): BiquadFilterNodeLike
  createConvolver(): ConvolverNodeLike
  createAnalyser(): AnalyserNodeLike
  decodeAudioData(data: ArrayBuffer): Promise<AudioBufferLike>
  resume(): Promise<void>
  close(): Promise<void>
}

export interface AudioElementLike {
  src: string
  volume: number
  muted: boolean
  playbackRate: number
  preservesPitch?: boolean
  currentTime: number
  readonly duration: number
  readonly paused: boolean
  load(): void
  play(): Promise<void>
  pause(): void
  setSinkId?(deviceId: string): Promise<void>
}

export interface AudioGraphOptions {
  context: AudioContextLike
  createElement: () => AudioElementLike
  volume?: number
  muted?: boolean
  playbackRate?: number
  /** 初始 EQ 增益（dB），按下标对应默认频段。 */
  equalizer?: readonly number[]
}

export interface OutputDeviceResult {
  ok: boolean
  deviceId: string
}

const clamp = (value: number, min: number, max: number): number => {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, value))
}

export class AudioGraph {
  private readonly context: AudioContextLike
  private readonly element: AudioElementLike
  private readonly source: MediaElementAudioSourceNodeLike
  private readonly volumeGain: GainNodeLike
  private readonly filters: BiquadFilterNodeLike[] = []
  private readonly eqOutput: AudioNodeLike
  private readonly analyser: AnalyserNodeLike
  private reverb: ConvolverNodeLike | null = null
  private reverbConnected = false
  private volumeValue: number
  private mutedValue: boolean
  private outputDeviceId = 'default'

  constructor(options: AudioGraphOptions) {
    this.context = options.context
    this.element = options.createElement()
    // 音量统一走 Gain 节点，元素自身音量固定 1，避免双重衰减
    this.element.volume = 1
    this.volumeValue = clamp(options.volume ?? DEFAULT_VOLUME, 0, 1)
    this.mutedValue = options.muted ?? false
    this.element.playbackRate = clamp(options.playbackRate ?? 1, MIN_PLAYBACK_RATE, MAX_PLAYBACK_RATE)
    this.element.preservesPitch = true

    this.source = this.context.createMediaElementSource(this.element)
    this.volumeGain = this.context.createGain()
    this.volumeGain.gain.value = this.mutedValue ? 0 : this.volumeValue
    this.source.connect(this.volumeGain)

    let tail: AudioNodeLike = this.volumeGain
    for (const frequency of DEFAULT_EQUALIZER_FREQUENCIES) {
      const filter = this.context.createBiquadFilter()
      filter.type = 'peaking'
      filter.frequency.value = frequency
      filter.Q.value = 1
      filter.gain.value = 0
      tail.connect(filter)
      tail = filter
      this.filters.push(filter)
    }

    this.analyser = this.context.createAnalyser()
    this.analyser.fftSize = DEFAULT_FFT_SIZE
    this.eqOutput = tail
    this.eqOutput.connect(this.analyser)
    this.analyser.connect(this.context.destination)

    if (options.equalizer) this.setEqualizer(options.equalizer)
  }

  get audio(): AudioElementLike {
    return this.element
  }

  get analyserNode(): AnalyserNodeLike {
    return this.analyser
  }

  get volume(): number {
    return this.volumeValue
  }

  get muted(): boolean {
    return this.mutedValue
  }

  get playbackRate(): number {
    return this.element.playbackRate
  }

  get position(): number {
    return this.element.currentTime
  }

  get duration(): number {
    return this.element.duration
  }

  get paused(): boolean {
    return this.element.paused
  }

  get outputDevice(): string {
    return this.outputDeviceId
  }

  load(url: string): void {
    this.element.src = url
    this.element.load()
  }

  async play(): Promise<void> {
    if (this.context.state === 'suspended') await this.context.resume()
    await this.element.play()
  }

  pause(): void {
    this.element.pause()
  }

  seek(seconds: number): void {
    const duration = this.element.duration
    const max = Number.isFinite(duration) && duration > 0 ? duration : Math.max(0, seconds)
    this.element.currentTime = clamp(seconds, 0, max)
  }

  setVolume(volume: number): void {
    this.volumeValue = clamp(volume, 0, 1)
    this.applyGain()
  }

  setMuted(muted: boolean): void {
    this.mutedValue = muted
    this.applyGain()
  }

  setPlaybackRate(rate: number): void {
    this.element.playbackRate = clamp(rate, MIN_PLAYBACK_RATE, MAX_PLAYBACK_RATE)
    this.element.preservesPitch = true
  }

  /** 按下标覆盖 EQ 增益（dB），越界值会被钳制；缺失的频段保持不变。 */
  setEqualizer(gains: readonly number[]): void {
    gains.forEach((gain, index) => {
      const filter = this.filters[index]
      if (!filter) return
      filter.gain.value = clamp(gain, MIN_EQUALIZER_GAIN, MAX_EQUALIZER_GAIN)
    })
  }

  resetEqualizer(): void {
    this.setEqualizer(this.filters.map(() => 0))
  }

  /** 设置混响脉冲响应；传入 null 关闭混响。 */
  setReverbBuffer(buffer: AudioBufferLike | null): void {
    if (!buffer) {
      this.clearReverb()
      return
    }
    const convolver = this.ensureReverb()
    convolver.buffer = buffer
    if (this.reverbConnected) return
    this.eqOutput.disconnect()
    this.eqOutput.connect(convolver)
    convolver.connect(this.analyser)
    this.reverbConnected = true
  }

  async setReverbImpulse(data: ArrayBuffer): Promise<void> {
    const buffer = await this.context.decodeAudioData(data)
    this.setReverbBuffer(buffer)
  }

  clearReverb(): void {
    if (this.reverb) this.reverb.buffer = null
    if (!this.reverbConnected) return
    this.reverb?.disconnect()
    this.eqOutput.disconnect()
    this.eqOutput.connect(this.analyser)
    this.reverbConnected = false
  }

  /** 切换输出设备；失败时回退默认设备并返回 ok=false 供上层提示。 */
  async setOutputDevice(deviceId: string): Promise<OutputDeviceResult> {
    if (!this.element.setSinkId) {
      this.outputDeviceId = 'default'
      return { ok: false, deviceId: this.outputDeviceId }
    }
    try {
      await this.element.setSinkId(deviceId)
      this.outputDeviceId = deviceId
      return { ok: true, deviceId }
    } catch {
      try {
        await this.element.setSinkId('default')
      } catch {
        // 回退也失败时保持默认标记，由上层提示
      }
      this.outputDeviceId = 'default'
      return { ok: false, deviceId: 'default' }
    }
  }

  dispose(): void {
    this.element.pause()
    this.source.disconnect()
    this.volumeGain.disconnect()
    for (const filter of this.filters) filter.disconnect()
    this.reverb?.disconnect()
    this.analyser.disconnect()
  }

  private applyGain(): void {
    this.volumeGain.gain.value = this.mutedValue ? 0 : this.volumeValue
  }

  private ensureReverb(): ConvolverNodeLike {
    if (!this.reverb) this.reverb = this.context.createConvolver()
    return this.reverb
  }
}
