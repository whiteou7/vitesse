import { useRouter } from 'expo-router'
import type { ReactNode } from 'react'
import { Pressable, Text, View } from 'react-native'
import type { SetSummary } from '../../services/api'
import { useUploadState } from '../../services/uploads'
import type { Estimate } from '../../lib/estimates'
import { fmt } from '../../lib/format'
import { fullReps, rpeRange } from '../../lib/metrics'
import { showLoad, useSettings } from '../../lib/settings'
import { theme as t } from '../../lib/theme'
import { Card } from '../ui'

const lbl = { color: t.textMuted, fontSize: 11, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.4 } as const
const val = { color: t.text, fontFamily: t.mono, fontSize: 15 } as const
const small = { color: t.textMuted, fontSize: 11 } as const

const Col = ({ label, flex = 1, children }: { label: string; flex?: number; children: ReactNode }) => (
  <View style={{ flex, gap: 2 }}>
    <Text style={lbl}>{label}</Text>
    {children}
  </View>
)

// One set in the history: lift, load and reps, upload state, last rep speed, RPE and estimated 1RM. Opens the set.
export function SetRow({ set, est }: { set: SetSummary; est?: Estimate }) {
  const router = useRouter()
  const settings = useSettings()
  const { state } = useUploadState(set.id)
  const reps = fullReps(set)
  const mark = state === 'none' ? (set.has_video ? 'video' : '') : state === 'failed' ? 'upload failed' : 'uploading video'
  const last = reps[reps.length - 1]
  const guess = est?.rpe ? (est.rpe.rpe <= 5 ? '≤5' : rpeRange(est.rpe.rpe)) : null // the ± band stays on the set screen
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push(`/set/${set.id}`)} style={{ minHeight: 48 }}>
      <Card style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Text style={{ color: t.text, fontWeight: '600', fontSize: 16 }}>
            {set.exercise || 'Set'}
            <Text style={{ color: t.textMuted, fontWeight: '400' }}>
              {'  '}
              {set.load_kg != null ? `${+fmt(showLoad(settings, set.load_kg), 1)} ${settings.units} × ${reps.length}` : `${reps.length} reps`}
            </Text>
          </Text>
          {!!mark && <Text style={{ color: state === 'failed' ? t.danger : t.textMuted, fontSize: 12 }}>{mark}</Text>}
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Col label="Last rep avg">
            <Text style={val}>{last ? fmt(last.mean_velocity) : '-'}<Text style={small}> m/s</Text></Text>
          </Col>
          <Col label="RPE" flex={1.2}>
            {set.rpe != null ? (
              <>
                <Text style={[val, { color: t.accent }]}>{rpeRange(set.rpe)}</Text>
                {guess && <Text style={[small, { fontFamily: t.mono }]}>est {guess}</Text>}
              </>
            ) : (
              <Text style={[val, { color: t.textMuted }]}>{guess ?? '-'}{guess && <Text style={small}> est</Text>}</Text>
            )}
          </Col>
          <Col label="Est. 1RM">
            <Text style={val}>
              {est?.rm != null ? fmt(showLoad(settings, est.rm), 0) : '-'}
              {est?.rm != null && <Text style={small}> {settings.units}</Text>}
            </Text>
          </Col>
        </View>
      </Card>
    </Pressable>
  )
}
