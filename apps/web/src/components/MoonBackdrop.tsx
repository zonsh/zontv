import { TvMark } from './TvLogo'

/** The zon moon behind a sign-in card, larger than the window and faint. Needs an `isolate` parent. */
export function MoonBackdrop() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 flex items-center justify-center overflow-hidden">
      <TvMark size={1200} className="size-[max(95vmin,66vh)] opacity-[0.12]" />
    </div>
  )
}
