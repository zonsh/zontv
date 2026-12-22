import type { MediaStream } from '@jellyfin/sdk/lib/generated-client/models'
import { useState } from 'react'
import { PixelRatio, Platform, type LayoutChangeEvent } from 'react-native'

interface Size {
  width: number
  height: number
}
const known = (size: Partial<Record<keyof Size, number | null>> | undefined): Size | undefined => (size?.width && size.height ? { width: size.width, height: size.height } : undefined)

/**
 * How much larger than its own pixels the picture is drawn, so it fills the player with its shape
 * kept. Android only: expo-libvlc-player (58.0.16) hands libVLC a scale of 0 for "fit", which
 * libVLC 4 takes there as a scale of the app's own and draws a film pixel for pixel, a small one
 * small and a 4K one cropped. iOS fits by itself. To go once the library sets
 * SURFACE_BEST_FIT for 0.
 */
export function usePictureScale(file: MediaStream | undefined) {
  const [view, setView] = useState<Size>()
  const [playing, setPlaying] = useState<Size>()
  // What the engine reads from the stream, once it says; until then what the server knows of the file.
  const video = playing ?? known({ width: file?.Width, height: file?.Height })
  return {
    scale: Platform.OS === 'android' && view && video ? Math.min(view.width / video.width, view.height / video.height) : undefined,
    onLayout: ({ nativeEvent: { layout } }: LayoutChangeEvent) => setView(known({ width: layout.width * PixelRatio.get(), height: layout.height * PixelRatio.get() })),
    onVideo: (size: Partial<Size>) => setPlaying((now) => known(size) ?? now),
  }
}
