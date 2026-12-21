import type { Story } from "@/editor/lib/types"
import { FPS, SAMPLE_RATE, VIDEO_HEIGHT, type VideoOutput } from "@/shared/lib/video-output"
import { audioBlobs, type SoundFactory } from "./audio"
import { drawOverlay } from "./drawOverlay"
import { createBandoriScene } from "./engine"
import { pool } from "./helpers"
import { play } from "./player"
import { collectAudioUrls } from "./preload"
import { H, W, type Dialog, type Telop } from "./types"

export async function renderBandori(story: Story, output: VideoOutput, volume: number) {
  const { signal } = output
  signal.throwIfAborted()
  const scale = VIDEO_HEIGHT / H
  const canvas = document.createElement("canvas")
  canvas.width = Math.round(W * scale)
  canvas.height = VIDEO_HEIGHT
  const screen = canvas.getContext("2d", { alpha: false })
  if (!screen) throw new Error("Could not create the export canvas.")
  // Work in the game's logical 1280 × 720 coordinates while drawing into a 1080p canvas.
  screen.scale(scale, scale)
  await output.start(canvas)
  signal.throwIfAborted()

  const buffers = new Map<string, AudioBuffer>()
  const playing = new Set<() => void>()
  // The same playback code controls BGM, effects, mouth movement and the wait for each voice.
  // Play/pause here only add/remove a source from the current video frame's mix.
  const sound: SoundFactory = (url, onEnd) => {
    const buffer = buffers.get(url)
    const start = ctx.clock.now()
    const mix = () => {
      if (buffer) output.mix(buffer, source.currentTime, source.volume, source.loop ? { start: 0, end: 0 } : undefined)
    }
    const source = {
      volume: 1, loop: false, ended: false, paused: true,
      get currentTime() { return (ctx.clock.now() - start) / 1000 },
      pause() {
        source.paused = true
        playing.delete(mix)
      },
      async play() {
        source.paused = false
        playing.add(mix)
        if (!buffer || !source.loop) {
          void ctx.clock.sleep(buffer?.duration ?? 0).then(() => {
            source.ended = true
            source.pause()
            onEnd?.()
          })
        }
      },
    }
    return source
  }

  let dialog: Dialog | null = null
  let dialogStart = 0
  let telop: Telop | null = null
  const { ctx, load, dispose } = createBandoriScene({
    host: document.createElement("div"),
    getStory: () => story,
    isAuto: () => true,
    ui: {
      setDialog: (value) => {
        dialog = value
        dialogStart = ctx.clock.now()
      },
      setTelop: (value) => { telop = value },
      setInfo: output.progress,
      setLine() {}, setPhase() {},
    },
  }, sound, scale)

  const abort = () => { ctx.token.dead = true }
  signal.addEventListener("abort", abort)
  try {
    const loaded = await load()
    signal.throwIfAborted()
    if (!loaded) throw new Error("Could not load the story.")
    const { scenario, warning } = loaded
    output.warning = warning
    output.progress("Preparing audio…")
    ctx.audio.setMaster(volume)
    const decoder = new OfflineAudioContext(2, 1, SAMPLE_RATE)
    await pool(collectAudioUrls(ctx, scenario).map((url) => async () => {
      const blobUrl = audioBlobs.get(url)
      if (!blobUrl) return
      const bytes = await (await fetch(blobUrl, { signal })).arrayBuffer()
      buffers.set(url, await decoder.decodeAudioData(bytes))
    }), 4)
    signal.throwIfAborted()

    // Cubism 2 uses its own clock for motions. Only override it during this stage's synchronous draw.
    const { UtSystem } = window as Window & { UtSystem?: { setUserTimeMSec(ms: number): void } }
    let finished = false
    const playback = play(ctx, scenario)
    const done = () => { finished = true }
    void playback.then(done, done)
    for (let n = 0; !finished; n++) {
      signal.throwIfAborted()
      const ms = n * 1000 / FPS
      ctx.clock.pump(ms)
      // Let all chained timeline promises settle before drawing, including zero-delay steps.
      if (typeof scheduler !== "undefined" && scheduler.yield) await scheduler.yield()
      else await new Promise((resolve) => setTimeout(resolve, 0))
      signal.throwIfAborted()
      if (finished) await playback
      try {
        UtSystem?.setUserTimeMSec(1 + ms) // 0 selects the wall clock
        for (const model of ctx.models.values()) model.update(1000 / FPS)
        ctx.app.render()
      } finally {
        UtSystem?.setUserTimeMSec(0)
      }
      screen.drawImage(ctx.app.view as HTMLCanvasElement, 0, 0, W, H)
      drawOverlay(screen, dialog, ms - dialogStart, telop)
      for (const mix of playing) mix()
      await output.frame()
    }
  } finally {
    signal.removeEventListener("abort", abort)
    dispose()
  }
}
