import Foundation
import Testing

/// Answers requests in place of a network, by host.
private final class FakeServers: URLProtocol, @unchecked Sendable {
  static let zontv = #"<!doctype html><html><head><meta charset="UTF-8" /><meta name="zontv-commit" content="1a2b3c4"></head></html>"#
  static let jellyfin = #"<!doctype html><html class="preload"><head><title>Jellyfin</title></head></html>"#

  override class func canInit(with request: URLRequest) -> Bool { true }
  override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
  override func stopLoading() {}

  override func startLoading() {
    let url = request.url!
    switch (url.scheme!, url.host()!) {
    case ("https", "tv.example.com"), ("http", "192.168.1.20"), ("https", "secure-box"): answer(200, Self.zontv)
    case ("https", "old.example.com"): redirect(to: "https://tv.example.com/")
    case ("https", "leaky.example.com"): redirect(to: "http://192.168.1.20/")
    case ("http", "secure-box"): fail(NSURLErrorCannotConnectToHost)
    case ("https", "jellyfin.example.com"): answer(200, Self.jellyfin)
    case ("https", "tunnel.example.com"): answer(502, "Bad gateway")
    case ("https", "site.example.com"): answer(200, "<html><title>Hello</title></html>")
    case ("https", "selfsigned.example.com"): fail(NSURLErrorServerCertificateUntrusted)
    case ("https", "offline.example.com"): fail(NSURLErrorNotConnectedToInternet)
    case ("https", "slow.example.com"): fail(NSURLErrorTimedOut)
    default: fail(NSURLErrorCannotFindHost)
    }
  }

  private func answer(_ status: Int, _ page: String) {
    client?.urlProtocol(self, didReceive: HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: ["Content-Type": "text/html"])!, cacheStoragePolicy: .notAllowed)
    client?.urlProtocol(self, didLoad: Data(page.utf8))
    client?.urlProtocolDidFinishLoading(self)
  }

  private func redirect(to address: String) {
    let response = HTTPURLResponse(url: request.url!, statusCode: 302, httpVersion: nil, headerFields: ["Location": address])!
    client?.urlProtocol(self, wasRedirectedTo: URLRequest(url: URL(string: address)!), redirectResponse: response)
    client?.urlProtocolDidFinishLoading(self)
  }

  private func fail(_ code: Int) { client?.urlProtocol(self, didFailWithError: NSError(domain: NSURLErrorDomain, code: code)) }
}

struct ServerCheckTests {
  private let check: ServerCheck = {
    let settings = URLSessionConfiguration.ephemeral
    settings.protocolClasses = [FakeServers.self]
    return ServerCheck(session: URLSession(configuration: settings))
  }()

  @Test(arguments: [
    ("tv.example.com", "https://tv.example.com/"),
    ("192.168.1.20", "http://192.168.1.20/"),
    // http doesn't answer, https does.
    ("secure-box", "https://secure-box/"),
    // Moved: the address it ends up at is the one kept.
    ("old.example.com", "https://tv.example.com/"),
  ])
  func found(typed: String, expected: String) async throws {
    #expect(try await check.find(typed).url.absoluteString == expected)
  }

  @Test(arguments: [
    ("", ServerProblem.address(.empty)),
    ("nowhere.example.com", .unknownHost("nowhere.example.com")),
    ("jellyfin.example.com", .jellyfin),
    ("tunnel.example.com", .status(502)),
    ("site.example.com", .somethingElse),
    ("selfsigned.example.com", .certificate("selfsigned.example.com")),
    ("offline.example.com", .offline),
    ("slow.example.com", .noAnswer("slow.example.com")),
    ("leaky.example.com", .address(.plainHttpOnInternet(host: "leaky.example.com"))),
  ])
  func notFound(typed: String, expected: ServerProblem) async {
    await #expect(throws: expected) { try await check.find(typed) }
  }
}
