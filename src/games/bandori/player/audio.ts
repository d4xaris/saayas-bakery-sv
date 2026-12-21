import type { storyPlayerVolumes } from "@/shared/lib/player-settings"

export type Volumes = ReturnType<typeof storyPlayerVolumes>

// Audio files downloaded before playing (url -> blob URL). Kept between replays; cleared when it grows too big.
export const audioBlobs = new Map<string, string>()

export type Sound = Pick<HTMLAudioElement, "play" | "pause" | "paused" | "ended" | "currentTime" | "volume" | "loop">
export type SoundFactory = (url: string, onEnd?: () => void) => Sound

const browserSound: SoundFactory = (url, onEnd) => {
  const sound = new Audio(audioBlobs.get(url) ?? url)
  if (onEnd) {
    sound.addEventListener("ended", onEnd)
    sound.addEventListener("error", onEnd)
  }
  return sound
}

export interface AudioBank {
  /** model -> the voice it is speaking */
  mouth: Map<any, Sound>
  playVoice(url: string, volume: number, model: unknown): Promise<void>
  playSe(url: string, volume: number): void
  playBgm(url: string): void
  /** Music waits while the gate is closed (before the first location card is done). */
  setGate(open: boolean): void
  openGate(): void
  stopVoices(): void
  setMaster(level: number): void
  pauseAll(): void
  resumeAll(): void
  stopAll(): void
}

export function createAudioBank(volumes: Volumes, isPaused: () => boolean, makeSound = browserSound): AudioBank {
  let bgm: Sound | null = null
  let master = 1
  const baseVol = new WeakMap<Sound, number>()
  const voices: Sound[] = []
  const sfx: Sound[] = []
  const mouth = new Map<unknown, Sound>()
  let gateOpen = true
  let queued: string | null = null

  const setVol = (a: Sound, base: number) => {
    baseVol.set(a, base)
    a.volume = Math.min(1, Math.max(0, base * master))
  }
  const all = () => [bgm, ...voices, ...sfx].filter((a) => a !== null)

  const startBgm = (url: string) => {
    bgm?.pause()
    bgm = makeSound(url)
    bgm.loop = true
    setVol(bgm, volumes.Bgm)
    if (!isPaused()) void bgm.play().catch(() => {})
  }
  const stopVoices = () => {
    voices.splice(0).forEach((a) => a.pause())
    mouth.clear()
  }

  return {
    mouth,
    playVoice: (url, volume, model) => new Promise<void>((resolve) => {
      const a = makeSound(url, resolve)
      setVol(a, Math.min(1, volumes.Voice * volume))
      voices.push(a)
      if (model) mouth.set(model, a)
      a.play().catch(() => resolve())
    }),
    playSe: (url, volume) => {
      const a = makeSound(url)
      setVol(a, Math.min(1, volumes.Se * volume))
      sfx.push(a)
      void a.play().catch(() => {})
    },
    playBgm: (url) => {
      if (!gateOpen) {
        queued = url
        return
      }
      startBgm(url)
    },
    setGate: (open) => {
      gateOpen = open
    },
    openGate: () => {
      if (gateOpen) return
      gateOpen = true
      if (queued) {
        const url = queued
        queued = null
        startBgm(url)
      }
    },
    stopVoices,
    setMaster: (level) => {
      master = Math.min(1, Math.max(0, level))
      for (const a of all()) setVol(a, baseVol.get(a) ?? 1)
    },
    pauseAll: () => all().forEach((a) => a.pause()),
    resumeAll: () =>
      all().forEach((a) => {
        if (!a.ended) void a.play().catch(() => {})
      }),
    stopAll: () => {
      bgm?.pause()
      sfx.splice(0).forEach((a) => a.pause())
      stopVoices()
    },
  }
}
