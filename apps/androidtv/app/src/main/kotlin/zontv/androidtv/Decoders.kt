package zontv.androidtv

import android.media.MediaCodecList
import android.media.MediaFormat

/**
 * Whether no hardware decoder here takes a 4K picture: true of the HD Fire TV sticks, whose web view
 * says it plays 4K all the same. Unknown counts as no.
 */
val hdOnly: Boolean by lazy {
    try {
        val sizes = MediaCodecList(MediaCodecList.REGULAR_CODECS).codecInfos
            .filter { !it.isEncoder && !it.name.startsWith("OMX.google.") && !it.name.startsWith("c2.android.") }
            .flatMap { info -> info.supportedTypes.filter { it in FILM_TYPES }.map { info.getCapabilitiesForType(it).videoCapabilities } }
            .filterNotNull()
        sizes.isNotEmpty() && sizes.none { it.isSizeSupported(3840, 2160) }
    } catch (_: RuntimeException) {
        false
    }
}

private val FILM_TYPES = setOf(MediaFormat.MIMETYPE_VIDEO_HEVC, MediaFormat.MIMETYPE_VIDEO_AVC)
