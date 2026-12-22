import AppKit
import SwiftUI

/// Cmd+,: the server. Everything else is in ZonTV's own settings, which every device shares.
@MainActor
final class SettingsWindowController: NSWindowController {
  private let model: AppModel

  init(model: AppModel) {
    self.model = model
    let window = NSWindow(contentRect: .zero, styleMask: [.titled, .closable, .fullSizeContentView], backing: .buffered, defer: true)
    super.init(window: window)
    window.title = String(localized: "Settings")
    window.titlebarAppearsTransparent = true
    window.backgroundColor = .ground
    window.isReleasedWhenClosed = false
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError("made in code") }

  override func showWindow(_ sender: Any?) {
    guard let window else { return }
    if !window.isVisible {
      // Afresh each time: the address in use, not what was typed and left last time.
      window.contentViewController = NSHostingController(rootView: SettingsView(model: model) { [weak window] in window?.close() })
      window.center()
    }
    super.showWindow(sender)
  }
}

struct SettingsView: View {
  let model: AppModel
  var onDone: () -> Void

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      Text("Server").font(.serif(26)).foregroundStyle(Color.ink).padding(.bottom, 18).accessibilityAddTraits(.isHeader)
      ServerForm(model: model, action: "Connect", onDone: onDone)
      Divider().overlay(Color.ink.opacity(0.12)).padding(.vertical, 14)
      Text("Language, playback and profiles are in ZonTV's own settings, under your picture at the top right.")
        .font(.sans(13)).foregroundStyle(Color.quiet)
        .fixedSize(horizontal: false, vertical: true)
    }
    .padding(EdgeInsets(top: 52, leading: 32, bottom: 28, trailing: 32))
    .frame(width: 520)
    .background(Color.ground)
    .ignoresSafeArea()
  }
}
