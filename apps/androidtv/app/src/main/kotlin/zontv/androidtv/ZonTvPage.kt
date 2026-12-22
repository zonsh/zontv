package zontv.androidtv

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import android.net.http.SslError
import android.view.View
import android.webkit.CookieManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.SslErrorHandler
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import java.io.ByteArrayInputStream

/** What the page and its web view tell the app. */
interface PageEvents {
    fun onPageShown()
    fun onPageFailed(problem: Problem)

    /** The page's process is gone (out of memory, mostly), and this view with it. */
    fun onPageCrashed()

    /** A word from the page (apps/web/src/tv/androidApp.ts). */
    fun onWord(word: String)
    fun onFullScreen(view: View?, done: WebChromeClient.CustomViewCallback?)
}

sealed interface Problem {
    data object Unreachable : Problem
    data class Status(val code: Int) : Problem
    data object Certificate : Problem
    data class Moved(val to: String) : Problem
}

/** The web view with ZonTV in it: one server's page, and nothing else in its main frame. */
@SuppressLint("ViewConstructor")
class ZonTvPage(context: Context, private val origin: Origin, private val events: PageEvents) : WebView(context) {
    /** The page last shown, to come back to after a crash or a lost connection. */
    var lastUrl: String? = null
        private set

    /** The load under way failed. An error's number comes before the page is said to start, so only its end clears this. */
    private var failed = false

    /** Whether the page itself is there, not an error in its place. */
    var shown = false
        private set

    init {
        // Black from the start, not the white of an empty page.
        setBackgroundColor(Color.BLACK)
        isVerticalScrollBarEnabled = false
        isHorizontalScrollBarEnabled = false
        overScrollMode = OVER_SCROLL_NEVER
        isFocusable = true
        isFocusableInTouchMode = true
        setUp()
        webViewClient = Client()
        webChromeClient = Chrome()
        // For this server's pages only: a trailer's frame from elsewhere never sees it.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(this, "zontvApp", setOf(origin.toString())) { _, message, _, isMainFrame, _ ->
                if (isMainFrame) message.data?.let(events::onWord)
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setUp() {
        settings.apply {
            javaScriptEnabled = true
            // The sign-in and the settings on this device.
            domStorageEnabled = true
            // Films, episodes and previews start by themselves, with sound.
            mediaPlaybackRequiresUserGesture = false
            useWideViewPort = true
            loadWithOverviewMode = true
            // The layout is drawn for a TV: the system's text size isn't added to it.
            textZoom = 100
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            allowFileAccess = false
            allowContentAccess = false
            setGeolocationEnabled(false)
            setSupportMultipleWindows(false)
        }
        CookieManager.getInstance().setAcceptCookie(true)
    }

    /** Opens ZonTV, at the page it was left on where one is given. */
    fun open(at: String? = null) {
        failed = false
        loadUrl(origin.start(at, hdOnly))
    }

    /**
     * Back, as the page's TV layout knows it: the key alone (the web view doesn't pass Android's on).
     * `answered` hears whether the page took it.
     */
    fun pressBack(answered: (Boolean) -> Unit) = evaluateJavascript(BACK) { answered(it == "true") }

    /** Silent while something else is in front, whatever plays in it, frames from elsewhere too. */
    fun mute(silent: Boolean) {
        if (WebViewFeature.isFeatureSupported(WebViewFeature.MUTE_AUDIO)) WebViewCompat.setAudioMuted(this, silent)
    }

    private inner class Client : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val url = request.url.toString()
            // Frames in the page (a trailer) go where they like on the web, but open no other app.
            if (!request.isForMainFrame) return request.url.scheme !in setOf("https", "http", "about", "data", "blob")
            if (origin.holds(url)) return false
            // The server itself sends on elsewhere (it moved, or to https): said, not followed.
            if (!shown) fail(Problem.Moved(Origin.of(url)?.toString() ?: url))
            return true
        }

        // A form sent off elsewhere isn't asked about above: nothing of it leaves, and ZonTV comes back.
        // Called off the main thread.
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
            if (request.isForMainFrame && !origin.holds(request.url.toString())) WebResourceResponse("text/html", "utf-8", ByteArrayInputStream(ByteArray(0))) else null

        override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
            if (!origin.holds(url) && url != "about:blank") post { open(lastUrl) }
            shown = false
        }

        override fun onPageFinished(view: WebView, url: String) {
            if (failed || !origin.holds(url)) {
                failed = false
                return
            }
            shown = true
            lastUrl = url
            events.onPageShown()
        }

        override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) {
            if (shown && origin.holds(url)) lastUrl = url
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (request.isForMainFrame) fail(Problem.Unreachable)
        }

        override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: WebResourceResponse) {
            if (request.isForMainFrame) fail(Problem.Status(response.statusCode))
        }

        override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
            handler.cancel()
            if (!shown && origin.holds(error.url)) fail(Problem.Certificate)
        }

        // From Android 8; before it the page has no process of its own.
        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            events.onPageCrashed()
            return true
        }
    }

    private fun fail(problem: Problem) {
        failed = true
        events.onPageFailed(problem)
    }

    private inner class Chrome : WebChromeClient() {
        override fun onShowCustomView(view: View, callback: CustomViewCallback) = events.onFullScreen(view, callback)

        override fun onHideCustomView() = events.onFullScreen(null, null)

        // No grey play button over a video that is about to start.
        override fun getDefaultVideoPoster(): Bitmap = Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888)
    }

    private companion object {
        /** `dispatchEvent` says false where a listener prevented the default: the TV layout does for every Back. */
        const val BACK = "(function(){" +
            "var at=document.activeElement||document.body;" +
            "return !!at&&!at.dispatchEvent(new KeyboardEvent('keydown',{key:'GoBack',code:'BrowserBack',bubbles:true,cancelable:true}))" +
            "})()"
    }
}
