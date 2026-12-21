import {
  AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, Quality, WebMOutputFormat,
  canEncodeAudio, canEncodeVideo,
} from "mediabunny"

export const FPS = 30
export const SAMPLE_RATE = 48_000
export const VIDEO_HEIGHT = 1080
const SAMPLES = SAMPLE_RATE / FPS

/** Both players submit a picture and exactly one frame's worth of stereo PCM, independent of wall time. */
export class VideoOutput {
  readonly signal: AbortSignal
  readonly progress: (message: string) => void
  warning = ""
  private readonly target = new BufferTarget()
  private output?: Output
  private video!: CanvasSource
  private audio!: AudioBufferSource
  private mp4 = false
  private frames = 0
  private pcm = new AudioBuffer({ numberOfChannels: 2, length: SAMPLES, sampleRate: SAMPLE_RATE })

  constructor(signal: AbortSignal, progress: (message: string) => void) {
    this.signal = signal
    this.progress = progress
  }

  async start(canvas: HTMLCanvasElement) {
    this.signal.throwIfAborted()
    const video = { width: canvas.width, height: canvas.height, frameRate: FPS, quality: new Quality("high") }
    const audio = { numberOfChannels: 2, sampleRate: SAMPLE_RATE, quality: new Quality({ bitrate: 160_000 }) }
    this.mp4 = await canEncodeVideo("avc", video) && await canEncodeAudio("aac", audio)
    if (!this.mp4 && !(await canEncodeVideo("vp9", video) && await canEncodeAudio("opus", audio))) {
      throw new Error("Video export needs WebCodecs. Try desktop Chrome on localhost or HTTPS.")
    }
    this.output = new Output({ format: this.mp4 ? new Mp4OutputFormat() : new WebMOutputFormat(), target: this.target })
    this.video = new CanvasSource(canvas, { codec: this.mp4 ? "avc" : "vp9", quality: video.quality })
    this.audio = new AudioBufferSource({ codec: this.mp4 ? "aac" : "opus", quality: audio.quality })
    this.output.addVideoTrack(this.video, { frameRate: FPS })
    this.output.addAudioTrack(this.audio)
    await this.output.start()
  }

  /** Sources are decoded at 48 kHz. Offset and loop points are in seconds. */
  mix(buffer: AudioBuffer, offset: number, gain: number, loop?: { start: number; end: number }) {
    if (!gain) return
    const first = Math.round(offset * SAMPLE_RATE)
    const start = loop ? Math.round(loop.start * SAMPLE_RATE) : 0
    const end = loop?.end ? Math.min(buffer.length, Math.round(loop.end * SAMPLE_RATE)) : buffer.length
    for (let ch = 0; ch < 2; ch++) {
      const src = buffer.getChannelData(Math.min(ch, buffer.numberOfChannels - 1))
      const dst = this.pcm.getChannelData(ch)
      let pos = first
      for (let i = 0; i < SAMPLES; i++, pos++) {
        if (pos < 0) continue
        if (pos >= end) {
          if (!loop || end <= start) break
          pos = start + (pos - start) % (end - start)
        }
        dst[i] += gain * src[pos]
      }
    }
  }

  async frame() {
    this.signal.throwIfAborted()
    // Submit the canvas before yielding, while its WebGL drawing buffer is still valid.
    await Promise.all([this.video.add(this.frames / FPS, 1 / FPS), this.audio.add(this.pcm)])
    for (let ch = 0; ch < 2; ch++) this.pcm.getChannelData(ch).fill(0)
    this.frames++
    if (this.frames === 1 || this.frames % FPS === 0) {
      const sec = Math.floor(this.frames / FPS)
      this.progress(`Rendered ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")} · ${this.mp4 ? "MP4" : "WebM"}`)
    }
  }

  async save(title: string) {
    this.signal.throwIfAborted()
    if (!this.output || !this.frames) throw new Error("The story produced no frames.")
    this.progress("Saving video…")
    await this.output.finalize()
    this.signal.throwIfAborted()
    const ext = this.mp4 ? "mp4" : "webm"
    const data = new Blob([this.target.buffer!], { type: `video/${ext}` })
    const a = document.createElement("a")
    a.href = URL.createObjectURL(data)
    a.download = `${(title.trim() || "story").replace(/[\\/:*?"<>|]/g, "_")}.${ext}`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30_000)
    return this.mp4 ? "MP4" : "WebM"
  }

  async dispose() {
    if (this.output && this.output.state !== "finalized") await this.output.cancel()
  }
}
