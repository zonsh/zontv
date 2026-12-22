package zontv.androidtv

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ServerAddressTest {
    @Test
    fun `reads what is typed as addresses_txt says`() {
        val cases = javaClass.getResource("/addresses.txt")!!.readText().lines().filter { it.isNotBlank() && !it.startsWith("#") }
        assertTrue(cases.size > 30)
        for (case in cases) {
            val (input, expected) = case.split(" -> ")
            val read = when (val typed = readAddress(input)) {
                is Typed.Ask -> typed.origins.joinToString(" ")
                is Typed.Bad -> "!${typed.name}"
            }
            assertEquals(input, expected, read)
        }
        assertEquals(Typed.Bad.EMPTY, readAddress("   "))
    }

    @Test
    fun `an origin holds its own pages only`() {
        val origin = Origin.of("https://tv.example.com/")!!
        assertTrue(origin.holds("https://tv.example.com/title/1?x=y"))
        assertTrue(origin.holds("https://TV.example.com:443/"))
        assertTrue(origin.holds("https://tv.example.com/search?q=a b|c"))
        assertFalse(origin.holds("http://tv.example.com/"))
        assertFalse(origin.holds("https://tv.example.com:8443/"))
        assertFalse(origin.holds("https://tv.example.com.evil.example/"))
        assertFalse(origin.holds("https://tv.example.com@evil.example/"))
        assertFalse(origin.holds("https://evil.example/https://tv.example.com/"))
        assertFalse(origin.holds("intent://tv.example.com/#Intent;end"))
        assertFalse(origin.holds("javascript:alert(1)"))
        assertNull(Origin.of("about:blank"))
    }

    @Test
    fun `opened as the TV app, on the page it was left on`() {
        val origin = Origin.of("http://nas:3019")!!
        assertEquals("http://nas:3019/?tv=1&app=android", origin.start())
        assertEquals("http://nas:3019/?tv=1&app=android&hd=1", origin.start("http://nas:3019/?hd=1", hdOnly = true))
        assertEquals("http://nas:3019/title/1?type=movie&tv=1&app=android", origin.start("http://nas:3019/title/1?tv=1&type=movie&app=webos"))
        assertEquals("http://nas:3019/?tv=1&app=android", origin.start("http://elsewhere/title/1"))
    }
}
