import { useT } from '../../i18n'
import { reencodesVideo } from '@zontv/core'
import { reasonWord } from '../../lib/format'
import { useAtHome } from '../../lib/atHome'
import type { PlaybackSource } from '../../lib/playback'
import { type PlayerSetup } from '../../lib/versions'

/** For an admin: how this title reaches this device, from the file to the stream. */
export function PlaybackDetails({ source, version }: { source: PlaybackSource; version?: PlayerSetup['versions'][number] }) {
  const t = useT()
  const place = useAtHome((s) => s.place)
  const streams = source.mediaSource.MediaStreams ?? []
  const picture = streams.find((s) => s.Type === 'Video')
  const asked = new URL(source.url, location.href).searchParams.get('AudioStreamIndex')
  const sound = streams.find((s) => s.Type === 'Audio' && String(s.Index) === asked) ?? streams.find((s) => s.Type === 'Audio')
  const method =
    source.method === 'Transcode' ? (reencodesVideo(source.transcodeReasons) ? t.server.transcode : t.server.remux) : t.server.direct
  const reasons = source.transcodeReasons.map((r) => reasonWord(r, t))
  const rows: [string, string][] = [
    [t.player.infoMethod, [method, reasons.join(', ')].filter(Boolean).join(' · ')],
    [
      t.player.infoFile,
      [
        source.mediaSource.Container,
        picture && [picture.Codec, picture.Width && picture.Height && `${picture.Width}×${picture.Height}`].filter(Boolean).join(' '),
        sound && [sound.Codec, sound.Channels && `${sound.Channels} ch`].filter(Boolean).join(' '),
      ]
        .filter(Boolean)
        .join(' · '),
    ],
    [t.player.infoStream, [version?.quality, version?.qualityDetail, place !== 'off' && t.settings.atHomePlaces[place]].filter(Boolean).join(' · ')],
  ]
  return (
    <div className="pointer-events-none flex size-full items-start justify-end p-6 pt-20">
      <dl className="grid max-w-md grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-item material-menu p-4 text-13">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="font-mono text-12 text-muted-foreground uppercase">{label}</dt>
            <dd className="text-foreground">{value || '—'}</dd>
          </div>
        ))}
        <dd className="col-span-2 mt-2 font-mono text-11 text-muted-foreground">{t.player.infoClose}</dd>
      </dl>
    </div>
  )
}
