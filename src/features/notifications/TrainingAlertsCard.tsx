import { useMutation, useQuery } from 'convex/react'
import { api } from '../../../convex/_generated/api'
import { GlassCard } from '../../components/GlassCard'
import { SettingRow } from './SettingRow'

// Account-wide, unlike the push switch: these also decide what reaches the
// in-app inbox, so they show whether or not this device gets push.
export function TrainingAlertsCard() {
  const settings = useQuery(api.trainingAlerts.getSettings)
  const setSettings = useMutation(api.trainingAlerts.setSettings)
  if (!settings) return null

  return (
    <GlassCard sx={{ mt: 2, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      <SettingRow
        title="Tell friends when I'm training"
        hint="Sent when you complete your first set. At most once every 3 hours."
        checked={settings.share}
        onChange={(share) => void setSettings({ share })}
      />
      <SettingRow
        title="Tell me when friends are training"
        hint="Appears in your notifications, and on this device if they're on."
        checked={settings.receive}
        onChange={(receive) => void setSettings({ receive })}
      />
    </GlassCard>
  )
}
