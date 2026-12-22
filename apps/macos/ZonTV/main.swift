import AppKit

// AppKit's own start rather than SwiftUI's App: the window, its title bar and the menus are ours to
// the last detail, and the first frame on screen is the black window.
let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.run()
