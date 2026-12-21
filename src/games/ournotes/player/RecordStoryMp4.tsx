import { useEffect, useRef, useState } from "react"
import type { StoryPlayer } from "ournotes-player/story"

// A generic video/mp4 request can silently choose VP9/Opus, which many MP4 players cannot open.
const MP4_TYPE = 'video/mp4;codecs="avc1.42E01E,mp4a.40.2"'

type PlayerAudio = { master: AudioNode; ctx: AudioContext }

function playerAudio(player: StoryPlayer): PlayerAudio | null {
  const audio = player.session?.ctx.audio as Partial<PlayerAudio> | undefined
  return audio?.master && audio.ctx ? audio as PlayerAudio : null
}

export default function RecordStoryMp4({ player, title }: { player: StoryPlayer; title: string }) {
  const [recording, setRecording] = useState(false)
  const [error, setError] = useState("")
  const recorderRef = useRef<MediaRecorder | null>(null)
  const cleanupRef = useRef<(() => void) | null>(null)
  const cancelledRef = useRef(false)

  useEffect(() => () => {
    // Leaving the page cancels the recording rather than downloading a partial file.
    cancelledRef.current = true
    if (recorderRef.current?.state === "recording") recorderRef.current.stop()
    cleanupRef.current?.()
    recorderRef.current = null
  }, [player])

  const stop = () => recorderRef.current?.stop()

  const start = () => {
    setError("")
    cancelledRef.current = false
    if (typeof MediaRecorder === "undefined" || !MediaRecorder.isTypeSupported(MP4_TYPE)
      || typeof player.canvas.captureStream !== "function") {
      setError("MP4 recording is not supported here. Try the latest desktop Chrome or Edge.")
      return
    }

    const audio = playerAudio(player)
    if (!audio) {
      setError("The story audio is not ready. Wait for the story to load and try again.")
      return
    }

    let video: MediaStream | null = null
    let destination: MediaStreamAudioDestinationNode | null = null
    let connected: AudioNode | null = null
    try {
      video = player.canvas.captureStream(30)
      destination = audio.ctx.createMediaStreamDestination()
      const stream = new MediaStream([...video.getVideoTracks(), ...destination.stream.getAudioTracks()])
      const chunks: Blob[] = []
      const recorder = new MediaRecorder(stream, { mimeType: MP4_TYPE })
      const output = destination
      const source = video

      const connectAudio = () => {
        const currentAudio = playerAudio(player)
        if (!currentAudio || currentAudio.ctx !== audio.ctx) {
          cancelledRef.current = true
          setError("The story audio restarted during recording. Please record without seeking.")
          stop()
          return
        }
        const current = currentAudio.master
        if (current === connected) return
        if (connected) {
          try { connected.disconnect(output) } catch { /* the previous session may already be gone */ }
        }
        current.connect(output)
        connected = current
      }
      const cleanup = () => {
        player.removeEventListener("line", connectAudio)
        player.removeEventListener("play", connectAudio)
        player.removeEventListener("ended", stop)
        if (connected) {
          try { connected.disconnect(output) } catch { /* player may have disposed this session */ }
        }
        source.getTracks().forEach((track) => track.stop())
        output.stream.getTracks().forEach((track) => track.stop())
        cleanupRef.current = null
      }

      recorder.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data)
      }
      recorder.onerror = () => {
        cancelledRef.current = true
        setError("Recording failed. Please try again.")
        setRecording(false)
      }
      recorder.onstop = () => {
        cleanup()
        recorderRef.current = null
        if (cancelledRef.current) return
        setRecording(false)
        if (!chunks.length) {
          setError("No video was recorded. Please try again.")
          return
        }
        const url = URL.createObjectURL(new Blob(chunks, { type: "video/mp4" }))
        const link = document.createElement("a")
        link.href = url
        link.download = `${title.replace(/[^\w-]+/g, "_") || "story"}.mp4`
        link.click()
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
      }

      connectAudio()
      player.addEventListener("line", connectAudio)
      player.addEventListener("play", connectAudio)
      player.addEventListener("ended", stop)
      cleanupRef.current = cleanup
      recorderRef.current = recorder
      recorder.start(1000)
      setRecording(true)
      player.setAuto(true)
      player.play()
    } catch (cause) {
      cancelledRef.current = true
      if (recorderRef.current?.state === "recording") recorderRef.current.stop()
      cleanupRef.current?.()
      video?.getTracks().forEach((track) => track.stop())
      destination?.stream.getTracks().forEach((track) => track.stop())
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  return (
    <div className="hidden space-y-2 md:block">
      <button type="button" className="btn" onClick={recording ? stop : start}>
        {recording ? "Stop & download MP4" : "Record story as MP4"}
      </button>
      <p className="text-xs text-neutral-400">
        {recording
          ? "Recording the player directly. The MP4 downloads when the story ends or you stop."
          : "Starts playing automatically and records the story screen and its sound in real time."}
      </p>
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
    </div>
  )
}
