import { useMemo } from 'react'
import { encode } from 'uqr'

/**
 * A QR code for `value`, dark on a white tile with its quiet zone: phones read it at a glance
 * from the sofa. One path, so a 1920 screen draws it crisp at any size.
 */
export function QrCode({ value, size, className }: { value: string; size: number; className?: string }) {
  const { path, modules } = useMemo(() => {
    const { data, size: modules } = encode(value, { ecc: 'M', border: 2 })
    let path = ''
    data.forEach((row, y) => row.forEach((dark, x) => dark && (path += `M${x} ${y}h1v1h-1z`)))
    return { path, modules }
  }, [value])
  return (
    <svg
      role="img"
      viewBox={`0 0 ${modules} ${modules}`}
      width={size}
      height={size}
      shapeRendering="crispEdges"
      className={`rounded-[20px] bg-white ${className ?? ''}`}
    >
      <path d={path} fill="#000" />
    </svg>
  )
}
