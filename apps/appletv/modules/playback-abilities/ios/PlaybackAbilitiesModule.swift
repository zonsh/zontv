import CoreMedia
import ExpoModulesCore
import VideoToolbox

/// What this Apple TV decodes in hardware, asked of the system rather than read from its model
/// number: core's avPlayerDeviceProfile tells the server.
public class PlaybackAbilitiesModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PlaybackAbilities")

    Function("get") { () -> [String: Bool] in
      return [
        "hevc": VTIsHardwareDecodeSupported(kCMVideoCodecType_HEVC),
        "dolbyVision": VTIsHardwareDecodeSupported(kCMVideoCodecType_DolbyVisionHEVC),
        "av1": VTIsHardwareDecodeSupported(kCMVideoCodecType_AV1)
      ]
    }
  }
}
