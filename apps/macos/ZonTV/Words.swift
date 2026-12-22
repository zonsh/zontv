import Foundation

/// What went wrong, as a person can use it: what happened, and what to do about it.
extension ServerProblem {
  var title: String {
    switch self {
    case .address(.empty): String(localized: "Enter your server's address.")
    case .address(.notAnAddress): String(localized: "This isn't an address.")
    case .address(.plainHttpOnInternet): String(localized: "This address needs https.")
    case .offline: String(localized: "This Mac is offline.")
    case .unknownHost: String(localized: "There is no such server.")
    case .noAnswer: String(localized: "The server doesn't answer.")
    case .localNetworkDenied: String(localized: "ZonTV may not use your home network.")
    case .certificate: String(localized: "The server's certificate isn't trusted.")
    case .status: String(localized: "The server has a problem.")
    case .jellyfin: String(localized: "This is Jellyfin, not ZonTV.")
    case .somethingElse: String(localized: "This isn't a ZonTV server.")
    }
  }

  var hint: String {
    switch self {
    case .address(.empty), .address(.notAnAddress):
      String(localized: "For example tv.example.com, or 192.168.1.20:3019 at home.")
    case .address(.plainHttpOnInternet(let host)):
      String(localized: "Your password would travel unprotected to \(host). Plain http works only at home.")
    case .offline: String(localized: "Connect it to a network, then try again.")
    case .unknownHost(let host): String(localized: "Nothing is found under \(host). Check the spelling.")
    case .noAnswer(let host):
      String(localized: "Nothing answers at \(host). Check that the server runs, and the number after the colon (the port).")
    case .localNetworkDenied: String(localized: "Allow it in System Settings, under Privacy & Security, Local Network.")
    case .certificate(let host): String(localized: "\(host) can't prove who it is, so nothing was sent to it.")
    case .status(let code): String(localized: "It answered with error \(code). ZonTV may not be running behind it.")
    case .jellyfin: String(localized: "ZonTV runs beside Jellyfin at an address of its own. Enter that one.")
    case .somethingElse: String(localized: "Something answers there, but it isn't ZonTV. Check the address and the port.")
    }
  }
}
