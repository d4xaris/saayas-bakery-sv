import { useEffect, useRef, useState } from "react"
import type { VideoOutput } from "@/shared/lib/video-output"

interface Props {
  title: string
  disabled?: boolean
  renderVideo: (output: VideoOutput) => Promise<void>
}

export default function VideoExport({ title, disabled, renderVideo }: Props) {
  const job = useRef<AbortController | null>(null)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState("")
  const [error, setError] = useState("")

  useEffect(() => () => job.current?.abort(), [])

  async function start() {
    if (job.current) return
    const controller = new AbortController()
    job.current = controller
    setBusy(true)
    setStatus("Preparing video…")
    setError("")
    let output: VideoOutput | undefined
    try {
      const { VideoOutput } = await import("@/shared/lib/video-output")
      controller.signal.throwIfAborted()
      output = new VideoOutput(controller.signal, setStatus)
      await renderVideo(output)
      const format = await output.save(title)
      setStatus([`${format} exported`, output.warning].filter(Boolean).join(" · "))
    } catch (e) {
      setStatus("")
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : String(e))
    } finally {
      await output?.dispose()
      job.current = null
      setBusy(false)
    }
  }

  return (
    <>
      {busy ? (
        <button type="button" className="btn btn-danger" onClick={() => job.current?.abort()}>Cancel export</button>
      ) : (
        <button type="button" className="btn" disabled={disabled} onClick={start}
          title="Render the full story from the beginning at 60 fps with the current volume">
          Export video
        </button>
      )}
      {status && <span role="status" className="text-sm tabular-nums opacity-80">{status}</span>}
      {error && <span role="alert" className="basis-full text-sm text-red-300">{error}</span>}
    </>
  )
}
