import { app, BrowserWindow, ipcMain, Menu, Notification, screen, session, shell, WebContentsView, type IpcMainEvent, type IpcMainInvokeEvent, type MenuItemConstructorOptions, type Session, type WebContents } from 'electron'
import { mkdirSync } from 'node:fs'
import { basename, join } from 'node:path'
import { freeName } from './files.ts'
import { keyDoes, type Does } from './keys.ts'
import { COVER_ASKS, PAGE_SAYS, type Cover, type CoverAsks, type PageSays } from './messages.ts'
import { findServer, holds, originLabel, originText, problemOf, type Found, type Origin, type Problem } from './server.ts'
import { nextZoom, place, read, SMALLEST, write, type Settings } from './settings.ts'
import type { Words } from './words.ts'

const GROUND = '#010101'
const INK = '#f6f6f4'
const CLEAR = '#00000000'
/** As tall as the web app's header, so the window's buttons are in line with what stands in it. */
const HEADER = 68
const RETRY_MS = 8000
const FADE_MS = 260
/** What the page may ask the system for; everything else is refused without a question. */
// 'local-network': films over the home network from the server at home (docs/at-home.md), by its older name too.
const MAY = new Set(['fullscreen', 'clipboard-sanitized-write', 'screen-wake-lock', 'local-network', 'local-network-access'])

const SAFE = { sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false } as const

/**
 * The app's one window: dark from its first frame, the server's page in all of it, up under the
 * window's own buttons, and over the page the cover (cover/), which is there whenever the page
 * isn't: on the first start, while it loads, and when it can't be had.
 */
export class MainWindow {
  private readonly t: Words
  private readonly file = join(app.getPath('userData'), 'settings.json')
  private readonly kept: Settings
  private readonly window: BrowserWindow
  private readonly cover: WebContentsView
  /** What stands in for the page; nothing while the page itself is there. */
  private instead: Cover | undefined
  private asking = false
  private showing: Cover = { at: 'loading' }
  private coverReady = false
  private coverOn = false
  private timer: NodeJS.Timeout | undefined
  private saving: NodeJS.Timeout | undefined
  private fading: NodeJS.Timeout | undefined
  /** When the page's process died, lately: one that keeps dying isn't loaded for ever. */
  private crashes: number[] = []

  constructor(t: Words) {
    this.t = t
    this.kept = read(this.file)
    const main = screen.getPrimaryDisplay()
    const at = place(this.kept.window, [main, ...screen.getAllDisplays().filter((d) => d.id !== main.id)].map((d) => d.workArea))

    this.window = new BrowserWindow({
      ...at,
      minWidth: SMALLEST.width,
      minHeight: SMALLEST.height,
      show: false,
      title: 'ZonTV',
      icon: process.platform === 'linux' ? join(__dirname, 'icon.png') : undefined,
      backgroundColor: GROUND,
      titleBarStyle: 'hidden',
      titleBarOverlay: { color: CLEAR, symbolColor: INK, height: HEADER },
      webPreferences: {
        ...SAFE,
        // Sign-ins and settings stay on the computer, as in a browser.
        partition: 'persist:zontv',
        preload: join(__dirname, 'page-bridge.cjs'),
        // The trailers, the previews and the next episode start with their sound.
        autoplayPolicy: 'no-user-gesture-required',
      },
    })
    this.cover = new WebContentsView({ webPreferences: { ...SAFE, partition: 'cover', preload: join(__dirname, 'cover-bridge.cjs') } })
    this.cover.setBackgroundColor(CLEAR)

    this.guardSession(this.page.session)
    this.watchWindow()
    this.watchPage()
    this.watchCover()
    for (const contents of [this.page, this.cover.webContents]) {
      contents.on('before-input-event', (event, input) => {
        const does = keyDoes({ ...input, control: input.control, meta: input.meta })
        if (!does) return
        event.preventDefault()
        this.does(does)
      })
    }

    void this.cover.webContents.loadURL('zontv://app/cover.html')
    if (this.kept.server) this.load()
    else this.stand({ at: 'welcome' })
  }

  private get page(): WebContents {
    return this.window.webContents
  }

  front() {
    if (this.window.isMinimized()) this.window.restore()
    this.window.show()
    this.window.focus()
  }

  /** Where the server is chosen, over whatever is there. The first start asks for it anyway. */
  settings() {
    if (!this.kept.server) return
    this.asking = true
    this.draw()
  }

  // The page

  private load(url?: string) {
    const { server } = this.kept
    if (!server) return
    clearTimeout(this.timer)
    this.stand({ at: 'loading' })
    // What comes of it is heard in watchPage.
    this.page.loadURL(url && holds(server, url) ? url : `${originText(server)}/`).catch(() => undefined)
  }

  /** The page can't be had: said, and tried again every few seconds, or at once by the button. */
  private failed(problem: Problem) {
    const { server } = this.kept
    if (!server) return
    this.showButtons(true)
    this.stand({ at: 'failed', problem, server: originLabel(server) })
    clearTimeout(this.timer)
    const again = async () => {
      // Asked beside the page, so the notice stays still until there is something to show.
      const found = await this.find(originText(server))
      if (this.instead?.at !== 'failed' || this.kept.server !== server) return
      if ('server' in found) this.load(this.page.getURL())
      else this.timer = setTimeout(again, RETRY_MS)
    }
    this.timer = setTimeout(again, RETRY_MS)
  }

  private find(typed: string): Promise<Found> {
    // Without the page's cookies, and with Chromium's own network: its proxy, its certificates.
    return findServer(typed, ((url: string, options: RequestInit) => session.fromPartition('cover').fetch(url, options)) as typeof fetch)
  }

  private watchPage() {
    const { page } = this
    page.setUserAgent(app.userAgentFallback)

    ipcMain.on('page:says', (event: IpcMainEvent, says: unknown) => {
      if (event.senderFrame !== page.mainFrame || !PAGE_SAYS.includes(says as string)) return
      switch (says as PageSays) {
        case 'painted':
          if (this.instead?.at === 'loading') this.reveal()
          return
        case 'controlsHidden':
          return this.showButtons(false)
        case 'controlsShown':
          return this.showButtons(true)
      }
    })

    // The window itself stays on the server; a frame in the page (a trailer) goes where it likes.
    const stay = (event: { preventDefault: () => void; url: string; isMainFrame: boolean }) => {
      if (!event.isMainFrame) return
      if (this.kept.server && holds(this.kept.server, event.url)) return
      event.preventDefault()
      openOutside(event.url)
    }
    page.on('will-navigate', stay)
    page.on('will-redirect', stay)
    // A link that asks for a window of its own: Jellyfin's pages, a film's page elsewhere.
    page.setWindowOpenHandler(({ url }) => {
      openOutside(url)
      return { action: 'deny' }
    })

    page.on('did-navigate', (_, __, status) => {
      page.send('page:whole', this.window.isFullScreen())
      this.showButtons(true)
      page.setZoomFactor(this.kept.zoom)
      // The server, or a proxy before it, is there without ZonTV behind it.
      if (status >= 500) this.failed({ is: 'status', code: status })
    })
    page.on('did-finish-load', () => {
      // The page says when it has painted; should it never, it is shown as it is.
      if (this.instead?.at !== 'loading') return
      this.timer = setTimeout(() => this.instead?.at === 'loading' && this.reveal(), 4000)
    })
    page.on('did-fail-load', (_, code, name, __, isMainFrame) => {
      // -3: given up for another page, or turned into a download. No failure.
      if (isMainFrame && code !== -3) this.failed(problemOf(name, this.kept.server?.host ?? ''))
    })
    page.on('render-process-gone', (_, { reason }) => {
      if (reason === 'clean-exit') return
      this.showButtons(true)
      this.crashes = [...this.crashes.filter((at) => Date.now() - at < 60_000), Date.now()]
      if (this.crashes.length <= 3) return this.load(page.getURL())
      this.crashes = []
      this.stand({ at: 'crashed' })
    })
    // The page may ask whether to leave, but a closed window is closed.
    page.on('will-prevent-unload', (event) => event.preventDefault())
    page.on('context-menu', (_, { isEditable, selectionText, editFlags, x, y }) => {
      const { menu } = this.t
      const edit: MenuItemConstructorOptions[] = isEditable
        ? [
            { label: menu.undo, enabled: editFlags.canUndo, click: () => page.undo() },
            { label: menu.redo, enabled: editFlags.canRedo, click: () => page.redo() },
            { type: 'separator' },
            { label: menu.cut, enabled: editFlags.canCut, click: () => page.cut() },
            { label: menu.copy, enabled: editFlags.canCopy, click: () => page.copy() },
            { label: menu.paste, enabled: editFlags.canPaste, click: () => page.paste() },
            { label: menu.selectAll, enabled: editFlags.canSelectAll, click: () => page.selectAll() },
          ]
        : selectionText.trim()
          ? [{ label: menu.copy, click: () => page.copy() }]
          : []
      const key = (label: string, does: Does, accelerator: string, enabled = true): MenuItemConstructorOptions => ({ label, enabled, accelerator, registerAccelerator: false, click: () => this.does(does) })
      const window: MenuItemConstructorOptions[] = [
        key(menu.back, 'back', 'Alt+Left', page.navigationHistory.canGoBack()),
        key(menu.forward, 'forward', 'Alt+Right', page.navigationHistory.canGoForward()),
        key(menu.reload, 'reload', 'Ctrl+R'),
        { type: 'separator' },
        key(this.window.isFullScreen() ? menu.leaveFullScreen : menu.enterFullScreen, 'fullScreen', 'F11'),
        key(menu.zoomIn, 'zoomIn', 'Ctrl+Plus', nextZoom(this.kept.zoom, true) !== this.kept.zoom),
        key(menu.zoomOut, 'zoomOut', 'Ctrl+-', nextZoom(this.kept.zoom, false) !== this.kept.zoom),
        key(menu.zoomReset, 'zoomReset', 'Ctrl+0', this.kept.zoom !== 1),
        { type: 'separator' },
        key(menu.settings, 'settings', 'Ctrl+,'),
      ]
      Menu.buildFromTemplate(edit.length ? edit : window).popup({ window: this.window, x, y })
    })
  }

  private guardSession(of: Session) {
    of.setPermissionRequestHandler((_, asked, answer) => answer(MAY.has(asked)))
    of.setPermissionCheckHandler((_, asked) => MAY.has(asked))
    of.setDevicePermissionHandler(() => false)
    of.on('will-download', (_, item) => {
      const folder = app.getPath('downloads')
      mkdirSync(folder, { recursive: true })
      const file = freeName(item.getFilename(), folder)
      item.setSavePath(file)
      item.once('done', (__, how) => {
        if (how === 'cancelled' || !Notification.isSupported()) return
        const saved = how === 'completed'
        const notice = new Notification({ title: 'ZonTV', body: (saved ? this.t.saved : this.t.notSaved)(basename(file)) })
        if (saved) notice.on('click', () => shell.showItemInFolder(file))
        notice.show()
      })
    })
  }

  private does(what: Does) {
    const { page } = this
    const history = page.navigationHistory
    switch (what) {
      case 'reload':
      case 'reloadAll':
        if (this.instead) return this.instead.at === 'welcome' ? undefined : this.load(page.getURL())
        return what === 'reload' ? page.reload() : page.reloadIgnoringCache()
      case 'back':
        return history.canGoBack() ? history.goBack() : undefined
      case 'forward':
        return history.canGoForward() ? history.goForward() : undefined
      case 'home':
        return this.load()
      case 'zoomIn':
      case 'zoomOut':
        return this.zoom(nextZoom(this.kept.zoom, what === 'zoomIn'))
      case 'zoomReset':
        return this.zoom(1)
      case 'fullScreen':
        return this.window.setFullScreen(!this.window.isFullScreen())
      case 'settings':
        return this.settings()
      case 'quit':
        return this.window.close()
    }
  }

  private zoom(factor: number) {
    this.kept.zoom = factor
    this.page.setZoomFactor(factor)
    this.save()
  }

  // The cover

  private watchCover() {
    const { webContents: cover } = this.cover
    const fromCover = (event: IpcMainEvent | IpcMainInvokeEvent) => event.senderFrame === cover.mainFrame
    cover.on('will-navigate', (event) => event.preventDefault())
    ipcMain.handle('cover:language', () => app.getLocale())
    ipcMain.on('cover:ready', (event) => {
      if (!fromCover(event)) return
      this.coverReady = true
      cover.send('cover:show', this.showing)
      // Shown once there is something dark to show: no white, no empty frame.
      setTimeout(() => this.appear(), 50)
    })
    // Should the cover itself fail, a window all the same.
    setTimeout(() => this.appear(), 3000)
    ipcMain.handle('cover:find', async (event, typed: unknown): Promise<Found> => {
      if (!fromCover(event) || typeof typed !== 'string') return { problem: { is: 'address', why: 'EMPTY' } }
      const found = await this.find(typed.slice(0, 2000))
      if ('server' in found) this.use(found.server)
      return found
    })
    ipcMain.on('cover:ask', (event, asked: unknown) => {
      if (!fromCover(event) || !COVER_ASKS.includes(asked as string)) return
      switch (asked as CoverAsks) {
        case 'retry':
          return this.load(this.page.getURL())
        case 'change':
          return this.settings()
        case 'close':
          this.asking = false
          return this.draw()
      }
    })
  }

  private use(server: Origin) {
    const now = this.kept.server
    this.asking = false
    if (now && originText(now) === originText(server) && !this.instead) return this.draw()
    this.kept.server = server
    this.save()
    this.page.navigationHistory.clear()
    this.load()
  }

  private stand(instead: Cover) {
    this.instead = instead
    this.draw()
  }

  private reveal() {
    this.instead = undefined
    this.draw()
  }

  /** The cover as things stand: the question for a server, else what is there instead of the page, else gone. */
  private draw() {
    const { server } = this.kept
    const cover: Cover | undefined = this.asking && server ? { at: 'settings', server: originLabel(server), bare: !!this.instead } : this.instead
    this.showing = cover ?? { at: 'gone' }
    if (this.coverReady) this.cover.webContents.send('cover:show', this.showing)
    clearTimeout(this.fading)
    if (cover) {
      if (!this.coverOn) {
        this.window.contentView.addChildView(this.cover)
        this.fit()
      }
      this.coverOn = true
      if (cover.at !== 'loading' && this.window.isFocused()) this.cover.webContents.focus()
    } else if (this.coverOn) {
      this.fading = setTimeout(() => {
        this.window.contentView.removeChildView(this.cover)
        this.coverOn = false
        if (this.window.isFocused()) this.page.focus()
      }, FADE_MS)
    }
  }

  // The window

  private fit() {
    const [width = 0, height = 0] = this.window.getContentSize()
    this.cover.setBounds({ x: 0, y: 0, width, height })
  }

  private appear() {
    if (this.window.isDestroyed() || this.window.isVisible() || this.window.isMinimized()) return
    if (this.kept.window?.maximized) this.window.maximize()
    this.window.show()
    ;(this.coverOn && this.showing.at !== 'loading' ? this.cover.webContents : this.page).focus()
  }

  /** The window's buttons go with the player's, so nothing is left over the film. */
  private showButtons(shown: boolean) {
    this.window.setTitleBarOverlay({ color: CLEAR, symbolColor: shown ? INK : CLEAR, height: HEADER })
  }

  private watchWindow() {
    const { window } = this
    const later = () => {
      this.fit()
      clearTimeout(this.saving)
      this.saving = setTimeout(() => this.save(), 500)
    }
    window.on('resize', later)
    window.on('move', later)
    window.on('enter-full-screen', () => this.page.send('page:whole', true))
    window.on('leave-full-screen', () => this.page.send('page:whole', false))
    window.on('close', () => this.save())
    window.on('closed', () => {
      clearTimeout(this.saving)
      clearTimeout(this.timer)
      clearTimeout(this.fading)
    })
    // The page's own title would follow it into the taskbar: the app is ZonTV wherever it is.
    window.on('page-title-updated', (event) => event.preventDefault())
    // A mouse's or keyboard's back and forward keys, which Windows sends to the window.
    window.on('app-command', (_, command) => {
      if (command === 'browser-backward') this.does('back')
      if (command === 'browser-forward') this.does('forward')
    })
  }

  private save() {
    if (this.window.isDestroyed()) return
    clearTimeout(this.saving)
    // Its size as a window, not as the whole screen.
    if (!this.window.isFullScreen()) this.kept.window = { ...this.window.getNormalBounds(), maximized: this.window.isMaximized() }
    const { server, zoom, window } = this.kept
    try {
      write(this.file, { server: server && originText(server), zoom, window })
    } catch {
      // A full or read-only disk: the app goes on with what it knows.
    }
  }
}

/** Another site, or mail: the browser's and the mail program's. No other kind of link opens anything, whatever the page says. */
function openOutside(url: string) {
  if (/^(https?|mailto):/i.test(url)) void shell.openExternal(url).catch(() => undefined)
}
