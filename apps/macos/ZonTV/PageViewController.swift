import AppKit
import SwiftUI
import WebKit

/// The server's page, and what a browser would do around it: a cover until it has painted, a notice
/// when it can't be reached (tried again by itself), links that lead elsewhere, downloads, dialogs,
/// and a page whose process has died.
@MainActor
final class PageViewController: NSViewController {
  private let server: ServerAddress
  private let model: AppModel
  private(set) var webView: WKWebView!
  /// Over the page until there is one: black with the mark, or the notice.
  private var cover: NSHostingView<CoverView>?
  private var revealing: Task<Void, Never>?
  private var retrying: Task<Void, Never>?
  /// When the page's process died, lately: one that keeps dying isn't reloaded for ever.
  private var crashes: [Date] = []
  /// The mouse button's last press, which dragging the window starts from.
  private var lastMouseDown: NSEvent?
  private var mouseMonitor: Any?

  init(server: ServerAddress, model: AppModel) {
    self.server = server
    self.model = model
    super.init(nibName: nil, bundle: nil)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError("made in code") }

  override func loadView() {
    let settings = WKWebViewConfiguration()
    // Sign-ins and settings stay on the Mac, as in a browser.
    settings.websiteDataStore = .default()
    // The trailers, the previews and the next episode start with their sound.
    settings.mediaTypesRequiringUserActionForPlayback = []
    settings.allowsAirPlayForMediaPlayback = true
    settings.preferences.isElementFullscreenEnabled = true
    // Picture in picture is off in a Mac app's web view, with no public switch for it, while the page
    // is told it's there: its button would do nothing. Asked for first, so should the switch ever go,
    // only the picture does.
    if settings.preferences.responds(to: Selector(("_setAllowsPictureInPictureMediaPlayback:"))) {
      settings.preferences.setValue(true, forKey: "allowsPictureInPictureMediaPlayback")
    }
    // Safari's name with this app's after it: what the page plays is Safari's, and so is how.
    settings.applicationNameForUserAgent = "Version/\(ProcessInfo.processInfo.operatingSystemVersion.majorVersion).0 Safari/605.1.15 ZonTVMac/\(Bundle.main.version)"
    settings.userContentController.add(MessageRelay(self), contentWorld: PageScript.world, name: PageScript.handler)

    let web = WKWebView(frame: NSRect(x: 0, y: 0, width: 1280, height: 800), configuration: settings)
    web.navigationDelegate = self
    web.uiDelegate = self
    web.allowsBackForwardNavigationGestures = true
    web.allowsMagnification = false
    web.underPageBackgroundColor = .ground
    web.pageZoom = model.zoom
    #if DEBUG
      web.isInspectable = true
    #endif
    webView = web

    view = NSView(frame: web.frame)
    view.wantsLayer = true
    view.layer?.backgroundColor = NSColor.ground.cgColor
    web.autoresizingMask = [.width, .height]
    view.addSubview(web)
    showCover(.starting)
  }

  override func viewDidLoad() {
    super.viewDidLoad()
    mouseMonitor = NSEvent.addLocalMonitorForEvents(matching: .leftMouseDown) { [weak self] event in
      self?.lastMouseDown = event
      return event
    }
  }

  /// The page starts once it is in its window, whose buttons' width it is told from the start.
  override func viewDidAppear() {
    super.viewDidAppear()
    if webView.url == nil { load() }
  }

  override func viewWillDisappear() {
    super.viewWillDisappear()
    guard view.window?.contentViewController !== self else { return }
    // Another server's page took this one's place.
    retrying?.cancel()
    webView.stopLoading()
    if let mouseMonitor { NSEvent.removeMonitor(mouseMonitor) }
  }

  private var window: MainWindowController? { view.window?.windowController as? MainWindowController }

  // MARK: Loading

  private func load(_ url: URL? = nil) {
    retrying?.cancel()
    installScript()
    webView.load(URLRequest(url: url ?? server.url))
  }

  private func installScript() {
    let scripts = webView.configuration.userContentController
    scripts.removeAllUserScripts()
    scripts.addUserScript(PageScript.userScript(windowControls: (window?.windowButtonsWidth ?? 0) / webView.pageZoom))
  }

  func windowButtonsChanged(to width: CGFloat) {
    installScript()
    webView.evaluateJavaScript(PageScript.setWindowControls(width / webView.pageZoom), in: nil, in: PageScript.world)
  }

  private func showCover(_ state: CoverView.State) {
    revealing?.cancel()
    revealing = nil
    let content = CoverView(state: state, server: server.display) { [weak self] in
      self?.showCover(.starting)
      self?.load()
    }
    if let cover {
      cover.rootView = content
      return
    }
    let cover = NSHostingView(rootView: content)
    cover.sizingOptions = []
    cover.frame = view.bounds
    cover.autoresizingMask = [.width, .height]
    view.addSubview(cover)
    self.cover = cover
  }

  private func reveal() {
    revealing?.cancel()
    revealing = nil
    guard let cover else { return }
    self.cover = nil
    if NSWorkspace.shared.accessibilityDisplayShouldReduceMotion { return cover.removeFromSuperview() }
    NSAnimationContext.runAnimationGroup {
      $0.duration = 0.25
      cover.animator().alphaValue = 0
    } completionHandler: {
      MainActor.assumeIsolated { cover.removeFromSuperview() }
    }
    view.window?.makeFirstResponder(webView)
  }

  /// The page can't be had: said, and tried again every few seconds, or at once by the button.
  private func failed(_ problem: ServerProblem) {
    window?.showWindowButtons(true)
    showCover(.failed(problem))
    retrying?.cancel()
    retrying = Task { [weak self, server] in
      while !Task.isCancelled {
        try? await Task.sleep(for: .seconds(8))
        guard !Task.isCancelled else { return }
        // Asked beside the page, so the notice stays still until there is something to show.
        guard (try? await ServerCheck().find(server.url.absoluteString)) != nil, !Task.isCancelled else { continue }
        guard let self else { return }
        self.showCover(.starting)
        self.load(self.webView.url.flatMap { self.server.owns($0) ? $0 : nil })
        return
      }
    }
  }

  // MARK: Menus

  @objc func reloadPage(_ sender: Any?) {
    guard cover == nil, webView.url != nil else { return load() }
    installScript()
    webView.reload()
  }

  @objc func reloadPageFromOrigin(_ sender: Any?) {
    guard cover == nil, webView.url != nil else { return load() }
    installScript()
    webView.reloadFromOrigin()
  }

  @objc func pageBack(_ sender: Any?) { webView.goBack() }
  @objc func pageForward(_ sender: Any?) { webView.goForward() }
  @objc func pageHome(_ sender: Any?) { load() }

  @objc func actualSize(_ sender: Any?) { zoom(to: 1) }
  @objc func zoomPageIn(_ sender: Any?) { AppModel.zoomSteps.first { $0 > model.zoom }.map(zoom) }
  @objc func zoomPageOut(_ sender: Any?) { AppModel.zoomSteps.last { $0 < model.zoom }.map(zoom) }

  private func zoom(to factor: Double) {
    model.zoom = factor
    webView.pageZoom = factor
    windowButtonsChanged(to: window?.windowButtonsWidth ?? 0)
  }

  // MARK: The page's words to the window

  fileprivate func received(_ message: PageScript.Message) {
    switch message {
    case .painted: reveal()
    case .drag:
      if let press = lastMouseDown, press.window === view.window { view.window?.performDrag(with: press) }
    case .titleDoubleClick:
      // As the Desktop & Dock settings say a title bar's double click goes.
      switch UserDefaults.standard.string(forKey: "AppleActionOnDoubleClick") {
      case "Minimize": view.window?.performMiniaturize(nil)
      case "None": break
      default: view.window?.performZoom(nil)
      }
    case .controlsHidden: window?.showWindowButtons(false)
    case .controlsShown: window?.showWindowButtons(true)
    }
  }
}

extension PageViewController: NSMenuItemValidation {
  func validateMenuItem(_ item: NSMenuItem) -> Bool {
    switch item.action {
    case #selector(pageBack): webView.canGoBack
    case #selector(pageForward): webView.canGoForward
    case #selector(actualSize): model.zoom != 1
    case #selector(zoomPageIn): model.zoom < AppModel.zoomSteps.last!
    case #selector(zoomPageOut): model.zoom > AppModel.zoomSteps.first!
    default: true
    }
  }
}

/// WebKit keeps its message handlers for good: this one lets the page's controller go.
private final class MessageRelay: NSObject, WKScriptMessageHandler {
  private weak var page: PageViewController?
  init(_ page: PageViewController) { self.page = page }

  func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
    guard let said = (message.body as? String).flatMap(PageScript.Message.init) else { return }
    page?.received(said)
  }
}

// MARK: - Where the page may go

extension PageViewController: WKNavigationDelegate {
  func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
    guard let url = action.request.url else { return .cancel }
    if action.shouldPerformDownload { return .download }
    // A frame in the page (a trailer) goes where it likes; the window itself stays on the server.
    guard action.targetFrame?.isMainFrame ?? true else { return .allow }
    if server.owns(url) || url.absoluteString == "about:blank" { return .allow }
    Self.openOutside(url)
    return .cancel
  }

  func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse) async -> WKNavigationResponsePolicy {
    if response.isForMainFrame, let status = (response.response as? HTTPURLResponse)?.statusCode, status >= 500 {
      // The server, or a proxy before it, is there without ZonTV behind it.
      failed(.status(status))
      return .cancel
    }
    return response.canShowMIMEType ? .allow : .download
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    // The page says when it has painted; should it never, it is shown as it is.
    guard cover != nil else { return }
    revealing = Task { [weak self] in
      try? await Task.sleep(for: .seconds(4))
      if !Task.isCancelled { self?.reveal() }
    }
  }

  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
    let error = error as NSError
    // Given up for another page, or turned into a download: no failure.
    if error.code == NSURLErrorCancelled || (error.domain == "WebKitErrorDomain" && error.code == 102) { return }
    failed(ServerCheck.problem(error, host: server.url.host(percentEncoded: false) ?? ""))
  }

  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    crashes = crashes.filter { $0.timeIntervalSinceNow > -60 } + [.now]
    window?.showWindowButtons(true)
    showCover(.starting)
    if crashes.count <= 3 { load(webView.url.flatMap { server.owns($0) ? $0 : nil }) } else { failedForGood() }
  }

  private func failedForGood() {
    crashes = []
    showCover(.crashed)
  }

  func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
  func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }

  /// Another site, or mail: the browser's and the mail app's. No other kind of link opens anything,
  /// whatever the page says.
  static func openOutside(_ url: URL) {
    guard ["http", "https", "mailto"].contains(url.scheme?.lowercased()) else { return }
    NSWorkspace.shared.open(url)
  }
}

extension PageViewController: WKUIDelegate {
  /// A link that asks for a window of its own (Jellyfin's pages, a film's page elsewhere).
  func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
    if let url = action.request.url { Self.openOutside(url) }
    return nil
  }

  func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo) async {
    _ = await ask(message, buttons: [String(localized: "OK")])
  }

  func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo) async -> Bool {
    await ask(message, buttons: [String(localized: "OK"), String(localized: "Cancel")])
  }

  private func ask(_ message: String, buttons: [String]) async -> Bool {
    guard let window = view.window else { return false }
    let alert = NSAlert()
    alert.messageText = message
    for button in buttons { alert.addButton(withTitle: button) }
    return await alert.beginSheetModal(for: window) == .alertFirstButtonReturn
  }

  /// A profile's picture.
  func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo) async -> [URL]? {
    guard let window = view.window else { return nil }
    let panel = NSOpenPanel()
    panel.allowsMultipleSelection = parameters.allowsMultipleSelection
    panel.canChooseDirectories = parameters.allowsDirectories
    return await panel.beginSheetModal(for: window) == .OK ? panel.urls : nil
  }
}

extension PageViewController: WKDownloadDelegate {
  func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String) async -> URL? {
    guard let folder = try? FileManager.default.url(for: .downloadsDirectory, in: .userDomainMask, appropriateFor: nil, create: true) else { return nil }
    return Self.freeName(suggestedFilename, in: folder)
  }

  func downloadDidFinish(_ download: WKDownload) {
    guard let file = download.progress.fileURL else { return }
    // The Dock's Downloads folder hops, as for any browser.
    DistributedNotificationCenter.default().post(name: .init("com.apple.DownloadFileFinished"), object: file.path(percentEncoded: false))
  }

  func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
    guard let window = view.window, (error as NSError).code != NSURLErrorCancelled else { return }
    let alert = NSAlert(error: error)
    alert.beginSheetModal(for: window)
  }

  /// "film.srt", then "film 2.srt": a download never replaces a file.
  static func freeName(_ name: String, in folder: URL) -> URL {
    // The page chooses the name, so only its last part counts.
    let last = (name as NSString).lastPathComponent
    let safe = last.isEmpty || last == "/" || last.hasPrefix(".") ? "download" : last
    let stem = (safe as NSString).deletingPathExtension
    let ending = (safe as NSString).pathExtension
    var file = folder.appending(path: safe)
    var n = 2
    while FileManager.default.fileExists(atPath: file.path(percentEncoded: false)) {
      file = folder.appending(path: ending.isEmpty ? "\(stem) \(n)" : "\(stem) \(n).\(ending)")
      n += 1
    }
    return file
  }
}

extension Bundle {
  var version: String { infoDictionary?["CFBundleShortVersionString"] as? String ?? "0" }
}
