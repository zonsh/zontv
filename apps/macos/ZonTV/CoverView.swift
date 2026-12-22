import SwiftUI

/// Over the page while it isn't there: nothing but the dark while it loads (a mark after a moment,
/// for a slow connection), or why it can't be had.
struct CoverView: View {
  enum State: Equatable {
    case starting
    case failed(ServerProblem)
    case crashed
  }

  var state: State
  var server: String
  var retry: () -> Void

  @SwiftUI.State private var slow = false

  var body: some View {
    ZStack {
      Color.ground
      switch state {
      case .starting:
        VStack(spacing: 22) {
          Mark(size: 40)
          ProgressView().controlSize(.small)
        }
        .opacity(slow ? 1 : 0)
        .task {
          slow = false
          try? await Task.sleep(for: .seconds(0.8))
          if !Task.isCancelled { withAnimation(.easeOut(duration: 0.4)) { slow = true } }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text("Loading"))
      case .failed(let problem):
        notice(problem.title, problem.hint, footnote: String(localized: "\(server) is tried again every few seconds."))
      case .crashed:
        notice(String(localized: "The page stopped working."), String(localized: "It stopped several times in a row, so it wasn't started again."), footnote: nil)
      }
    }
    .ignoresSafeArea()
  }

  private func notice(_ title: String, _ hint: String, footnote: String?) -> some View {
    VStack(spacing: 0) {
      Mark(size: 40).padding(.bottom, 24).accessibilityHidden(true)
      Text(title).font(.serif(32)).foregroundStyle(Color.ink).padding(.bottom, 10).accessibilityAddTraits(.isHeader)
      Text(hint).font(.sans(16)).foregroundStyle(Color.quiet).padding(.bottom, 28)
      HStack(spacing: 12) {
        Button("Try Again", action: retry).buttonStyle(PrimaryButton()).keyboardShortcut(.defaultAction)
        Button("Change Server…") { NSApp.sendAction(#selector(AppDelegate.showSettings(_:)), to: nil, from: nil) }.buttonStyle(QuietButton())
      }
      if let footnote { Text(footnote).font(.sans(13)).foregroundStyle(Color.quiet).padding(.top, 24) }
    }
    .multilineTextAlignment(.center)
    .frame(maxWidth: 520)
  }
}
