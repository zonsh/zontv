import { app, Menu, nativeTheme, net, protocol, session } from 'electron'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { MainWindow } from './window.ts'
import { words } from './words.ts'

const APP_ID = 'sh.zon.tv.desktop'
/** Another start of the app, asked to show where the server is chosen: from its icon's own menu. */
const SETTINGS = '--server-settings'

app.setName('ZonTV')
// Everything in Chromium's sandbox. The one exception is an AppImage where Linux gives a program no
// way to make one (README.md): it starts itself with this switch, and would not start otherwise.
if (!app.commandLine.hasSwitch('no-sandbox')) app.enableSandbox()
app.setAppUserModelId(APP_ID)
// On Linux the menus are GTK's, which reads its theme from here as it starts (and no program opened
// from here later should: it is taken away again below).
const gtkTheme = process.env.GTK_THEME
if (process.platform === 'linux') process.env.GTK_THEME = 'Adwaita:dark'
// Nothing over the page but what is needed; the keys are in keys.ts, the rest under a right click.
Menu.setApplicationMenu(null)
// Chromium's own name with this app's after it: what the page plays is Chromium's, and so is how.
app.userAgentFallback = `${app.userAgentFallback.replace(/ (?!Chrome|Safari|AppleWebKit|Mozilla)[^\s/()]+\/[\d.]+(?= )/g, '')} ZonTVDesktop/${app.getVersion()}`
// Scrollbars over the page rather than beside it, and only while it scrolls, as on the Mac: a bar of
// their own would run up under the window's buttons. On Windows whoever has set "Always show scrollbars"
// keeps them; Linux has no such setting to go by.
app.commandLine.appendSwitch('enable-features', process.platform === 'win32' ? 'OverlayScrollbar' : 'OverlayScrollbar:mode/overlay')

/** The app's own screens are at an address of their own, which no web page can open. */
protocol.registerSchemesAsPrivileged([{ scheme: 'zontv', privileges: { standard: true, secure: true } }])

let window: MainWindow | undefined

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', (_, args) => {
    window?.front()
    if (args.includes(SETTINGS)) window?.settings()
  })
  app.on('window-all-closed', () => app.quit())
  // Whatever page comes to be, it embeds no other and opens no window by itself.
  app.on('web-contents-created', (_, contents) => {
    contents.on('will-attach-webview', (event) => event.preventDefault())
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  })
  void app.whenReady().then(() => {
    if (gtkTheme === undefined) delete process.env.GTK_THEME
    else process.env.GTK_THEME = gtkTheme
    const cover = join(__dirname, 'cover')
    session.fromPartition('cover').protocol.handle('zontv', (request) => {
      const { host, pathname } = new URL(request.url)
      // Its own files by name, nothing by path.
      if (host !== 'app' || !/^\/[\w-]+\.\w+$/.test(pathname)) return new Response(null, { status: 404 })
      return net.fetch(pathToFileURL(join(cover, pathname)).href)
    })
    const t = words(app.getLocale())
    if (process.platform === 'win32') {
      app.setUserTasks([{ program: process.execPath, arguments: SETTINGS, title: t.menu.settings, description: '', iconPath: process.execPath, iconIndex: 0 }])
    }
    // Not before: asked for its theme at the very start, Windows' part of Chromium settles on the
    // scrollbars before it has heard of the ones above.
    nativeTheme.themeSource = 'dark'
    window = new MainWindow(t)
    if (process.argv.includes(SETTINGS)) window.settings()
  })
}
