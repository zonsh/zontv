/**
 * requestVideoFrameCallback for browsers without it (Firefox before 132): asked on every screen
 * refresh whether the video has moved on. Coarser than the real one, near enough for subtitles.
 * It stands in for the package jassub imports for this (vite.config.ts).
 */
type OnFrame = (now: number, data: VideoFrameCallbackMetadata) => void

if (typeof HTMLVideoElement !== 'undefined' && !('requestVideoFrameCallback' in HTMLVideoElement.prototype)) {
  const waiting = new Map<number, number>()
  const seen = new WeakMap<HTMLVideoElement, { time: number; frames: number }>()
  let last = 0
  Object.assign(HTMLVideoElement.prototype, {
    requestVideoFrameCallback(this: HTMLVideoElement, onFrame: OnFrame) {
      const id = ++last
      const look = (now: number) => {
        const { currentTime: time, videoWidth: width, videoHeight: height } = this
        const before = seen.get(this)
        if (this.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || before?.time === time) return void waiting.set(id, requestAnimationFrame(look))
        const frames = (before?.frames ?? 0) + 1
        seen.set(this, { time, frames })
        waiting.delete(id)
        onFrame(now, { mediaTime: time, width, height, presentedFrames: frames, presentationTime: now, expectedDisplayTime: now })
      }
      waiting.set(id, requestAnimationFrame(look))
      return id
    },
    cancelVideoFrameCallback(id: number) {
      cancelAnimationFrame(waiting.get(id) ?? 0)
      waiting.delete(id)
    },
  })
}

export {}
