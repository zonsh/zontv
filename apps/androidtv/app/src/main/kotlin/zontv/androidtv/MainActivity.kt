package zontv.androidtv

import android.app.Activity
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.AndroidRuntimeException
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowManager
import android.view.inputmethod.InputMethodManager
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import kotlin.concurrent.thread

/**
 * The whole app: ZonTV's page from the viewer's own server, and over it, one at a time, the screen
 * that asks for the server's address or a notice (no connection, the app's menu).
 *
 * The remote: the web view gives the page the arrows, OK (as Enter) and the media keys itself. It
 * keeps Android's Back and Menu to itself, so Back is sent on from here, and Menu, or Back held
 * down, opens the app's own menu, which works whatever state the page is in.
 */
class MainActivity : Activity(), PageEvents {
    private lateinit var root: FrameLayout
    private lateinit var settings: Settings
    private val main = Handler(Looper.getMainLooper())

    private var page: ZonTvPage? = null
    private var crashes = listOf<Long>()
    /** The page's process went while the app was in the background: opened again on return, there. */
    private var reopenAt: String? = null
    private var visible = false

    /** The address screen or a notice, over the page. */
    private var over: View? = null
    /** Which it is: a notice that comes again as it was stays, with the focus where it is. */
    private var overIs: Any? = null
    private var onBackOver: () -> Unit = ::finish

    private var fullScreen: View? = null
    private var fullScreenDone: WebChromeClient.CustomViewCallback? = null

    /** Only the answer to the last address asked for counts. */
    private var asking = 0

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        settings = Settings(this)
        root = FrameLayout(this)
        setContentView(root)
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        openServer()
    }

    // The page

    private fun openServer(at: String? = null) {
        val server = settings.server ?: return askAddress()
        val version = try {
            Regex("Chrome/(\\d+)").find(WebSettings.getDefaultUserAgent(this))?.groupValues?.get(1)?.toIntOrNull() ?: 0
        } catch (_: AndroidRuntimeException) {
            return noWebView(at)
        }
        if (version < OLDEST_WEBVIEW && settings.triedOld != version) {
            return notice(
                "old", getString(R.string.old_title), getString(R.string.old_text, OLDEST_WEBVIEW, version),
                R.string.continue_anyway to {
                    settings.triedOld = version
                    closeOver()
                    openServer(at)
                },
                R.string.leave to ::finish,
            )
        }
        closePage()
        val opened = try {
            ZonTvPage(this, server, this)
        } catch (_: AndroidRuntimeException) {
            return noWebView(at)
        }
        page = opened
        root.addView(opened, 0, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        if (over == null) opened.requestFocus() else opened.visibility = View.INVISIBLE
        opened.open(at)
    }

    private fun noWebView(at: String?) = notice(
        "none", getString(R.string.none_title), getString(R.string.none_text),
        R.string.retry to {
            closeOver()
            openServer(at)
        },
        R.string.leave to ::finish,
    )

    private fun closePage() {
        main.removeCallbacks(retry)
        keepOn(false)
        onFullScreen(null, null)
        page?.let {
            root.removeView(it)
            it.destroy()
        }
        page = null
    }

    private val retry = Runnable { page?.let { it.open(it.lastUrl) } }

    override fun onPageShown() {
        main.removeCallbacks(retry)
        if (overIs is Problem) closeOver()
    }

    override fun onPageFailed(problem: Problem) {
        val server = settings.server ?: return
        keepOn(false)
        // The address is being changed, or the menu is open: not taken away from under the viewer.
        if (over == null || overIs is Problem) {
            val text = when (problem) {
                Problem.Unreachable -> getString(R.string.problem_unreachable, server.label)
                is Problem.Status -> getString(R.string.problem_status, server.label, problem.code)
                Problem.Certificate -> getString(R.string.problem_certificate, server.label)
                is Problem.Moved -> getString(R.string.problem_moved, server, problem.to)
            }
            notice(
                problem, getString(R.string.problem_title), text,
                R.string.retry to {
                    main.removeCallbacks(retry)
                    retry.run()
                },
                R.string.change_address to { askAddress() },
                R.string.leave to ::finish,
            )
        }
        if (visible && (problem is Problem.Unreachable || problem is Problem.Status)) {
            main.removeCallbacks(retry)
            main.postDelayed(retry, RETRY_MS)
        }
    }

    override fun onPageCrashed() {
        val at = page?.lastUrl
        closePage()
        // In the background the system takes a page's memory as it needs it: no fault of the page's.
        if (!visible) {
            reopenAt = at ?: settings.server?.toString()
            return
        }
        val now = SystemClock.elapsedRealtime()
        crashes = crashes.filter { now - it < CRASHES_WITHIN_MS } + now
        when (crashes.size) {
            1 -> openServer(at)
            // Again at once: perhaps that page is what does it.
            2 -> openServer()
            else -> notice(
                "crashed", getString(R.string.problem_title), getString(R.string.problem_crashed),
                R.string.retry to {
                    crashes = emptyList()
                    closeOver()
                    openServer()
                },
                R.string.leave to ::finish,
            )
        }
    }

    override fun onWord(word: String) {
        when (word) {
            "leave" -> finish()
            "address" -> askAddress()
            "playing" -> keepOn(true)
            "idle" -> keepOn(false)
        }
    }

    private fun keepOn(on: Boolean) {
        if (on) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    override fun onFullScreen(view: View?, done: WebChromeClient.CustomViewCallback?) {
        fullScreen?.let(root::removeView)
        fullScreenDone?.onCustomViewHidden()
        fullScreen = view
        fullScreenDone = done
        if (view != null) {
            root.addView(view, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
            view.requestFocus()
        } else if (over == null) page?.requestFocus()
    }

    // The screens over it

    private fun show(what: Any, view: View, onBack: () -> Unit) {
        over?.let(root::removeView)
        over = view
        overIs = what
        onBackOver = onBack
        root.addView(view, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        // Under it the page is out of sight, and says so to itself: its previews stop.
        page?.visibility = View.INVISIBLE
    }

    private fun closeOver() {
        asking++
        over?.let {
            hideKeyboard(it)
            root.removeView(it)
        }
        over = null
        overIs = null
        page?.visibility = View.VISIBLE
        page?.requestFocus()
    }

    private fun notice(what: Any, title: String, text: String, vararg actions: Pair<Int, () -> Unit>, onBack: () -> Unit = ::finish) {
        if (over != null && overIs == what) return
        val view = layoutInflater.inflate(R.layout.notice, root, false)
        view.findViewById<TextView>(R.id.title).text = title
        view.findViewById<TextView>(R.id.text).text = text
        val row = view.findViewById<LinearLayout>(R.id.buttons)
        for ((label, act) in actions) {
            val button = Button(this, null, 0, R.style.Pill)
            button.setText(label)
            button.setOnClickListener { act() }
            row.addView(button, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { marginEnd = (12 * resources.displayMetrics.density).toInt() })
        }
        show(what, view, onBack)
        row.getChildAt(0).requestFocus()
    }

    private fun openMenu() = notice(
        "menu", getString(R.string.app_name), settings.server?.label.orEmpty(),
        R.string.stay to ::closeOver,
        R.string.reload to {
            closeOver()
            openServer()
        },
        R.string.change_address to { askAddress() },
        R.string.leave to ::finish,
        onBack = ::closeOver,
    )

    private fun askAddress() {
        main.removeCallbacks(retry)
        val before = settings.server
        val view = layoutInflater.inflate(R.layout.address, root, false)
        val field = view.findViewById<EditText>(R.id.address)
        val connect = view.findViewById<Button>(R.id.connect)
        val cancel = view.findViewById<Button>(R.id.cancel)
        val status = view.findViewById<TextView>(R.id.status)
        val back = {
            // Back to the page, asked for anew: it may have been unreachable.
            closeOver()
            page?.let { if (!it.shown) it.open(it.lastUrl) } ?: openServer()
        }
        fun say(text: String, wrong: Boolean) {
            status.text = text
            status.setTextColor(getColor(if (wrong) R.color.warning else R.color.muted))
        }
        field.setText(before?.label.orEmpty())
        field.setSelection(field.length())
        if (before == null) cancel.visibility = View.GONE
        cancel.setOnClickListener { back() }
        connect.setOnClickListener {
            hideKeyboard(field)
            when (val typed = readAddress(field.text.toString())) {
                is Typed.Bad -> {
                    asking++
                    say(getString(wrong(typed)), true)
                }
                is Typed.Ask -> {
                    val mine = ++asking
                    say(getString(R.string.address_checking, typed.origins.first().label), false)
                    thread {
                        val found = findZonTv(typed.origins)
                        main.post {
                            if (mine != asking || isDestroyed) return@post
                            when (found) {
                                is Found.Not -> say(explain(found), true)
                                is Found.ZonTv -> {
                                    settings.server = found.origin
                                    crashes = emptyList()
                                    closeOver()
                                    openServer()
                                }
                            }
                        }
                    }
                }
            }
        }
        field.setOnEditorActionListener { _, _, event ->
            // A real keyboard's Enter comes down and up: once is enough.
            if (event == null || event.action == KeyEvent.ACTION_DOWN) connect.performClick()
            true
        }
        show("address", view, if (before == null) ::finish else back)
        field.requestFocus()
    }

    private fun wrong(typed: Typed.Bad) = when (typed) {
        Typed.Bad.EMPTY -> R.string.bad_empty
        Typed.Bad.SCHEME -> R.string.bad_scheme
        Typed.Bad.LOGIN -> R.string.bad_login
        Typed.Bad.PORT -> R.string.bad_port
        Typed.Bad.HOST -> R.string.bad_host
    }

    private fun explain(found: Found.Not): String {
        val at = found.origin.label
        return when (found.why) {
            Found.Why.UNKNOWN_HOST -> getString(R.string.fail_unknown_host, found.origin.host)
            Found.Why.UNREACHABLE -> getString(R.string.fail_unreachable, at)
            Found.Why.TIMEOUT -> getString(R.string.fail_timeout, at)
            Found.Why.HTTPS -> getString(R.string.fail_https, at)
            Found.Why.CERTIFICATE -> getString(R.string.fail_certificate, at)
            Found.Why.REDIRECTS -> getString(R.string.fail_redirects, at)
            Found.Why.STATUS -> getString(R.string.fail_status, at, found.status)
            Found.Why.NOT_ZONTV -> getString(R.string.fail_not_zontv, at)
            Found.Why.JELLYFIN -> getString(R.string.fail_jellyfin)
        }
    }

    private fun hideKeyboard(view: View) {
        getSystemService(InputMethodManager::class.java)?.hideSoftInputFromWindow(view.windowToken, 0)
    }

    // The remote

    /** Back went down on the page: its release there counts, not one begun on a screen since closed. */
    private var backDown = false

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        val shown = page
        if (over != null || shown == null) return super.dispatchKeyEvent(event)
        when (event.keyCode) {
            KeyEvent.KEYCODE_BACK -> {
                if (event.action == KeyEvent.ACTION_DOWN) {
                    if (event.repeatCount == 0) backDown = true
                    else if (backDown && event.isLongPress) {
                        backDown = false
                        openMenu()
                    }
                } else if (event.action == KeyEvent.ACTION_UP && backDown) {
                    backDown = false
                    if (!event.isCanceled) back(shown)
                }
                return true
            }
            KeyEvent.KEYCODE_MENU -> {
                if (event.action == KeyEvent.ACTION_UP) openMenu()
                return true
            }
        }
        return super.dispatchKeyEvent(event)
    }

    private fun back(on: ZonTvPage) {
        if (fullScreen != null) return onFullScreen(null, null)
        // A page that hangs says nothing at all.
        val silent = Runnable { if (page === on && over == null) openMenu() }
        main.postDelayed(silent, SILENT_MS)
        on.pressBack { took ->
            main.removeCallbacks(silent)
            // Not ZonTV's TV layout (it failed to start, or is older than this app).
            if (!took && page === on && over == null) openMenu()
        }
    }

    @Deprecated("Asked for where a screen of the app's own is open; the manifest keeps it in use.")
    override fun onBackPressed() = if (over != null) onBackOver() else finish()

    // In front, behind, gone

    override fun onStart() {
        super.onStart()
        visible = true
        page?.onResume()
        reopenAt?.let {
            reopenAt = null
            openServer(it)
        }
        if (overIs is Problem.Unreachable || overIs is Problem.Status) retry.run()
    }

    override fun onResume() {
        super.onResume()
        page?.mute(false)
    }

    /** Something is over the app (Alexa listening): it plays on, silently. */
    override fun onPause() {
        page?.mute(true)
        super.onPause()
    }

    /** Out of sight: the page sees it is hidden and ends its stream at once (Player.tsx), which frees the decoder. */
    override fun onStop() {
        visible = false
        main.removeCallbacks(retry)
        keepOn(false)
        page?.onPause()
        CookieManager.getInstance().flush()
        super.onStop()
    }

    override fun onDestroy() {
        asking++
        main.removeCallbacksAndMessages(null)
        closePage()
        super.onDestroy()
    }

    private companion object {
        /** The oldest Chromium the web app runs in, in its build for older engines (apps/web/old, OLDEST there). */
        const val OLDEST_WEBVIEW = 85
        const val RETRY_MS = 8_000L
        const val SILENT_MS = 2_000L
        const val CRASHES_WITHIN_MS = 60_000L
    }
}
