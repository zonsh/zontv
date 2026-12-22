import AppKit
import SwiftUI

/// The web app's look for the few native screens: its ground, its ink and its typefaces.
extension Color {
  static let ground = Color(nsColor: .ground)
  static let ink = Color(red: 246 / 255, green: 246 / 255, blue: 244 / 255)
  static let quiet = ink.opacity(0.62)
  static let trouble = Color(red: 1, green: 0.55, blue: 0.5)
}

extension Font {
  /// Licht comes with the app (Fonts/, named in Info.plist).
  static func serif(_ size: CGFloat) -> Font { .custom("LichtSerif-Light", size: size) }
  static func sans(_ size: CGFloat, medium: Bool = false) -> Font { .custom(medium ? "LichtSans-Medium" : "LichtSans-Regular", size: size) }
}

/// ZonTV's mark: the crescent cut into bands.
struct Mark: View {
  var size: CGFloat
  var body: some View {
    Image(.mark).resizable().renderingMode(.template).frame(width: size, height: size).foregroundStyle(Color.ink)
  }
}

/// The one button that counts: light on the dark ground, as the web app's.
struct PrimaryButton: ButtonStyle {
  @Environment(\.isEnabled) private var enabled
  @Environment(\.isFocused) private var focused
  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .font(.sans(15, medium: true))
      .foregroundStyle(Color.ground)
      .padding(.horizontal, 20)
      .frame(minWidth: 116, minHeight: 40)
      .background(Color.ink.opacity(configuration.isPressed ? 0.8 : 1), in: .capsule)
      .overlay { if focused { Capsule().inset(by: -4).stroke(Color.ink.opacity(0.7), lineWidth: 2) } }
      .opacity(enabled ? 1 : 0.4)
      .contentShape(.capsule)
  }
}

struct QuietButton: ButtonStyle {
  @Environment(\.isFocused) private var focused
  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .font(.sans(15))
      .foregroundStyle(configuration.isPressed ? Color.quiet : Color.ink)
      .padding(.horizontal, 20)
      .frame(minHeight: 40)
      .background(Color.ink.opacity(configuration.isPressed ? 0.16 : 0.1), in: .capsule)
      .overlay { if focused { Capsule().inset(by: -4).stroke(Color.ink.opacity(0.7), lineWidth: 2) } }
      .contentShape(.capsule)
  }
}
