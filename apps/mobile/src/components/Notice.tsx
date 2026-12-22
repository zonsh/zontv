import { Icon, type IconName } from '@zonsh/ui-native'
import type { ReactNode } from 'react'
import { View } from 'react-native'
import { useAnnounce } from '../lib/useAnnounce'
import { colors } from '../theme'
import { Txt } from './Txt'

/** What a page says where it has nothing to show, in its middle; said to a screen reader too, as focus is elsewhere. */
export function Notice({ icon, title, hint, top = 0, children }: { icon: IconName; title: string; hint?: string; top?: number; children?: ReactNode }) {
  useAnnounce([title, hint].filter(Boolean).join('. '))
  return (
    <View style={{ alignItems: 'center', alignSelf: 'center', gap: 12, paddingTop: top, paddingHorizontal: 32, maxWidth: 460 }}>
      <Icon name={icon} size={34} color={colors.muted} />
      <Txt variant="heading" style={{ textAlign: 'center', marginTop: 6 }}>
        {title}
      </Txt>
      {!!hint && (
        <Txt color={colors.soft} style={{ textAlign: 'center' }}>
          {hint}
        </Txt>
      )}
      {children}
    </View>
  )
}
