import Foundation

/// The address of someone's ZonTV server: only where it is (scheme, host, port), whatever was typed
/// or pasted. Foundation only, and no words for people in here, so another shell (an iPhone's, say)
/// can take this file as it is.
struct ServerAddress: Hashable, Sendable {
  let url: URL

  /// As a person would write it: without the scheme where it is the one we'd try first ourselves.
  var display: String {
    let host = url.host(percentEncoded: false) ?? ""
    let shown = (host.contains(":") ? "[\(host)]" : host) + (url.port.map { ":\($0)" } ?? "")
    return url.scheme == (Self.isHome(host) ? "http" : "https") ? shown : "\(url.scheme ?? "")://\(shown)"
  }

  /// Whether a page belongs to this server (the same scheme, host and port).
  func owns(_ other: URL?) -> Bool {
    guard let other, let theirs = ServerAddress(page: other) else { return false }
    return theirs == self
  }

  /// The server of a page's address.
  init?(page: URL) {
    guard let scheme = page.scheme?.lowercased(), scheme == "http" || scheme == "https",
      let host = page.host(percentEncoded: false)?.lowercased(), !host.isEmpty
    else { return nil }
    var parts = URLComponents()
    parts.scheme = scheme
    parts.host = host.contains(":") && !host.hasPrefix("[") ? "[\(host)]" : host
    // The scheme's own port is the same place with and without it written.
    parts.port = page.port == (scheme == "http" ? 80 : 443) ? nil : page.port
    parts.path = "/"
    guard let url = parts.url else { return nil }
    self.url = url
  }
}

/// Why what was typed can't be a server's address.
enum AddressProblem: Error, Equatable {
  case empty
  case notAnAddress
  /// Plain http to a name on the internet: a password would travel in the open.
  case plainHttpOnInternet(host: String)
}

extension ServerAddress {
  /// The addresses to try for what was typed, the likeliest first. With a scheme, that one alone;
  /// without, https for a name on the internet, and at home http (what servers there speak), then https.
  static func candidates(for typed: String) throws(AddressProblem) -> [ServerAddress] {
    let text = typed.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !text.isEmpty else { throw .empty }
    if let scheme = text.firstMatch(of: /^([A-Za-z][A-Za-z0-9+.\-]*):\/\//) {
      let address = try parse(text)
      if scheme.1.lowercased() == "http", let host = address.url.host(percentEncoded: false), !isHome(host) {
        throw .plainHttpOnInternet(host: host)
      }
      return [address]
    }
    let https = try parse("https://" + text)
    guard isHome(https.url.host(percentEncoded: false) ?? "") else { return [https] }
    return [try parse("http://" + text), https]
  }

  private static func parse(_ text: String) throws(AddressProblem) -> ServerAddress {
    guard let parts = URLComponents(string: text), parts.user == nil, parts.password == nil,
      parts.port.map({ (1...65535).contains($0) }) ?? true,
      let url = parts.url, let host = parts.host, isHostName(host),
      let address = ServerAddress(page: url)
    else { throw .notAnAddress }
    return address
  }

  /// Letters, digits, dots and hyphens (an accented name arrives as xn--…), or an IPv6 address.
  private static func isHostName(_ host: String) -> Bool {
    if host.contains(":") { return true }
    let labels = host.hasSuffix(".") ? host.dropLast().split(separator: ".", omittingEmptySubsequences: false) : host.split(separator: ".", omittingEmptySubsequences: false)
    // Only numbers and dots is an IP address, and that has four parts up to 255.
    if labels.allSatisfy({ !$0.isEmpty && $0.allSatisfy(\.isNumber) }) {
      return labels.count == 4 && labels.allSatisfy { (Int($0) ?? 256) <= 255 }
    }
    return labels.allSatisfy { $0.wholeMatch(of: /[\p{L}\p{N}_]([\p{L}\p{N}_\-]*[\p{L}\p{N}_])?/) != nil }
  }

  /// Names given out at home or in a private network, never on the internet. Info.plist allows plain
  /// http for the same ones (App Transport Security): keep the two lists alike.
  static let homeSuffixes = ["local", "lan", "home", "home.arpa", "internal", "fritz.box", "ts.net"]

  /// Whether a host is one at home (or in a private network such as Tailscale's), where plain http
  /// is what a server speaks: an address from the private ranges, a single word, or a home name.
  static func isHome(_ host: String) -> Bool {
    let host = host.lowercased().trimmingCharacters(in: CharacterSet(charactersIn: "[]."))
    if host.contains(":") {
      // IPv6: this machine, unique local (fc00::/7) and link local (fe80::/10).
      return host == "::1" || host.wholeMatch(of: /f[cd][0-9a-f]{2}:.*|fe[89ab][0-9a-f]:.*/) != nil
    }
    let numbers = host.split(separator: ".").compactMap { UInt8($0) }
    if numbers.count == 4, host.split(separator: ".").count == 4 {
      switch (numbers[0], numbers[1]) {
      case (10, _), (127, _), (192, 168), (169, 254): return true
      case (172, 16...31): return true
      // Carrier-grade NAT's range, which Tailscale hands its machines.
      case (100, 64...127): return true
      default: return false
      }
    }
    return !host.contains(".") || homeSuffixes.contains { host.hasSuffix("." + $0) }
  }
}

/// Why no ZonTV was found at an address.
enum ServerProblem: Error, Equatable {
  case address(AddressProblem)
  case offline
  /// No such name.
  case unknownHost(String)
  /// The name or address is there, but nothing answers on that port (or in time).
  case noAnswer(String)
  /// macOS or iOS keeps the app from the home network until it's allowed in the settings.
  case localNetworkDenied
  /// The https certificate isn't one this device trusts.
  case certificate(String)
  /// The server, or what stands before it, answered with an error.
  case status(Int)
  /// It answers, but as Jellyfin itself.
  case jellyfin
  /// It answers, but as something else.
  case somethingElse
}

/// Asks an address whether ZonTV is there.
struct ServerCheck: Sendable {
  var session: URLSession = {
    let settings = URLSessionConfiguration.ephemeral
    settings.timeoutIntervalForRequest = 8
    settings.timeoutIntervalForResource = 15
    settings.waitsForConnectivity = false
    return URLSession(configuration: settings)
  }()

  /// The ZonTV server at what was typed, as it ends up after redirects (http to https). Of several
  /// addresses tried, the first one's trouble is the one told, unless a later one got further.
  func find(_ typed: String) async throws(ServerProblem) -> ServerAddress {
    let candidates: [ServerAddress]
    do { candidates = try ServerAddress.candidates(for: typed) } catch { throw .address(error) }
    var trouble: ServerProblem?
    for candidate in candidates {
      do {
        return try await ask(candidate)
      } catch {
        if trouble == nil || (Self.answered(error) && !Self.answered(trouble!)) { trouble = error }
      }
    }
    throw trouble ?? .address(.notAnAddress)
  }

  /// `find`, its trouble handed over rather than thrown.
  func answer(_ typed: String) async -> Result<ServerAddress, ServerProblem> {
    do { return .success(try await find(typed)) } catch { return .failure(error) }
  }

  private static func answered(_ problem: ServerProblem) -> Bool {
    switch problem {
    case .status, .jellyfin, .somethingElse: true
    default: false
    }
  }

  private func ask(_ address: ServerAddress) async throws(ServerProblem) -> ServerAddress {
    let host = address.url.host(percentEncoded: false) ?? ""
    var request = URLRequest(url: address.url)
    request.setValue("text/html", forHTTPHeaderField: "Accept")
    let page: Data
    let response: URLResponse
    do { (page, response) = try await session.data(for: request) } catch { throw Self.problem(error, host: host) }
    guard let answer = response as? HTTPURLResponse else { throw .somethingElse }
    let text = String(decoding: page.prefix(512 * 1024), as: UTF8.self)
    if answer.statusCode == 200, Self.isZonTV(text), let found = answer.url.flatMap(ServerAddress.init(page:)) {
      // A redirect must not lead from https to http, nor to http on the internet.
      if found.url.scheme == "http", address.url.scheme == "https" || !ServerAddress.isHome(found.url.host(percentEncoded: false) ?? "") {
        throw .address(.plainHttpOnInternet(host: host))
      }
      return found
    }
    if Self.isJellyfin(text) || answer.url?.path().hasPrefix("/web/") == true { throw .jellyfin }
    if answer.statusCode >= 400 { throw .status(answer.statusCode) }
    throw .somethingElse
  }

  /// The mark every ZonTV build has in its page (apps/web/vite.config.ts puts it there).
  static func isZonTV(_ page: String) -> Bool {
    page.contains(/<meta[^>]+name="zontv-commit"/)
  }

  static func isJellyfin(_ page: String) -> Bool {
    page.contains(/<title>\s*Jellyfin/.ignoresCase()) || page.contains(/<meta[^>]+content="Jellyfin"/.ignoresCase())
  }

  static func problem(_ error: Error, host: String) -> ServerProblem {
    let error = error as NSError
    guard error.domain == NSURLErrorDomain else { return .noAnswer(host) }
    // Kept from the local network, the system says "offline" and names the reason only in here.
    if "\(error.userInfo["_NSURLErrorNWPathKey"] ?? "")".localizedCaseInsensitiveContains("local network prohibited") {
      return .localNetworkDenied
    }
    switch error.code {
    case NSURLErrorNotConnectedToInternet, NSURLErrorDataNotAllowed: return .offline
    case NSURLErrorCannotFindHost, NSURLErrorDNSLookupFailed: return .unknownHost(host)
    case NSURLErrorServerCertificateUntrusted, NSURLErrorServerCertificateHasBadDate,
      NSURLErrorServerCertificateHasUnknownRoot, NSURLErrorServerCertificateNotYetValid:
      return .certificate(host)
    case NSURLErrorAppTransportSecurityRequiresSecureConnection: return .address(.plainHttpOnInternet(host: host))
    default: return .noAnswer(host)
    }
  }
}
