import { STORY_FRAME_RATE, StorySession, type StoryCommand, type StoryPlayer, type StorySessionOptions } from "ournotes-player/story"
import { FPS, SAMPLE_RATE, VIDEO_HEIGHT, type VideoOutput } from "@/shared/lib/video-output"

function waitFor(video: HTMLVideoElement, event: "loadeddata" | "seeked", signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const listeners = new AbortController()
    const options = { signal: listeners.signal }
    const timer = setTimeout(failed, 15_000)
    function finish() {
      clearTimeout(timer)
      listeners.abort()
    }
    function failed() {
      finish()
      reject(new Error("Could not decode a video in this story."))
    }
    video.addEventListener(event, () => { finish(); resolve() }, options)
    video.addEventListener("error", failed, options)
    signal.addEventListener("abort", failed, options)
    if (video.error || signal.aborted) failed()
  })
}

// The library prepares Movie and Clip elements in script order. Its hold mode
// advances their timeline by game time, leaving us to seek the picture before drawing.
function embeddedVideo(output: VideoOutput, volume: number) {
  const queue = new Set<HTMLVideoElement>()
  const tracks = new WeakMap<HTMLVideoElement, AudioBuffer>()
  return {
    connect(video: HTMLVideoElement) {
      queue.add(video)
      return { disconnect: () => queue.delete(video) }
    },
    async sync(session: StorySession) {
      const pos = session.video
      if (!pos || pos.time >= pos.duration) return
      const video = queue.values().next().value
      if (!video) throw new Error("The video in this story did not load.")
      if (video.readyState < 2) await waitFor(video, "loadeddata", output.signal)
      if (video.currentTime !== pos.time) {
        video.currentTime = pos.time
        await waitFor(video, "seeked", output.signal)
      }
      if (!volume) return
      if (!tracks.has(video)) {
        const { episode, story, assets } = session.ctx
        const row = episode.commands.find((c: StoryCommand) => c.i === pos.row)
        const rec = assets.json(story.videos).videos[row.VideoID]
        if (!rec.master._hasAudio) return
        const decoder = new OfflineAudioContext(2, 1, SAMPLE_RATE)
        tracks.set(video, await decoder.decodeAudioData(assets.arrayBuffer(rec.file)))
      }
    },
    mix(session: StorySession, offset: number) {
      const video = queue.values().next().value
      const track = video && tracks.get(video)
      const pos = session.video
      if (track && pos && pos.time < pos.duration) output.mix(track, pos.time + offset, volume)
    },
  }
}

// ournotes-player 0.1.6 exposes a sound manager factory but not the manager class.
// Reuse its cue logic and the preview's decoded buffers. Only this session's gain
// changes and sources advance, on the same clock as the animation and lip sync.
function offlineAudio(preview: StorySession, output: VideoOutput, volume: number) {
  const source = preview.ctx.audio
  let mix: (offset: number) => void = () => {}
  const movies = embeddedVideo(output, volume)
  if (!source.buffers && source.sounds) throw new Error("Reload the preview with Web Audio enabled to export sound.")

  const audio: StorySessionOptions["audio"] = (resolve, loop, { assets }) => {
    const context = {
      get currentTime() { return loop.frameCount / STORY_FRAME_RATE },
      state: "running",
      // The manager schedules gains at the current time. Apply them immediately
      // instead of waiting for the browser's audio thread to update AudioParam.
      createGain: () => ({
        gain: { value: 1, setValueAtTime(value: number) { this.value = value } },
        connect() {},
      }),
      createBufferSource: () => ({
        loop: false, loopStart: 0, loopEnd: 0,
        connect: (gain: unknown) => gain,
        start() {},
        stop() {},
      }),
    }
    const manager = new source.constructor(resolve, loop, { assets, context, sounds: false })
    manager.connectMedia = movies.connect
    if (!source.buffers) return manager
    manager.buffers = new Map(source.buffers)
    manager.setFastForward(true)
    mix = (offset = 0) => {
      for (const cue of manager.playing.values()) {
        const elapsed = context.currentTime - cue.startCtx + offset
        const gain = cue.gain.gain.value * manager.buses[cue.category].gain.value * volume
        const region = cue.src.loop ? { start: cue.src.loopStart, end: cue.src.loopEnd } : undefined
        output.mix(cue.playBuf, cue.bufStart + elapsed, gain, region)
      }
    }
    return manager
  }
  return { audio, mix: (offset: number) => mix(offset), movies }
}

export async function renderOurNotes(player: StoryPlayer, output: VideoOutput, volume: number): Promise<void> {
  output.signal.throwIfAborted()
  const preview = player.session
  if (!preview) throw new Error("Wait for the preview to load before exporting.")
  const { commands } = StorySession.requirements(preview.assets)
  const hasMovies = commands.includes("Movie") || commands.includes("Clip")
  if (commands.includes("ChoiceShow")) {
    throw new Error("This story requires an interactive choice and cannot be exported automatically.")
  }

  const sound = offlineAudio(preview, output, volume)
  const canvas = document.createElement("canvas")
  // The Our Notes stage is 13:6; keep its full frame while exporting at 1080 pixels high.
  canvas.width = VIDEO_HEIGHT * 13 / 6
  canvas.height = VIDEO_HEIGHT
  const gl = canvas.getContext("webgl2", {
    alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true,
  })
  if (!gl) throw new Error("Enable WebGL 2 to export this story.")

  let session: Awaited<ReturnType<typeof StorySession.create>> | undefined
  try {
    session = await StorySession.create(gl, preview.assets, {
      lang: preview.lang, seed: preview.seed, auto: true, audio: sound.audio,
    })
    output.signal.throwIfAborted()
    if ("hostKind" in session && !session.isAuto) {
      // Overlay sessions ignore setAuto(). Use the same auto mode as the
      // library's after-live host, including its voice and text wait times.
      const overlay = session as typeof session & { player: { advanceMode: number } }
      overlay.player.advanceMode = 1
    }
    if (!session.isAuto) throw new Error("Autoplay is unavailable for this story.")
    if (hasMovies && "setPaused" in session) session.setPaused(true)
    await output.start(canvas)
    session.play()
    while (!session.ended) {
      output.signal.throwIfAborted()
      await session.step({ draw: !hasMovies })
      if (hasMovies && "video" in session) {
        await sound.movies.sync(session)
        session.render()
      }
      if (gl.isContextLost()) throw new Error("WebGL context lost. Reload the preview and try again.")
      // The game advances at 30 Hz. Encode two 60-fps frames per game step,
      // with separately mixed audio for each half-frame; the visuals repeat.
      for (let i = 0; i < FPS / STORY_FRAME_RATE; i++) {
        const offset = i / FPS
        sound.mix(offset)
        if (hasMovies && "video" in session) sound.movies.mix(session, offset)
        await output.frame()
      }
    }
    if (session.endReason !== 0) throw new Error("The story stopped before the end. Check it in Preview.")
  } finally {
    await session?.dispose()
    gl.getExtension("WEBGL_lose_context")?.loseContext()
  }
}
