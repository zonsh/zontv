import SwiftUI

/// The question for the server's address, on the first start and in Settings: asked, looked for,
/// and only taken once ZonTV answers there.
struct ServerForm: View {
  let model: AppModel
  var action: LocalizedStringResource
  var onDone: () -> Void = {}

  @State private var typed: String
  @State private var problem: ServerProblem?
  @State private var looking: Task<Void, Never>?
  @FocusState private var fieldFocused: Bool

  init(model: AppModel, action: LocalizedStringResource, onDone: @escaping () -> Void = {}) {
    self.model = model
    self.action = action
    self.onDone = onDone
    _typed = State(initialValue: model.server?.display ?? "")
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      Text("Server address").font(.sans(13)).foregroundStyle(Color.quiet).padding(.bottom, 8).accessibilityHidden(true)
      HStack(spacing: 10) {
        TextField("Server address", text: $typed, prompt: Text(verbatim: "tv.example.com").foregroundStyle(Color.ink.opacity(0.32)))
          .textFieldStyle(.plain)
          .font(.sans(16))
          .foregroundStyle(Color.ink)
          .tint(Color.ink)
          .autocorrectionDisabled()
          .textContentType(.URL)
          .focused($fieldFocused)
          .onSubmit(look)
          .padding(.horizontal, 16)
          .frame(height: 44)
          .background(Color.ink.opacity(0.07), in: .rect(cornerRadius: 12))
          .overlay {
            RoundedRectangle(cornerRadius: 12)
              .strokeBorder(problem != nil ? Color.trouble.opacity(0.8) : Color.ink.opacity(fieldFocused ? 0.55 : 0.16), lineWidth: 1)
          }
        Button(action: look) {
          ZStack {
            Text(action).opacity(looking == nil ? 1 : 0)
            if looking != nil { ProgressView().controlSize(.small).environment(\.colorScheme, .light) }
          }
        }
        .buttonStyle(PrimaryButton())
        .disabled(typed.trimmingCharacters(in: .whitespaces).isEmpty)
        .accessibilityLabel(looking == nil ? Text(action) : Text("Looking for the server"))
      }
      // Its room is kept, so nothing moves when it comes.
      VStack(alignment: .leading, spacing: 3) {
        if let problem {
          Text(problem.title).font(.sans(14, medium: true)).foregroundStyle(Color.trouble)
          Text(problem.hint).font(.sans(13)).foregroundStyle(Color.quiet)
        } else {
          Text("The address you open ZonTV with in a browser.").font(.sans(13)).foregroundStyle(Color.quiet)
        }
      }
      .fixedSize(horizontal: false, vertical: true)
      .frame(minHeight: 62, alignment: .topLeading)
      .padding(.top, 12)
    }
    .onChange(of: typed) { problem = nil }
    .onAppear { fieldFocused = true }
    .onDisappear { looking?.cancel() }
  }

  private func look() {
    guard looking == nil else { return }
    problem = nil
    looking = Task {
      await search()
      looking = nil
    }
  }

  private func search() async {
    let answer = await ServerCheck().answer(typed)
    guard !Task.isCancelled else { return }
    switch answer {
    case .success(let server):
      typed = server.display
      model.use(server)
      onDone()
    case .failure(let trouble):
      problem = trouble
      fieldFocused = true
      AccessibilityNotification.Announcement("\(trouble.title) \(trouble.hint)").post()
    }
  }
}
