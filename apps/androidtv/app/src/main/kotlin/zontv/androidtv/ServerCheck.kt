package zontv.androidtv

import java.io.IOException
import java.net.HttpURLConnection
import java.net.SocketTimeoutException
import java.net.URI
import java.net.URL
import java.net.UnknownHostException
import java.security.cert.CertificateException
import javax.net.ssl.SSLException

/** What a server asked for ZonTV turned out to be. */
sealed interface Found {
    /** ZonTV, at this address (where it sent on to another, that one). */
    data class ZonTv(val origin: Origin) : Found

    /** Anything else, from the least said about the address to the most (no https is no news where http was asked too). */
    data class Not(val why: Why, val origin: Origin, val status: Int = 0) : Found

    enum class Why { UNKNOWN_HOST, HTTPS, UNREACHABLE, TIMEOUT, CERTIFICATE, REDIRECTS, STATUS, NOT_ZONTV, JELLYFIN }
}

/** What a page is, by its HTML: every ZonTV build names its commit in it (apps/web/vite.config.ts). */
internal enum class Page { ZONTV, JELLYFIN, OTHER }

internal fun pageIs(html: String): Page = when {
    Regex("<meta\\s[^>]*name=[\"']?zontv-commit\\b").containsMatchIn(html) -> Page.ZONTV
    Regex("<title>\\s*Jellyfin|name=[\"']application-name[\"'] content=[\"']Jellyfin", RegexOption.IGNORE_CASE).containsMatchIn(html) -> Page.JELLYFIN
    else -> Page.OTHER
}

/** Asks each address for ZonTV's page; the first that is ZonTV, else the answer that says most. Blocks: not for the main thread. */
fun findZonTv(origins: List<Origin>, timeoutMs: Int = 8000): Found {
    val answers = origins.map { origin -> ask(origin, timeoutMs).also { if (it is Found.ZonTv) return it } }
    return answers.filterIsInstance<Found.Not>().maxBy { it.why }
}

private const val MAX_STEPS = 5
private const val MAX_PAGE = 256 * 1024

private fun ask(first: Origin, timeoutMs: Int): Found {
    var url = URL("$first/")
    repeat(MAX_STEPS) {
        val at = Origin.of(url.toString()) ?: return Found.Not(Found.Why.REDIRECTS, first)
        try {
            val connection = url.openConnection() as HttpURLConnection
            try {
                connection.connectTimeout = timeoutMs
                connection.readTimeout = timeoutMs
                // Followed here: Java doesn't go from http to https by itself.
                connection.instanceFollowRedirects = false
                connection.useCaches = false
                connection.setRequestProperty("Accept", "text/html")
                val status = connection.responseCode
                if (status in 300..399) {
                    val next = connection.getHeaderField("Location")?.let { runCatching { URI(url.toString()).resolve(it).toURL() }.getOrNull() }
                    // Never from https down to http: what was asked for safely stays safe.
                    if (next == null || (at.scheme == "https" && next.protocol != "https")) return Found.Not(Found.Why.REDIRECTS, first)
                    url = next
                    return@repeat
                }
                if (status !in 200..299) return Found.Not(Found.Why.STATUS, at, status)
                return when (pageIs(connection.inputStream.use(::readSome))) {
                    Page.ZONTV -> Found.ZonTv(at)
                    Page.JELLYFIN -> Found.Not(Found.Why.JELLYFIN, at)
                    Page.OTHER -> Found.Not(Found.Why.NOT_ZONTV, at)
                }
            } finally {
                connection.disconnect()
            }
        } catch (error: IOException) {
            return Found.Not(why(error, at), at)
        }
    }
    return Found.Not(Found.Why.REDIRECTS, first)
}

private fun readSome(stream: java.io.InputStream): String {
    val page = java.io.ByteArrayOutputStream()
    val part = ByteArray(8192)
    while (page.size() < MAX_PAGE) {
        val n = stream.read(part)
        if (n < 0) break
        page.write(part, 0, n)
    }
    return page.toString("UTF-8")
}

private fun why(error: IOException, at: Origin): Found.Why = when {
    error is UnknownHostException -> Found.Why.UNKNOWN_HOST
    error is SocketTimeoutException -> Found.Why.TIMEOUT
    generateSequence<Throwable>(error) { it.cause }.take(8).any { it is CertificateException } -> Found.Why.CERTIFICATE
    // Not a word of TLS there, or nothing on its port: often a server that only speaks http.
    error is SSLException || at.scheme == "https" -> Found.Why.HTTPS
    else -> Found.Why.UNREACHABLE
}
