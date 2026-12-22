import AppKit

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate {
  let model = AppModel()
  private(set) lazy var main = MainWindowController(model: model)
  private lazy var settings = SettingsWindowController(model: model)

  func applicationWillFinishLaunching(_ notification: Notification) {
    NSApp.appearance = NSAppearance(named: .darkAqua)
    NSWindow.allowsAutomaticWindowTabbing = false
    // The View menu has its full screen; AppKit would add another.
    UserDefaults.standard.register(defaults: ["NSFullScreenMenuItemEverywhere": false])
    NSApp.mainMenu = MainMenu.make()
  }

  func applicationDidFinishLaunching(_ notification: Notification) {
    main.showWindow(nil)
  }

  func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows: Bool) -> Bool {
    if !hasVisibleWindows { main.showWindow(nil) }
    return true
  }

  /// One window, and what plays in it: closed, the app is done.
  func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

  func applicationSupportsSecureRestorableState(_ app: NSApplication) -> Bool { true }

  @objc func showSettings(_ sender: Any?) {
    settings.showWindow(sender)
  }
}
