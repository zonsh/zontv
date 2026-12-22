import SwiftUI

/// The first start: whose server is this for? The web app's sign-in in its native clothes, the large
/// faint moon behind it included.
struct WelcomeView: View {
  let model: AppModel
  @Environment(\.accessibilityReduceMotion) private var still
  @State private var shown = false

  var body: some View {
    ZStack {
      Color.ground
      GeometryReader { room in
        let size = max(min(room.size.width, room.size.height) * 1.02, room.size.height * 0.7)
        Mark(size: size).opacity(0.09).position(x: room.size.width / 2, y: room.size.height / 2)
      }
      .accessibilityHidden(true)
      VStack(alignment: .leading, spacing: 0) {
        Mark(size: 44).padding(.bottom, 26).accessibilityHidden(true)
        Text("Where is your ZonTV?")
          .font(.serif(40)).foregroundStyle(Color.ink)
          .padding(.bottom, 10)
          .accessibilityAddTraits(.isHeader)
        Text("It runs on a server of your own, beside Jellyfin.")
          .font(.sans(16)).foregroundStyle(Color.quiet)
          .fixedSize(horizontal: false, vertical: true)
          .padding(.bottom, 32)
        ServerForm(model: model, action: "Connect")
      }
      .frame(width: 480)
      .opacity(shown || still ? 1 : 0)
      .offset(y: shown || still ? 0 : 10)
    }
    .ignoresSafeArea()
    .onAppear { withAnimation(.easeOut(duration: 0.5)) { shown = true } }
  }
}
