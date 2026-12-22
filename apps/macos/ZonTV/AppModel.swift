import Foundation
import Observation

/// What the app remembers: whose server it opens, and how large its pages are.
@MainActor @Observable
final class AppModel {
  private static let serverKey = "server"
  private static let zoomKey = "zoom"
  @ObservationIgnored private let defaults: UserDefaults

  private(set) var server: ServerAddress?
  /// Called with every new server, for the window to open it.
  @ObservationIgnored var onServerChange: (() -> Void)?

  init(defaults: UserDefaults = .standard) {
    self.defaults = defaults
    server = defaults.string(forKey: Self.serverKey).flatMap { URL(string: $0) }.flatMap(ServerAddress.init(page:))
  }

  func use(_ server: ServerAddress) {
    guard server != self.server else { return }
    self.server = server
    defaults.set(server.url.absoluteString, forKey: Self.serverKey)
    onServerChange?()
  }

  /// Safari's steps, the last one chosen kept for the next start.
  static let zoomSteps = [0.5, 0.75, 0.85, 1, 1.15, 1.25, 1.5, 1.75, 2]
  var zoom: Double {
    get {
      let kept = defaults.double(forKey: Self.zoomKey)
      return Self.zoomSteps.contains(kept) ? kept : 1
    }
    set { defaults.set(newValue, forKey: Self.zoomKey) }
  }
}
