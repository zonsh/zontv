package zontv.androidtv

import java.net.InetAddress
import java.net.ServerSocket
import java.net.SocketException
import kotlin.concurrent.thread
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Test

class ServerCheckTest {
    private val servers = mutableListOf<ServerSocket>()

    /** Answers every request on this machine with `answer`, as written; without `reading` at once, whatever is said. */
    private fun serve(reading: Boolean = true, answer: (port: Int) -> String): Origin {
        val socket = ServerSocket(0, 10, InetAddress.getByName("127.0.0.1")).also(servers::add)
        thread(isDaemon = true) {
            try {
                while (true) socket.accept().use { client ->
                    val request = client.getInputStream().bufferedReader()
                    while (reading && !request.readLine().isNullOrEmpty()) Unit
                    client.getOutputStream().write(answer(socket.localPort).toByteArray())
                }
            } catch (_: SocketException) {
                // Closed: the test is over.
            }
        }
        return Origin("http", "127.0.0.1", socket.localPort)
    }

    private fun page(html: String, status: String = "200 OK") = "HTTP/1.1 $status\r\nContent-Type: text/html\r\nContent-Length: ${html.toByteArray().size}\r\nConnection: close\r\n\r\n$html"

    private fun sendOn(to: String) = "HTTP/1.1 302 Found\r\nLocation: $to\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"

    private val zontv = page("<!doctype html><html><head><meta name=\"zontv-commit\" content=\"abc1234\"><title>ZonTV</title></head></html>")

    private fun why(origin: Origin) = (findZonTv(listOf(origin), 2000) as Found.Not).why

    @After
    fun close() = servers.forEach { it.close() }

    @Test
    fun `ZonTV is known by its page`() {
        val origin = serve { zontv }
        assertEquals(Found.ZonTv(origin), findZonTv(listOf(origin)))
    }

    @Test
    fun `another page isn't ZonTV, and Jellyfin is named`() {
        assertEquals(Found.Why.NOT_ZONTV, why(serve { page("<title>Router</title>") }))
        assertEquals(Found.Why.JELLYFIN, why(serve { page("<html><head><title>Jellyfin</title></head></html>") }))
    }

    @Test
    fun `an error is told with its number`() {
        val origin = serve { page("Bad gateway", "502 Bad Gateway") }
        assertEquals(Found.Not(Found.Why.STATUS, origin, 502), findZonTv(listOf(origin)))
    }

    @Test
    fun `a server that sends on is kept at the address it ends at`() {
        val target = serve { zontv }
        val first = serve { sendOn("$target/") }
        assertEquals(Found.ZonTv(target), findZonTv(listOf(first)))
    }

    @Test
    fun `sending on in a circle ends`() {
        assertEquals(Found.Why.REDIRECTS, why(serve { port -> sendOn("http://127.0.0.1:$port/again") }))
    }

    @Test
    fun `nobody there`() {
        val origin = serve { zontv }
        close()
        assertEquals(Found.Why.UNREACHABLE, why(origin))
        assertEquals(Found.Why.UNKNOWN_HOST, why(Origin("http", "nobody.invalid", 80)))
    }

    @Test
    fun `https where only http is spoken`() {
        assertEquals(Found.Why.HTTPS, why(serve(reading = false) { zontv }.copy(scheme = "https")))
    }

    @Test
    fun `the first address that is ZonTV wins, else the answer that says most`() {
        val good = serve { zontv }
        val other = serve { page("<title>Router</title>") }
        val gone = Origin("http", "nobody.invalid", 80)
        assertEquals(Found.ZonTv(good), findZonTv(listOf(other, good)))
        assertEquals(Found.Why.NOT_ZONTV, (findZonTv(listOf(other, gone)) as Found.Not).why)
    }

    @Test
    fun `asked both ways, nobody there is said, not that https is missing`() {
        val origin = serve { zontv }
        close()
        assertEquals(Found.Not(Found.Why.UNREACHABLE, origin), findZonTv(listOf(origin, origin.copy(scheme = "https"))))
    }
}
