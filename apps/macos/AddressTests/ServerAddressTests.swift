import Foundation
import Testing

/// Built with Shared/ itself, so these run without the app and without a window.
struct ServerAddressTests {
  private func tried(_ typed: String) throws -> [String] {
    try ServerAddress.candidates(for: typed).map(\.url.absoluteString)
  }

  @Test(arguments: [
    ("tv.example.com", ["https://tv.example.com/"]),
    ("  TV.Example.com/  ", ["https://tv.example.com/"]),
    ("tv.example.com:8443", ["https://tv.example.com:8443/"]),
    // Pasted from a browser, or as the phone app has it: only the server counts.
    ("https://tv.example.com/title/abc?x=1#top", ["https://tv.example.com/"]),
    ("tv.example.com/jellyfin", ["https://tv.example.com/"]),
    ("https://tv.example.com:443", ["https://tv.example.com/"]),
    // At home http first, then https.
    ("192.168.1.20:3019", ["http://192.168.1.20:3019/", "https://192.168.1.20:3019/"]),
    ("mybox", ["http://mybox/", "https://mybox/"]),
    ("mybox:3019", ["http://mybox:3019/", "https://mybox:3019/"]),
    ("localhost:3019", ["http://localhost:3019/", "https://localhost:3019/"]),
    ("mybox.local", ["http://mybox.local/", "https://mybox.local/"]),
    ("[fe80::1]:3019", ["http://[fe80::1]:3019/", "https://[fe80::1]:3019/"]),
    // A scheme given is kept.
    ("http://192.168.1.20", ["http://192.168.1.20/"]),
    ("HTTPS://mybox:3019", ["https://mybox:3019/"]),
    ("http://127.0.0.1:80/", ["http://127.0.0.1/"]),
  ])
  func addresses(typed: String, expected: [String]) throws {
    #expect(try tried(typed) == expected)
  }

  @Test(arguments: ["", "   ", "\n"])
  func nothingTyped(typed: String) {
    #expect(throws: AddressProblem.empty) { try tried(typed) }
  }

  @Test(arguments: [
    "my server", "tv..example.com", "https://", "ftp://tv.example.com", "file:///etc/passwd", "javascript://x",
    "tv.example.com:99999", "tv.example.com:abc", "300.1.1.1", "192.168.1", "https://me:secret@tv.example.com", "-tv.example.com",
  ])
  func notAddresses(typed: String) {
    #expect(throws: AddressProblem.notAnAddress) { try tried(typed) }
  }

  @Test func plainHttpOnlyAtHome() {
    #expect(throws: AddressProblem.plainHttpOnInternet(host: "tv.example.com")) { try tried("http://tv.example.com") }
    #expect(throws: AddressProblem.plainHttpOnInternet(host: "8.8.8.8")) { try tried("http://8.8.8.8:3019") }
  }

  @Test(arguments: [
    ("10.0.0.5", true), ("172.16.0.1", true), ("172.31.255.1", true), ("172.32.0.1", false), ("192.168.0.1", true), ("192.169.0.1", false),
    ("169.254.3.4", true), ("127.0.0.1", true), ("100.64.0.1", true), ("100.127.9.9", true), ("100.128.0.1", false), ("8.8.8.8", false),
    ("::1", true), ("fe80::1", true), ("fd12:3456::1", true), ("2001:db8::1", false),
    ("mybox", true), ("localhost", true), ("mybox.local", true), ("MYBOX.LAN", true), ("tv.home.arpa", true), ("tv.fritz.box", true),
    ("mybox.tailnet.ts.net", true), ("example.com", false), ("mylan", true), ("notlocal.com", false), ("local.example.com", false),
  ])
  func home(host: String, expected: Bool) {
    #expect(ServerAddress.isHome(host) == expected)
  }

  @Test(arguments: [
    ("https://tv.example.com/", "tv.example.com"), ("http://192.168.1.20:3019/", "192.168.1.20:3019"),
    ("https://192.168.1.20:3019/", "https://192.168.1.20:3019"), ("http://[fe80::1]:3019/", "[fe80::1]:3019"),
  ])
  func display(url: String, expected: String) throws {
    let address = try #require(ServerAddress(page: URL(string: url)!))
    #expect(address.display == expected)
    // What Settings shows and gives back is the same server.
    #expect(try ServerAddress.candidates(for: address.display).first == address)
  }

  @Test func ownPages() throws {
    let address = try #require(ServerAddress(page: URL(string: "https://tv.example.com/")!))
    #expect(address.owns(URL(string: "https://TV.example.com:443/watch/1")))
    #expect(!address.owns(URL(string: "http://tv.example.com/")))
    #expect(!address.owns(URL(string: "https://tv.example.com:8443/")))
    #expect(!address.owns(URL(string: "https://tv.example.com.evil.net/")))
    #expect(!address.owns(URL(string: "mailto:me@tv.example.com")))
    #expect(!address.owns(nil))
  }
}
