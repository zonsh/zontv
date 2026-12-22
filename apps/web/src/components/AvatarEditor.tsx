import {
  Alert,
  AlertDescription,
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FileDrop,
  Slider,
  Spinner,
} from '@zonsh/ui'
import { AlertIcon } from 'licht-icons/react'
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type WheelEvent } from 'react'
import { useT } from '../i18n'
import { uploadAvatar } from '../lib/profile'

/** The circle the picture is framed in, on screen (px). */
const FRAME = 256
/** The saved picture: a square this wide (px), plenty for any avatar and small to upload. */
const OUTPUT = 512
const MAX_ZOOM = 4
/** Arrow keys move the picture this far; with Shift, four times as far. */
const STEP = 8

interface Picture {
  image: HTMLImageElement
  url: string
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** After the picture is on the server: refresh whatever shows it. */
  onSaved: () => Promise<unknown>
}

/**
 * Choose a picture, place it in the circle and zoom; what is inside the circle is saved as the
 * profile picture. Drag, the arrow keys or a two-finger scroll move and zoom it.
 */
export function AvatarEditor({ open, onOpenChange, onSaved }: Props) {
  const t = useT()
  const [picture, setPicture] = useState<Picture>()
  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()
  const drag = useRef<{ x: number; y: number; from: { x: number; y: number } } | null>(null)

  useEffect(() => () => picture && URL.revokeObjectURL(picture.url), [picture])

  const start = () => {
    setPicture(undefined)
    setZoom(1)
    setOffset({ x: 0, y: 0 })
    setError(undefined)
  }

  const choose = (file: File) => {
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      setPicture({ image, url })
      setZoom(1)
      setOffset({ x: 0, y: 0 })
      setError(undefined)
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      setError(t.avatar.unreadable)
    }
    image.src = url
  }

  // At zoom 1 the picture just covers the circle; it never shows an empty edge.
  const cover = picture ? FRAME / Math.min(picture.image.naturalWidth, picture.image.naturalHeight) : 1
  const size = (z: number) => ({
    width: (picture?.image.naturalWidth ?? FRAME) * cover * z,
    height: (picture?.image.naturalHeight ?? FRAME) * cover * z,
  })
  const shown = size(zoom)
  const keepCovered = (o: { x: number; y: number }, z: number) => {
    const { width, height } = size(z)
    const x = (width - FRAME) / 2
    const y = (height - FRAME) / 2
    return { x: Math.min(x, Math.max(-x, o.x)), y: Math.min(y, Math.max(-y, o.y)) }
  }
  const zoomTo = (z: number) => {
    const next = Math.min(MAX_ZOOM, Math.max(1, z))
    setZoom(next)
    setOffset((o) => keepCovered(o, next))
  }

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, y: e.clientY, from: offset }
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (d) setOffset(keepCovered({ x: d.from.x + e.clientX - d.x, y: d.from.y + e.clientY - d.y }, zoom))
  }
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? STEP * 4 : STEP
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
    const move = moves[e.key]
    if (move) {
      e.preventDefault()
      setOffset((o) => keepCovered({ x: o.x + move[0], y: o.y + move[1] }, zoom))
    } else if (e.key === '+' || e.key === '=') zoomTo(zoom + 0.1)
    else if (e.key === '-') zoomTo(zoom - 0.1)
  }
  const onWheel = (e: WheelEvent<HTMLDivElement>) => zoomTo(zoom * (1 - e.deltaY * 0.002))

  const save = async () => {
    // Not twice at once: two uploads would race, and the first to finish closes the dialog under
    // the other. The button stays enabled while saving (busy), so it keeps the focus.
    if (!picture || saving) return
    setSaving(true)
    setError(undefined)
    try {
      // What the circle shows, drawn into the square at the output size.
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = OUTPUT
      const scale = OUTPUT / FRAME
      const context = canvas.getContext('2d')!
      context.imageSmoothingQuality = 'high'
      context.drawImage(
        picture.image,
        (OUTPUT - shown.width * scale) / 2 + offset.x * scale,
        (OUTPUT - shown.height * scale) / 2 + offset.y * scale,
        shown.width * scale,
        shown.height * scale,
      )
      const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9))
      if (!jpeg) throw new Error('No picture')
      await uploadAvatar(jpeg)
      await onSaved()
      onOpenChange(false)
      start()
    } catch {
      setError(t.avatar.failed)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // Not closed while a picture uploads: the upload would go on unseen, and its end would
        // close the dialog again under a picture chosen since, and save the first one over it.
        if (!next && saving) return
        onOpenChange(next)
        if (!next) start()
      }}
    >
      <DialogContent size="sm" labels={{ close: t.avatar.close }}>
        <DialogHeader>
          <DialogTitle>{t.avatar.title}</DialogTitle>
          <DialogDescription>{picture ? t.avatar.description : t.settings.pictureDescription}</DialogDescription>
        </DialogHeader>

        {picture ? (
          <div className="flex flex-col items-center gap-6">
            <div
              role="group"
              aria-label={t.avatar.position}
              tabIndex={0}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={() => (drag.current = null)}
              onPointerCancel={() => (drag.current = null)}
              onKeyDown={onKeyDown}
              onWheel={onWheel}
              className="focus-ring relative size-64 shrink-0 cursor-grab touch-none overflow-hidden rounded-full border border-field-edge bg-muted select-none active:cursor-grabbing"
            >
              <img
                src={picture.url}
                alt=""
                draggable={false}
                className="pointer-events-none absolute top-1/2 left-1/2 max-w-none"
                style={{
                  width: shown.width,
                  height: shown.height,
                  transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
                }}
              />
            </div>
            <Slider
              label={t.avatar.zoom}
              min={1}
              max={MAX_ZOOM}
              step={0.01}
              value={zoom}
              onValueChange={(value) => zoomTo(value as number)}
              className="w-full"
            />
          </div>
        ) : (
          <FileDrop
            accept="image/*"
            multiple={false}
            title={t.avatar.drop}
            description={t.avatar.dropDescription}
            hint={t.avatar.dropHint}
            onFiles={([file]) => file && choose(file)}
            onReject={() => setError(t.avatar.unreadable)}
          />
        )}

        {error && (
          <Alert tone="destructive">
            <AlertIcon />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <DialogFooter>
          {picture && (
            <Button variant="ghost" onClick={start} disabled={saving} className="sm:mr-auto">
              {t.avatar.otherPicture}
            </Button>
          )}
          <DialogClose render={<Button variant="secondary" disabled={saving} />}>{t.avatar.cancel}</DialogClose>
          <Button onClick={save} disabled={!picture} aria-busy={saving} className="relative">
            <span className={saving ? 'invisible' : undefined}>{t.avatar.save}</span>
            {saving && <Spinner label={t.avatar.saving} className="absolute" />}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
