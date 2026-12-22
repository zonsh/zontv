import AppKit
import Testing
import WebKit

@testable import ZonTV

/// The app itself with a server behind it: the scheme "ZonTV with a server", told where in
/// TEST_RUNNER_ZONTV_SERVER (README.md). Without it nothing here runs. It opens windows.
private let given = ProcessInfo.processInfo.environment["ZONTV_SERVER"]

@MainActor @Suite(.serialized, .enabled(if: given != nil))
struct AppTests {
  private let model: AppModel
  private let main: MainWindowController

  init() {
    let defaults = UserDefaults(suiteName: "tests")!
    defaults.removePersistentDomain(forName: "tests")
    model = AppModel(defaults: defaults)
    main = MainWindowController(model: model)
    main.showWindow(nil)
  }

  private func open() async throws -> WKWebView {
    model.use(try await ServerCheck().find(given!))
    let web = try #require(main.page?.webView)
    try await until("the page has painted") { try await self.js("return !!document.getElementById('root')?.childElementCount") as? Bool == true }
    try await Task.sleep(for: .seconds(1))
    return web
  }

  @discardableResult
  private func js(_ body: String) async throws -> Any? {
    try await main.page?.webView.callAsyncJavaScript(body, arguments: [:], in: nil, contentWorld: .page)
  }

  private func until(_ what: String, _ seconds: Double = 15, _ met: () async throws -> Bool) async throws {
    let end = Date.now.addingTimeInterval(seconds)
    while Date.now < end {
      if (try? await met()) == true { return }
      try await Task.sleep(for: .milliseconds(100))
    }
    Issue.record("waited in vain: \(what)")
  }

  /// The window as it looks, title bar and page, into the app's temporary folder.
  private func picture(_ name: String) async throws {
    let window = try #require(main.window)
    let frame = try #require(window.contentView?.superview)
    let whole = try #require(frame.bitmapImageRepForCachingDisplay(in: frame.bounds))
    let web = try? await main.page?.webView.takeSnapshot(configuration: nil)
    frame.cacheDisplay(in: frame.bounds, to: whole)
    let image = NSImage(size: frame.bounds.size)
    image.lockFocus()
    NSColor.ground.setFill()
    frame.bounds.fill()
    // A page isn't drawn by its window: beneath it, and the title bar's buttons over it.
    if let web {
      web.draw(in: frame.bounds)
      for kind in [NSWindow.ButtonType.closeButton, .miniaturizeButton, .zoomButton] {
        guard let button = window.standardWindowButton(kind), let rep = button.bitmapImageRepForCachingDisplay(in: button.bounds) else { continue }
        button.cacheDisplay(in: button.bounds, to: rep)
        rep.draw(in: button.convert(button.bounds, to: nil), from: .zero, operation: .sourceOver, fraction: button.alphaValue, respectFlipped: false, hints: nil)
      }
    } else {
      whole.draw(in: frame.bounds)
    }
    image.unlockFocus()
    let file = FileManager.default.temporaryDirectory.appending(path: "\(name).png")
    try NSBitmapImageRep(data: image.tiffRepresentation!)!.representation(using: .png, properties: [:])!.write(to: file)
    print("PICTURE \(file.path())")
  }

  @Test func firstStart() async throws {
    #expect(main.page == nil)
    try await Task.sleep(for: .seconds(1))
    try await picture("welcome")
  }

  @Test func pageUnderTheTitleBar() async throws {
    let web = try await open()
    let window = try #require(main.window)
    #expect(web.frame.size == window.frame.size, "the page fills the window, title bar and all")
    #expect(try await js("return innerHeight") as? Double == window.frame.height)
    let room = try await js("return parseFloat(document.documentElement.style.getPropertyValue('--window-controls'))") as? Double
    #expect(room! > 60)
    // The page's own header takes the clicks there, not the title bar.
    let spot = NSPoint(x: 300, y: window.frame.height - 26)
    let hit = window.contentView?.superview?.hitTest(spot)
    #expect(hit === web || hit?.isDescendant(of: web) == true, "\(String(describing: hit))")
    try await picture("page")
  }

  @Test func deadPageComesBack() async throws {
    let web = try await open()
    try await js("window.before = true; return 1")
    // The sandbox keeps the app from ending the process itself: told that it died, it does the same.
    main.page?.webViewWebContentProcessDidTerminate(web)
    try await until("the page is back") {
      try await self.js("return window.before === undefined && !!document.getElementById('root')?.childElementCount") as? Bool == true
    }
  }

  @Test func downloadsKeepFiles() throws {
    let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    defer { try? FileManager.default.removeItem(at: folder) }
    #expect(PageViewController.freeName("film.srt", in: folder).lastPathComponent == "film.srt")
    try Data().write(to: folder.appending(path: "film.srt"))
    #expect(PageViewController.freeName("film.srt", in: folder).lastPathComponent == "film 2.srt")
    #expect(PageViewController.freeName("../../evil", in: folder).lastPathComponent == "evil")
    #expect(PageViewController.freeName(".zshrc", in: folder).lastPathComponent == "download")
  }
}
