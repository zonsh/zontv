import AppKit

/// The menus, by hand: the usual ones and no others. What an item does is answered by whoever is in
/// front (the page, a text field, the window), and an item nobody answers is grey by itself.
@MainActor
enum MainMenu {
  static func make() -> NSMenu {
    let bar = NSMenu()
    let name = "ZonTV"

    let app = submenu(name, in: bar)
    app.add(String(localized: "About ZonTV"), #selector(NSApplication.orderFrontStandardAboutPanel(_:)))
    app.addItem(.separator())
    app.add(String(localized: "Settings…"), #selector(AppDelegate.showSettings(_:)), ",")
    app.addItem(.separator())
    let services = NSMenu(title: String(localized: "Services"))
    app.addItem(withTitle: services.title, action: nil, keyEquivalent: "").submenu = services
    NSApp.servicesMenu = services
    app.addItem(.separator())
    app.add(String(localized: "Hide ZonTV"), #selector(NSApplication.hide(_:)), "h")
    app.add(String(localized: "Hide Others"), #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option])
    app.add(String(localized: "Show All"), #selector(NSApplication.unhideAllApplications(_:)))
    app.addItem(.separator())
    app.add(String(localized: "Quit ZonTV"), #selector(NSApplication.terminate(_:)), "q")

    let file = submenu(String(localized: "File"), in: bar)
    file.add(String(localized: "Close Window"), #selector(NSWindow.performClose(_:)), "w")

    let edit = submenu(String(localized: "Edit"), in: bar)
    edit.add(String(localized: "Undo"), Selector(("undo:")), "z")
    edit.add(String(localized: "Redo"), Selector(("redo:")), "z", [.command, .shift])
    edit.addItem(.separator())
    edit.add(String(localized: "Cut"), #selector(NSText.cut(_:)), "x")
    edit.add(String(localized: "Copy"), #selector(NSText.copy(_:)), "c")
    edit.add(String(localized: "Paste"), #selector(NSText.paste(_:)), "v")
    edit.add(String(localized: "Select All"), #selector(NSText.selectAll(_:)), "a")

    let view = submenu(String(localized: "View"), in: bar)
    view.add(String(localized: "Reload"), #selector(PageViewController.reloadPage(_:)), "r")
    view.add(String(localized: "Reload from Server"), #selector(PageViewController.reloadPageFromOrigin(_:)), "r", [.command, .option])
    view.addItem(.separator())
    view.add(String(localized: "Actual Size"), #selector(PageViewController.actualSize(_:)), "0")
    view.add(String(localized: "Zoom In"), #selector(PageViewController.zoomPageIn(_:)), "+")
    view.add(String(localized: "Zoom Out"), #selector(PageViewController.zoomPageOut(_:)), "-")
    view.addItem(.separator())
    view.add(String(localized: "Enter Full Screen"), #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control])

    let go = submenu(String(localized: "Go"), in: bar)
    go.add(String(localized: "Back"), #selector(PageViewController.pageBack(_:)), "[")
    go.add(String(localized: "Forward"), #selector(PageViewController.pageForward(_:)), "]")
    go.addItem(.separator())
    go.add(String(localized: "Home"), #selector(PageViewController.pageHome(_:)), "h", [.command, .shift])

    let window = submenu(String(localized: "Window"), in: bar)
    window.add(String(localized: "Minimize"), #selector(NSWindow.performMiniaturize(_:)), "m")
    window.add(String(localized: "Zoom Window"), #selector(NSWindow.performZoom(_:)))
    window.addItem(.separator())
    window.add(String(localized: "Bring All to Front"), #selector(NSApplication.arrangeInFront(_:)))
    NSApp.windowsMenu = window

    return bar
  }

  private static func submenu(_ title: String, in bar: NSMenu) -> NSMenu {
    let menu = NSMenu(title: title)
    bar.addItem(withTitle: title, action: nil, keyEquivalent: "").submenu = menu
    return menu
  }
}

extension NSMenu {
  fileprivate func add(_ title: String, _ action: Selector, _ key: String = "", _ modifiers: NSEvent.ModifierFlags = .command) {
    addItem(withTitle: title, action: action, keyEquivalent: key).keyEquivalentModifierMask = modifiers
  }
}
