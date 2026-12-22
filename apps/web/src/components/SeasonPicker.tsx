import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { NativeSelect, NativeSelectOption, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@zonsh/ui'
import type { CSSProperties, ReactNode } from 'react'
import { useT } from '../i18n'
import { seasonName } from '../lib/format'
import { FINE_POINTER, useMediaQuery } from '../lib/useMediaQuery'
import { idOf } from '@zontv/core'

interface Props {
  seasons: BaseItemDto[]
  value: string | undefined
  onChange: (seasonId: string) => void
  /** Beside the picker, and kept on its line when the picker wraps: the season's own menu. */
  children?: ReactNode
}

/**
 * The season choice: the library's Select with a mouse, the platform's own picker on phones and
 * tablets, where the native wheel or sheet is easier to use with a finger.
 */
export function SeasonPicker(props: Props) {
  const t = useT()
  const finePointer = useMediaQuery(FINE_POINTER)

  // As wide as the longest season name, so the trigger doesn't jump between seasons, and never
  // narrower than 11rem. Where that and what sits beside it don't fit beside the heading, the two
  // wrap onto their own line (the parent wraps) rather than cutting the name off. On a phone they
  // stay beside the heading and the name gives way.
  const longest = Math.max(...props.seasons.map((s) => seasonName(s, t).length))
  const width = { '--season-w': `max(11rem, calc(${longest}ch + 4rem))` } as CSSProperties
  const fit = 'w-[min(100%,var(--season-w))] min-w-0'
  // The menu beside it is an icon button, and the 8px gap.
  const room = props.children ? 'min-w-[min(100%,calc(var(--season-w)+var(--icon-button)+0.5rem))]' : 'min-w-[min(100%,var(--season-w))]'

  return (
    <div className={`flex flex-1 items-center justify-end gap-2 ${room} max-sm:min-w-0`} style={width}>
      {finePointer ? <Custom {...props} fit={fit} /> : <Native {...props} fit={fit} />}
      {props.children}
    </div>
  )
}

function Native({ seasons, value, onChange, fit }: Props & { fit: string }) {
  const t = useT()
  return (
    <NativeSelect aria-label={t.title.season} value={value} onChange={(e) => onChange(e.target.value)} wrapperClassName={fit}>
      {seasons.map((s) => (
        <NativeSelectOption key={s.Id} value={idOf(s)}>
          {seasonName(s, t)}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  )
}

function Custom({ seasons, value, onChange, fit }: Props & { fit: string }) {
  const t = useT()
  const items = seasons.map((s) => ({ value: idOf(s), label: seasonName(s, t) }))
  return (
    <Select items={items} value={value} onValueChange={(v) => v && onChange(v as string)}>
      <SelectTrigger aria-label={t.title.season} className={fit}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {seasons.map((s) => (
          <SelectItem key={s.Id} value={idOf(s)}>
            <span className="flex w-full items-baseline justify-between gap-4">
              {seasonName(s, t)}
              {s.ChildCount != null && (
                <>
                  <span aria-hidden className="font-mono text-12 text-muted-foreground">
                    {s.ChildCount}
                  </span>
                  <span className="sr-only">, {t.title.episodeCount(s.ChildCount)}</span>
                </>
              )}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
