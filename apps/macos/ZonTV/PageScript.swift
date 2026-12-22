import WebKit

/// What the window needs from the page and the page from the window. It runs beside the page's own
/// scripts, in a world of its own, so nothing of it is there for the page to use.
///
/// The page's side of it is small: `--window-controls` on <html> is the room to leave at the top
/// left (apps/web/src/index.css), and the player's `data-idle` says its controls are gone.
@MainActor
enum PageScript {
  static let handler = "window"
  static let world = WKContentWorld.world(name: "app")

  nonisolated enum Message: String {
    /// The page has something to show.
    case painted
    /// The pointer is dragged from an empty spot along the top: the window goes with it.
    case drag
    /// A double click there, which on a Mac zooms or minimises the window.
    case titleDoubleClick
    case controlsHidden, controlsShown
  }

  static func userScript(windowControls: CGFloat) -> WKUserScript {
    WKUserScript(source: setWindowControls(windowControls) + source, injectionTime: .atDocumentStart, forMainFrameOnly: true, in: world)
  }

  static func setWindowControls(_ width: CGFloat) -> String {
    "document.documentElement.style.setProperty('--window-controls', '\(Int(width.rounded()))px');\n"
  }

  private static let source = """
    (() => {
      const send = (what) => webkit.messageHandlers.window.postMessage(what)

      // Looked for on a timer: a covered window gets no animation frames.
      const look = setInterval(() => {
        if (!document.getElementById('root')?.childElementCount) return
        clearInterval(look)
        setTimeout(() => send('painted'), 60)
      }, 30)

      // The top of the page stands in for the title bar it covers.
      const TITLE_BAR = 52
      const CONTROL = 'a, button, input, textarea, select, label, summary, [contenteditable], [role=button], [role=link], [role=menuitem], [role=slider], [role=dialog], [role=menu], [role=listbox]'
      const onTitleBar = (e) => e.button === 0 && e.clientY < TITLE_BAR && !document.fullscreenElement && e.target instanceof Element && !e.target.closest(CONTROL)
      let from
      addEventListener('mousedown', (e) => { from = onTitleBar(e) ? { x: e.screenX, y: e.screenY } : undefined }, true)
      addEventListener('mousemove', (e) => {
        if (!from || !(e.buttons & 1)) return void (from = undefined)
        if (Math.hypot(e.screenX - from.x, e.screenY - from.y) < 3) return
        from = undefined
        send('drag')
      }, true)
      addEventListener('mouseup', () => { from = undefined }, true)
      // On the player a double click is its full screen.
      addEventListener('dblclick', (e) => {
        if (onTitleBar(e) && !e.target.closest('[data-slot=video-player]')) send('titleDoubleClick')
      }, true)

      // The player hides its controls while it plays: the window's buttons go with them. An idle
      // player that is left goes without saying so, hence the look now and then while it is idle.
      const idle = () => !!document.querySelector('[data-slot=video-player][data-idle]')
      let hidden = false
      let watch
      const update = () => {
        if (idle() === hidden) return
        hidden = !hidden
        clearInterval(watch)
        if (hidden) watch = setInterval(update, 500)
        send(hidden ? 'controlsHidden' : 'controlsShown')
      }
      new MutationObserver(update).observe(document, { attributes: true, attributeFilter: ['data-idle'], subtree: true })
    })()
    """
}
