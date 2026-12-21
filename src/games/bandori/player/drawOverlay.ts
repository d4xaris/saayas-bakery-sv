import type { CSSProperties } from "react"
import { TEXT_CHARS_PER_SECOND, talkStyles, telopStyles } from "@/games/bandori/bestdori/viewerSpec"
import { H, W, type Dialog, type Telop } from "./types"

// The preview draws these panels in HTML above Pixi. Use the same styles in native pixels here.
function panel(ctx: CanvasRenderingContext2D, style: CSSProperties) {
  const w = Number(style.width)
  const h = Number(style.height)
  const border = Number(style.borderWidth ?? 0)
  ctx.save()
  ctx.translate(Number(style.left) + w / 2, Number(style.top) + h / 2)
  if (style.transform) {
    const { a, b, c, d, e, f } = new DOMMatrix(style.transform)
    ctx.transform(a, b, c, d, e, f)
  }
  const shadow = style.boxShadow?.match(/^0 ([\d.]+)px(?: ([\d.]+)px)? (.+)$/)
  if (shadow) {
    ctx.shadowOffsetY = Number(shadow[1])
    ctx.shadowBlur = Number(shadow[2] ?? 0)
    ctx.shadowColor = shadow[3]
  }
  ctx.fillStyle = String(style.backgroundColor)
  ctx.beginPath()
  ctx.roundRect(-w / 2, -h / 2, w, h, border ? [h / 2, 0, 0, h / 2] : Number(style.borderRadius))
  ctx.fill()
  if (border) {
    ctx.clip()
    ctx.lineWidth = 2 * border
    ctx.strokeStyle = String(style.borderColor)
    ctx.stroke()
  }
  ctx.restore()
  ctx.font = `${style.fontWeight} ${style.fontSize}px ui-sans-serif, system-ui, sans-serif`
  ctx.fillStyle = String(style.color)
}

function drawText(ctx: CanvasRenderingContext2D, text: string, box: CSSProperties) {
  const pad = Number(box.padding)
  const width = Number(box.width) - 2 * pad
  const lineHeight = 1.5 * Number(box.fontSize)
  let y = Number(box.top) + pad + lineHeight / 2
  const print = (line: string) => {
    ctx.fillText(line, Number(box.left) + pad, y)
    y += lineHeight
  }
  ctx.textAlign = "left"
  for (const paragraph of text.split(/\r\n?|\n/)) {
    let line = ""
    for (const word of paragraph.split(/(?<=\s)(?=\S)/)) {
      if (line && ctx.measureText((line + word).trimEnd()).width > width) {
        print(line)
        line = ""
      }
      if (ctx.measureText(word).width <= width) line += word
      else for (const char of word) {
        if (ctx.measureText(line + char).width > width) {
          print(line)
          line = ""
        }
        line += char
      }
    }
    print(line)
  }
}

export function drawOverlay(ctx: CanvasRenderingContext2D, dialog: Dialog | null, dialogAgeMs: number, telop: Telop | null): void {
  ctx.save()
  ctx.textBaseline = "middle"
  if (telop) {
    const { outer, inner } = telopStyles(W, H, telop.state, telop.progress)
    panel(ctx, outer)
    panel(ctx, inner)
    ctx.textAlign = "center"
    const w = Number(inner.width)
    ctx.fillText(telop.text, Number(inner.left) + w / 2, Number(inner.top) + Number(inner.height) / 2, w)
  }
  if (dialog) {
    const { box, name } = talkStyles(W, H)
    const shown = Math.max(0, Math.floor(dialogAgeMs * TEXT_CHARS_PER_SECOND / 1000))
    panel(ctx, box)
    drawText(ctx, Array.from(dialog.text).slice(0, shown).join(""), box)
    panel(ctx, name)
    const inset = Number(name.borderWidth) + parseFloat(String(name.padding).split(" ")[1])
    ctx.fillText(dialog.name, Number(name.left) + inset, Number(name.top) + Number(name.height) / 2, Number(name.width) - 2 * inset)
  }
  ctx.restore()
}
