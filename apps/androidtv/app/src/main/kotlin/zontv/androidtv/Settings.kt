package zontv.androidtv

import android.content.Context
import android.content.SharedPreferences

/** What the app itself keeps: the server's address. Everything else is the page's, in the web view's storage. */
class Settings(context: Context) {
    private val kept = context.getSharedPreferences("app", Context.MODE_PRIVATE)

    var server: Origin?
        get() = kept.getString("server", null)?.let(Origin::of)
        set(value) = change { putString("server", value?.toString()) }

    /** The web view version the viewer chose to try ZonTV on although it is too old. */
    var triedOld: Int
        get() = kept.getInt("triedOld", 0)
        set(value) = change { putInt("triedOld", value) }

    private fun change(what: SharedPreferences.Editor.() -> Unit) = kept.edit().apply(what).apply()
}
