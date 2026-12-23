import { SubtitlePlaybackMode as SubtitleMode } from '@jellyfin/sdk/lib/generated-client/models'
import { Avatar } from '@zonsh/ui'
import { isProfileLanguage } from '@zontv/core'
import { CheckIcon, ChevronRightIcon, LogOutIcon } from 'licht-icons/react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { LANGUAGES, useLanguage, useT } from '../i18n'
import { useLanguageList } from '../lib/languages'
import { lookForHome, useAtHome } from '../lib/atHome'
import { isSubtitleSize, SUBTITLE_SCALE, SUBTITLE_SIZES, useDeviceSettings, usePreferences } from '../lib/preferences'
import { avatarUrl, saveLanguage, savePreference, useMe, useSaveConfiguration, useServerName } from '../lib/profile'
import { useSession } from '../lib/session'
import { useDocumentTitle } from '../lib/useDocumentTitle'
import { tellApp } from './androidApp'
import { boxApp } from './detect'
import { focus, focusDefault, useInitialFocus } from './spatial'

const SUBTITLE_MODES = [SubtitleMode.Default, SubtitleMode.Smart, SubtitleMode.Always, SubtitleMode.OnlyForced, SubtitleMode.None]
/** No preferred language: the title's own default track. */
const ANY = '__any'

type Option = { value: string; label: string }
type Picking = { id: string; title: string; options: Option[]; value: string; pick: (value: string) => void }

/**
 * Settings for the remote: one row per setting, its value on the right. OK on a switch flips it;
 * OK on a choice opens its list beside the rows, where Up and Down choose and OK keeps (Back
 * leaves it as it was). What the row in focus does is said under the list, the way tvOS does it.
 * The profile picture and the PIN are set on a phone or the web: there is no camera roll or
 * keypad here.
 */
export function TvSettings() {
  const t = useT()
  useDocumentTitle(t.settings.title)
  const { session, signOut } = useSession()
  const profile = useMe()
  const me = profile.data
  const config = me?.Configuration
  const server = useServerName().data ?? ''
  const name = me?.Name ?? session?.userName ?? ''
  const language = useLanguage((s) => s.language)
  const languages = useLanguageList(t.locale).data ?? []
  const saveConfiguration = useSaveConfiguration()
  const skipIntros = usePreferences((p) => p.skipIntros)
  const subtitleSize = usePreferences((p) => p.subtitleSize)
  const serverHdr = useDeviceSettings((d) => d.serverHdr)
  const setDevice = useDeviceSettings((d) => d.set)
  const place = useAtHome((s) => s.place)
  const [failed, setFailed] = useState(false)
  const attempt = (work: Promise<unknown>) => {
    setFailed(false)
    work.catch(() => setFailed(true))
  }

  const [picking, setPicking] = useState<Picking>()
  const [about, setAbout] = useState<{ id: string; title: string; text: ReactNode }>()
  const rows = useRef<HTMLDivElement>(null)
  // The list closes onto its row.
  const close = useCallback((id: string) => {
    setPicking(undefined)
    requestAnimationFrame(() => focus(rows.current?.querySelector<HTMLElement>(`[data-row="${id}"]`)))
  }, [])
  useInitialFocus(true)

  const languageOptions: Option[] = [{ value: ANY, label: t.settings.asTheTitleHasIt }, ...languages.map((l) => ({ value: l.code, label: l.name }))]
  const nameOf = (options: Option[], value: string) => options.find((o) => o.value === value)?.label ?? ''
  // Settings kept on the Jellyfin profile wait for it: made-up values could be changed and not saved.
  const known = !!config

  const choice = (id: string, title: string, description: ReactNode, options: Option[], value: string, pick: (value: string) => void, disabled = false) => (
    <Row
      id={id}
      title={title}
      value={disabled ? '' : nameOf(options, value)}
      disabled={disabled}
      onFocus={() => setAbout({ id, title, text: description })}
      onPress={() => setPicking({ id, title, options, value, pick })}
      chevron
    />
  )
  const toggle = (id: string, title: string, description: ReactNode, on: boolean, flip: (on: boolean) => void, disabled = false) => (
    <Row
      id={id}
      title={title}
      value={disabled ? '' : on ? t.tv.on : t.tv.off}
      on={disabled ? undefined : on}
      disabled={disabled}
      onFocus={() => setAbout({ id, title, text: description })}
      onPress={() => flip(!on)}
    />
  )

  return (
    <main className="absolute inset-0 flex gap-16 pt-[calc(110px+var(--tv-top))] pr-[72px] pl-(--tv-gutter)">
      <section className="flex w-[880px] shrink-0 flex-col">
        <h1 className="font-heading text-[56px] leading-tight font-normal">{t.settings.title}</h1>
        <div className="mt-8 flex items-center gap-5">
          <Avatar size="lg" name={name} src={avatarUrl(me, 160)} />
          <div className="min-w-0">
            <p className="truncate text-26 font-medium">{name}</p>
            <p className="mt-1 truncate text-17 text-muted-foreground">{t.settings.signedInOn(server)}</p>
          </div>
        </div>

        <div
          ref={rows}
          data-tv-group="column"
          data-tv-remember
          data-tv-scroll
          inert={picking ? true : undefined}
          className="-mx-4 mt-8 min-h-0 flex-1 overflow-hidden px-4 pt-2 pb-16"
        >
          <Section title={t.settings.playback}>
          {choice(
            'audio',
            t.settings.audioLanguage,
            t.settings.audioLanguageDescription,
            languageOptions,
            config?.AudioLanguagePreference || ANY,
            (code) => attempt(saveConfiguration({ AudioLanguagePreference: code === ANY ? '' : code, PlayDefaultAudioTrack: code === ANY })),
            !known,
          )}
          {choice(
            'subtitles',
            t.settings.subtitleMode,
            t.settings.subtitleModeDescription,
            SUBTITLE_MODES.map((mode) => ({ value: mode, label: t.settings.subtitleModes[mode] })),
            config?.SubtitleMode ?? SubtitleMode.Default,
            (mode) => attempt(saveConfiguration({ SubtitleMode: mode as SubtitleMode })),
            !known,
          )}
          {choice(
            'subtitleLanguage',
            t.settings.subtitleLanguage,
            t.settings.subtitleLanguageDescription,
            languageOptions,
            config?.SubtitleLanguagePreference || ANY,
            (code) => attempt(saveConfiguration({ SubtitleLanguagePreference: code === ANY ? '' : code })),
            !known,
          )}
          {choice(
            'subtitleSize',
            t.settings.subtitleSize,
            <SubtitleSample size={subtitleSize} text={t.settings.subtitlePreview} />,
            SUBTITLE_SIZES.map((size) => ({ value: size, label: t.settings.subtitleSizes[size] })),
            subtitleSize,
            (size) => isSubtitleSize(size) && attempt(savePreference('subtitleSize', size)),
          )}
          {toggle(
            'autoplay',
            t.settings.autoplay,
            t.settings.autoplayDescription,
            config?.EnableNextEpisodeAutoPlay ?? true,
            (on) => attempt(saveConfiguration({ EnableNextEpisodeAutoPlay: on })),
            !known,
          )}
          {toggle('skipIntros', t.settings.skipIntros, t.settings.skipIntrosDescription, skipIntros, (on) => attempt(savePreference('skipIntros', on)))}
          {toggle('serverHdr', t.settings.serverHdr, t.settings.serverHdrDescription, serverHdr, (on) => setDevice({ serverHdr: on }))}
          {place !== 'off' && (
            <Row
              id="atHome"
              title={t.settings.atHome}
              value={place === 'ask' ? t.settings.atHomeAllow : t.settings.atHomePlaces[place]}
              onFocus={() => setAbout({ id: 'atHome', title: t.settings.atHome, text: t.settings.atHomeDescriptions[place] })}
              onPress={place === 'ask' ? () => void lookForHome({ press: true }) : undefined}
            />
          )}
          </Section>

          <Section title={t.settings.language}>
          {choice('language', t.settings.language, t.settings.languageDescription, LANGUAGES.map((l) => ({ value: l.value, label: l.name })), language, (value) =>
            isProfileLanguage(value) && attempt(saveLanguage(value)),
          )}
          </Section>

          {boxApp && (
            <Section title={t.tv.app}>
            <Row
              id="address"
              title={t.tv.changeAddress}
              value={location.host}
              onFocus={() => setAbout({ id: 'address', title: t.tv.changeAddress, text: t.tv.changeAddressDescription })}
              onPress={() => tellApp('address')}
              chevron
            />
            </Section>
          )}

          <Section title={t.settings.account}>
          <Row id="profile" title={`${t.settings.picture} · ${t.settings.pin}`} value="" onFocus={() => setAbout({ id: 'profile', title: `${t.settings.picture} · ${t.settings.pin}`, text: t.tv.elsewhere })} />
          <Row
            id="signOut"
            title={t.nav.signOut}
            value=""
            icon={<LogOutIcon className="size-7" aria-hidden />}
            onFocus={() => setAbout({ id: 'signOut', title: t.nav.signOut, text: t.settings.signOutDescription })}
            onPress={() => signOut()}
          />
          </Section>
          <p className="mt-8 px-1 font-mono text-15 text-muted-foreground">{t.settings.build(__ZONTV_COMMIT__)}</p>
        </div>
      </section>

      {/* Beside the rows: the choices of the one being set, or what the row in focus does. */}
      <aside className="min-w-0 flex-1 pt-[225px]">
        {picking ? (
          <Choices key={picking.id} picking={picking} onDone={() => close(picking.id)} />
        ) : (
          about && (
            <div key={about.id} className="max-w-[640px] animate-[tv-fade-in_200ms_var(--ease)_both] text-24 leading-relaxed text-foreground/70">
              <h2 className="mb-5 text-36 leading-tight font-normal text-foreground">{about.title}</h2>
              {about.text}
              {failed && (
                <p role="alert" className="mt-6 text-20 text-destructive">
                  {t.settings.saveFailed}
                </p>
              )}
              {['audio', 'subtitles', 'subtitleLanguage', 'autoplay'].includes(about.id) && <p className="mt-6 text-18 text-muted-foreground">{t.settings.profileNote}</p>}
            </div>
          )
        )}
      </aside>
    </main>
  )
}

/** Settings that belong together: their name, and one sheet of glass under them, as the menu's. */
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10 first:mt-0">
      <h2 className="mb-4 px-1 text-26 text-foreground">{title}</h2>
      <div className="rounded-[28px] bg-white/[0.06] p-2 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]">{children}</div>
    </section>
  )
}

/** One setting: a button as wide as the list, its name on the left, its value on the right. */
function Row({
  id,
  title,
  value,
  on,
  icon,
  chevron,
  disabled,
  onFocus,
  onPress,
}: {
  id: string
  title: string
  value: string
  /** A switch's state, drawn as one. */
  on?: boolean
  icon?: ReactNode
  chevron?: boolean
  disabled?: boolean
  onFocus: () => void
  onPress?: () => void
}) {
  return (
    <button
      type="button"
      data-tv-focus
      data-tv-grows
      data-row={id}
      aria-disabled={disabled || !onPress ? true : undefined}
      aria-pressed={on}
      onFocus={onFocus}
      onClick={() => !disabled && onPress?.()}
      className="group flex h-[76px] w-full items-center gap-5 rounded-[20px] px-6 text-left text-24 text-foreground outline-none focus:bg-foreground focus:text-background"
    >
      {icon}
      <span className="min-w-0 flex-1 truncate font-medium">{title}</span>
      <span className="max-w-[46%] truncate text-foreground/60 group-focus:text-background/65">{value}</span>
      {on !== undefined && (
        <span
          aria-hidden
          className={`relative h-8 w-14 shrink-0 rounded-full transition-colors duration-200 ${on ? 'bg-foreground group-focus:bg-background' : 'bg-white/20 group-focus:bg-black/15'}`}
        >
          <span
            className={`absolute top-1 size-6 rounded-full shadow transition-[left,background-color] duration-200 ease-(--ease) ${on ? 'left-7 bg-background group-focus:bg-foreground' : 'left-1 bg-white group-focus:bg-white'}`}
          />
        </span>
      )}
      {chevron && <ChevronRightIcon aria-hidden className="size-6 shrink-0 opacity-50" />}
    </button>
  )
}

/** A setting's choices: Up and Down go through them, OK keeps one and goes back to the rows. */
function Choices({ picking, onDone }: { picking: Picking; onDone: () => void }) {
  const list = useRef<HTMLDivElement>(null)
  // Opened on the one chosen now.
  useEffect(() => {
    const id = requestAnimationFrame(() => list.current && focusDefault(list.current))
    return () => cancelAnimationFrame(id)
  }, [])
  return (
    <div className="flex h-full max-w-[720px] flex-col pb-16">
      <h2 className="mb-5 text-36 leading-tight font-normal text-foreground">{picking.title}</h2>
      <div
        ref={list}
        role="group"
        aria-label={picking.title}
        data-tv-scope
        data-tv-group="column"
        data-tv-scroll
        // Inside a scope the remote's Back comes as Escape (spatial.ts): it leaves the list as it was.
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return
          e.preventDefault()
          e.stopPropagation()
          onDone()
        }}
        className="min-h-0 overflow-hidden rounded-[28px] bg-white/[0.06] p-2 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]"
      >
        {picking.options.map((o) => {
          const chosen = o.value === picking.value
          return (
            <button
              key={o.value}
              type="button"
              aria-current={chosen ? 'true' : undefined}
              data-tv-focus
              data-tv-grows
              data-tv-default={chosen ? '' : undefined}
              onClick={() => {
                if (!chosen) picking.pick(o.value)
                onDone()
              }}
              className={`flex h-[68px] w-full items-center gap-4 rounded-[20px] px-6 text-left text-24 outline-none focus:bg-foreground focus:text-background ${chosen ? 'font-semibold text-foreground' : 'text-foreground/75'}`}
            >
              <span className="min-w-0 flex-1 truncate">{o.label}</span>
              {chosen && <CheckIcon aria-hidden className="size-6 shrink-0" />}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** The subtitle size, shown the way the player draws it full screen. */
function SubtitleSample({ size, text }: { size: keyof typeof SUBTITLE_SCALE; text: string }) {
  return (
    <div aria-hidden className="flex h-[240px] items-end justify-center rounded-[16px] bg-linear-to-b from-zinc-700 to-zinc-900 px-6 pb-6 ring-1 ring-white/10">
      <span className="rounded-md bg-background/80 px-3 py-1 leading-snug text-foreground" style={{ fontSize: `calc(34px * ${SUBTITLE_SCALE[size]})` }}>
        {text}
      </span>
    </div>
  )
}
