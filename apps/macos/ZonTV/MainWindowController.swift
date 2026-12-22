import AppKit
import SwiftUI

/// The app's one window: black from its first frame, the page reaching up under the title bar, and
/// in it either the server's page or, with no server yet, the question for one.
@MainActor
final class MainWindowController: NSWindowController, NSWindowDelegate {
  /// Wide enough for the web app's desktop layout at every size the window can have.
  private static let smallest = NSSize(width: 900, height: 580)

  private let model: AppModel
  private(set) var page: PageViewController?

  init(model: AppModel) {
    self.model = model
    let window = NSWindow(
      contentRect: NSRect(x: 0, y: 0, width: 1280, height: 800),
      styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
      backing: .buffered, defer: false)
    super.init(window: window)
    window.title = "ZonTV"
    window.titleVisibility = .hidden
    window.titlebarAppearsTransparent = true
    window.titlebarSeparatorStyle = .none
    // An empty toolbar makes the title bar as tall as the page's header, its buttons in line with it.
    let toolbar = NSToolbar(identifier: "main")
    toolbar.showsBaselineSeparator = false
    toolbar.allowsUserCustomization = false
    window.toolbar = toolbar
    window.toolbarStyle = .unified
    window.backgroundColor = .ground
    window.collectionBehavior.insert(.fullScreenPrimary)
    window.contentMinSize = Self.smallest
    window.isReleasedWhenClosed = false
    window.delegate = self
    show()
    window.center()
    window.setFrameAutosaveName("main")
    model.onServerChange = { [weak self] in self?.show() }
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError("made in code") }

  private func show() {
    guard let window else { return }
    // A new content controller would size the window to itself: it keeps the size it has.
    let frame = window.frame
    if let server = model.server {
      let page = PageViewController(server: server, model: model)
      self.page = page
      window.contentViewController = page
    } else {
      window.contentViewController = NSHostingController(rootView: WelcomeView(model: model))
    }
    window.setFrame(frame, display: true)
    showWindowButtons(true)
  }

  /// The close, minimise and full-screen buttons fade with the player's controls, so nothing is left
  /// over the film.
  func showWindowButtons(_ shown: Bool) {
    guard let window else { return }
    let buttons = [NSWindow.ButtonType.closeButton, .miniaturizeButton, .zoomButton].compactMap(window.standardWindowButton)
    NSAnimationContext.runAnimationGroup { context in
      context.duration = 0.3
      for button in buttons { button.animator().alphaValue = shown ? 1 : 0 }
    }
  }

  /// How far the window's buttons reach into the page from its left edge, with air after them.
  var windowButtonsWidth: CGFloat {
    guard let window, !window.styleMask.contains(.fullScreen), let last = window.standardWindowButton(.zoomButton) else { return 0 }
    return last.convert(last.bounds, to: nil).maxX + 24
  }

  // In full screen the system shows its title bar only when the pointer goes to the top: without the
  // toolbar, which would come down as an empty strip over the page.
  func windowWillEnterFullScreen(_ notification: Notification) {
    window?.toolbar?.isVisible = false
    page?.windowButtonsChanged(to: 0)
  }

  func windowDidExitFullScreen(_ notification: Notification) {
    window?.toolbar?.isVisible = true
    page?.windowButtonsChanged(to: windowButtonsWidth)
  }

  func windowDidFailToEnterFullScreen(_ window: NSWindow) {
    window.toolbar?.isVisible = true
    page?.windowButtonsChanged(to: windowButtonsWidth)
  }
}

extension NSColor {
  /// The page's own ground (its theme-color).
  static let ground = NSColor(srgbRed: 1 / 255, green: 1 / 255, blue: 1 / 255, alpha: 1)
}
