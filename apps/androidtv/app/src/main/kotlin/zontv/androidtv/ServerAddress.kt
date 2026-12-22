package zontv.androidtv

import java.net.IDN
import java.net.URI
import java.net.URISyntaxException

/** A server's address as the app keeps it: scheme, name and port only. ZonTV is served from its root. */
data class Origin(val scheme: String, val host: String, val port: Int) {
    private val standard get() = port == if (scheme == "https") 443 else 80

    /** Without the port where it is the scheme's own: how a browser writes an origin. */
    override fun toString() = "$scheme://$host" + if (standard) "" else ":$port"

    /** For people: the scheme only where it isn't the safe one. */
    val label get() = if (scheme == "https") toString().removePrefix("https://") else toString()

    /** Whether an address the page wants to open is on this server. */
    fun holds(url: String): Boolean = of(url) == this

    /**
     * ZonTV as this app opens it, `at` a page of it: the TV layout (`tv`), and which app shows it
     * (`app`, apps/web/src/tv/detect.ts). Both are kept by the page for its session only, so a page
     * opened in a new web view is told again. `hdOnly`: this TV decodes no more than 1080p (`hd`).
     */
    fun start(at: String? = null, hdOnly: Boolean = false): String {
        val uri = at?.takeIf(::holds)?.let { runCatching { URI(it) }.getOrNull() }
        val path = uri?.rawPath?.ifEmpty { "/" } ?: "/"
        val asked = uri?.rawQuery.orEmpty().split('&').filter { it.isNotEmpty() && it.substringBefore('=') !in setOf("tv", "app", "hd") }
        return "$this$path?" + (asked + listOf("tv=1", "app=android") + if (hdOnly) listOf("hd=1") else emptyList()).joinToString("&")
    }

    companion object {
        fun of(url: String): Origin? = try {
            val uri = URI(url)
            val scheme = uri.scheme?.lowercase()
            val host = uri.host?.lowercase()
            if ((scheme != "http" && scheme != "https") || host.isNullOrEmpty()) null
            else Origin(scheme, host, if (uri.port != -1) uri.port else if (scheme == "https") 443 else 80)
        } catch (_: URISyntaxException) {
            // Browsers take characters in a path that URI doesn't: the origin is all before it.
            val head = Regex("^https?://[^/?#\\\\\\s]+", RegexOption.IGNORE_CASE).find(url)?.value
            if (head == null || head == url) null else of(head)
        }
    }
}

/** What was typed: the addresses to ask, in this order, or what is wrong with it. */
sealed interface Typed {
    data class Ask(val origins: List<Origin>) : Typed

    enum class Bad : Typed { EMPTY, SCHEME, LOGIN, PORT, HOST }
}

/**
 * Reads an address typed with a remote: spaces, capitals, a pasted page's path and a missing scheme
 * are all fine. Without a scheme, one at home is asked over http first (servers there rarely have a
 * certificate), any other over https alone: a sign-in must not cross the internet in the open
 * because https happened to fail. Whoever wants that types http:// themselves.
 */
fun readAddress(input: String): Typed {
    var rest = input.filterNot { it.isWhitespace() }
    if (rest.isEmpty()) return Typed.Bad.EMPTY
    // Slashes forgotten after http: are fine; any other word needs them, as "nas:3019" is a name and its port.
    val scheme = Regex("^(https?):/*|^([a-z][a-z0-9+.-]*)://", RegexOption.IGNORE_CASE).find(rest)
    if (scheme != null) rest = rest.substring(scheme.range.last + 1)
    val name = scheme?.groupValues?.get(1)?.lowercase()
    if (name == "") return Typed.Bad.SCHEME

    rest = rest.takeWhile { it != '/' && it != '?' && it != '#' && it != '\\' }
    if ('@' in rest) return Typed.Bad.LOGIN
    val parts = Regex("^(\\[[0-9a-fA-F:.]+]|[^:\\[\\]]*)(?::(.*))?$").find(rest) ?: return Typed.Bad.HOST
    val port = parts.groups[2]?.value?.let { it.toIntOrNull()?.takeIf { n -> n in 1..65535 } ?: return Typed.Bad.PORT }
    val host = readHost(parts.groupValues[1]) ?: return Typed.Bad.HOST

    val schemes = when {
        name != null -> listOf(name)
        atHome(host) -> if (port == 443) listOf("https", "http") else listOf("http", "https")
        else -> listOf("https")
    }
    return Typed.Ask(schemes.map { Origin(it, host, port ?: if (it == "https") 443 else 80) })
}

private fun readHost(typed: String): String? {
    if (typed.startsWith("[")) return typed.lowercase().takeIf { runCatching { URI("http://$it").host != null }.getOrDefault(false) }
    val host = try {
        IDN.toASCII(typed.trimEnd('.'), IDN.USE_STD3_ASCII_RULES).lowercase()
    } catch (_: IllegalArgumentException) {
        return null
    }
    if (host.isEmpty() || host.length > 253) return null
    // Digits and dots only: an IP address with all of its four numbers.
    if (host.all { it.isDigit() || it == '.' }) return host.takeIf { ipv4(it) != null }
    return host.takeIf { it.split('.').all { label -> label.isNotEmpty() && !label.startsWith('-') && !label.endsWith('-') } }
}

private fun ipv4(host: String): List<Int>? =
    host.split('.').map { part -> part.toIntOrNull()?.takeIf { it in 0..255 && part.length <= 3 } ?: return null }.takeIf { it.size == 4 }

private val HOME_ENDINGS = listOf("local", "lan", "home", "internal", "intranet", "localdomain", "home.arpa", "fritz.box")

/** Whether a name or number is one of a home or private network (a VPN's 100.64.0.0/10 too). */
internal fun atHome(host: String): Boolean {
    if (host.startsWith("[")) return Regex("^\\[(::1]|f[cd]|fe[89ab])").containsMatchIn(host)
    ipv4(host)?.let { (a, b) ->
        return a == 10 || a == 127 || (a == 172 && b in 16..31) || (a == 192 && b == 168) || (a == 169 && b == 254) || (a == 100 && b in 64..127)
    }
    return '.' !in host || HOME_ENDINGS.any { host.endsWith(".$it") }
}
