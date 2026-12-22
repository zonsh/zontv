// Draws the app icon from ZonTV's mark, in every size a Mac asks for:
//   swift scripts/icon.swift        (from apps/macos)
// The plate is the shape macOS gives its icons: 824 of 1024 points, corners of 185, a soft shadow.
import AppKit

let set = URL(filePath: "ZonTV/Assets.xcassets/AppIcon.appiconset")
let mark = NSImage(contentsOf: URL(filePath: "ZonTV/Assets.xcassets/Mark.imageset/mark.svg"))!
let space = CGColorSpace(name: CGColorSpace.sRGB)!

func gray(_ white: CGFloat, _ alpha: CGFloat = 1) -> CGColor { CGColor(colorSpace: space, components: [white, white, white * 0.992, alpha])! }

for size in [16, 32, 64, 128, 256, 512, 1024] {
  let context = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: 0, space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  let unit = CGFloat(size) / 1024
  context.scaleBy(x: unit, y: unit)
  let plate = CGRect(x: 100, y: 100, width: 824, height: 824)
  let shape = CGPath(roundedRect: plate, cornerWidth: 185, cornerHeight: 185, transform: nil)
  context.saveGState()
  // Shadows are in pixels, whatever the scale.
  context.setShadow(offset: CGSize(width: 0, height: -10 * unit), blur: 20 * unit, color: gray(0, 0.35))
  context.addPath(shape)
  context.setFillColor(gray(0.02))
  context.fillPath()
  context.restoreGState()

  context.saveGState()
  context.addPath(shape)
  context.clip()
  let ground = CGGradient(colorsSpace: space, colors: [gray(0.15), gray(0.015)] as CFArray, locations: [0, 0.85])!
  context.drawLinearGradient(ground, start: CGPoint(x: 512, y: 924), end: CGPoint(x: 512, y: 100), options: [])
  // An edge of light, or the plate is lost on a dark desktop.
  context.addPath(CGPath(roundedRect: plate.insetBy(dx: 2, dy: 2), cornerWidth: 183, cornerHeight: 183, transform: nil))
  context.setStrokeColor(gray(1, 0.14))
  context.setLineWidth(4)
  context.strokePath()
  context.restoreGState()

  // Small, the mark takes more of the plate, or its bands run together.
  let width: CGFloat = size <= 32 ? 600 : 500
  NSGraphicsContext.current = NSGraphicsContext(cgContext: context, flipped: false)
  mark.draw(in: CGRect(x: 512 - width / 2, y: 512 - width / 2, width: width, height: width))
  NSGraphicsContext.current = nil

  let png = NSBitmapImageRep(cgImage: context.makeImage()!).representation(using: .png, properties: [:])!
  try png.write(to: set.appending(path: "icon-\(size).png"))
}
