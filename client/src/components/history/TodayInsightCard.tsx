import type { ReactNode } from 'react'
import { Text, View } from 'react-native'
import { fmt } from '../../lib/format'
import {
  insightSummary,
  READINESS_HIGH_PCT,
  READINESS_LOW_VEL_PCT,
  REP_LOSS_HIGH_PCT,
  SET_DROP_HIGH_PCT,
  SET_DROP_MODERATE_PCT,
  type ExerciseInsight,
} from '../../lib/insights'
import { showLoad, useSettings } from '../../lib/settings'
import { theme as t } from '../../lib/theme'
import { Card, Heading } from '../ui'

const lbl = { color: t.textMuted, fontSize: 11, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.4 } as const
const val = { color: t.text, fontFamily: t.mono, fontSize: 15 } as const
const small = { color: t.textMuted, fontSize: 11 } as const

const Col = ({ label, children }: { label: string; children: ReactNode }) => (
  <View style={{ flex: 1, gap: 2 }}>
    <Text style={lbl}>{label}</Text>
    {children}
  </View>
)

const badgeStyle = (item: ExerciseInsight) => {
  if (item.tone === 'reduce') return { color: t.danger, backgroundColor: t.dangerBg, borderColor: 'rgba(207,122,122,0.35)' }
  if (item.tone === 'caution') return { color: t.warn, backgroundColor: t.warnBg, borderColor: 'rgba(212,168,83,0.35)' }
  if (item.tone === 'push') return { color: t.accent, backgroundColor: 'rgba(90,169,163,0.12)', borderColor: 'rgba(90,169,163,0.35)' }
  const muted = item.readiness === 'no_baseline' || item.readiness === 'no_data'
  return { color: muted ? t.textMuted : t.accent, backgroundColor: t.surfaceRaised, borderColor: t.border }
}

const signed = (n: number, digits: number) => `${n > 0 ? '+' : ''}${fmt(n, digits)}`

// Summary card at the top of Today in History: readiness vs recent sessions and within-session fatigue per exercise.
export function TodayInsightCard({ insights }: { insights: ExerciseInsight[] }) {
  const settings = useSettings()
  const formatLoad = (kg: number) => `${+fmt(showLoad(settings, kg), 1)} ${settings.units}`

  return (
    <Card style={{ gap: 12 }}>
      <Heading>Today's insight</Heading>
      {insights.map((item, idx) => {
        const pill = badgeStyle(item)
        const rmColor = item.readiness === 'low' ? t.danger : item.readiness === 'high' ? t.accent : t.text
        const velColor =
          item.velPct != null && item.velPct <= READINESS_LOW_VEL_PCT
            ? t.danger
            : item.velPct != null && item.velPct >= READINESS_HIGH_PCT
              ? t.accent
              : t.text
        const setDropPct = item.setDrop?.dropPct ?? 0
        const setDropColor =
          setDropPct >= SET_DROP_HIGH_PCT ? t.danger : setDropPct >= SET_DROP_MODERATE_PCT ? t.warn : t.text
        const repLossColor = item.maxRepLossPct >= REP_LOSS_HIGH_PCT ? t.warn : t.text

        return (
          <View
            key={item.exercise}
            style={[
              { gap: 8 },
              idx > 0 && { borderTopWidth: 1, borderTopColor: t.border, paddingTop: 12 },
            ]}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <Text style={{ color: t.text, fontWeight: '600', fontSize: 16, flexShrink: 1 }}>{item.exercise}</Text>
              <View
                style={{
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  borderRadius: t.radius,
                  borderWidth: 1,
                  backgroundColor: pill.backgroundColor,
                  borderColor: pill.borderColor,
                }}
              >
                <Text style={{ color: pill.color, fontSize: 11, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.4 }}>
                  {item.badge}
                </Text>
              </View>
            </View>

            <Text style={{ color: t.text, fontSize: 13, lineHeight: 19 }}>{insightSummary(item, formatLoad)}</Text>

            <View style={{ flexDirection: 'row', gap: 8, paddingTop: 2 }}>
              <Col label="vs Recent">
                {item.rmPct != null ? (
                  <>
                    <Text style={[val, { color: rmColor }]}>{signed(item.rmPct, 1)}%</Text>
                    <Text style={small}>vs {item.priorDays}d</Text>
                  </>
                ) : (
                  <Text style={[val, { color: t.textMuted }]}>{item.priorDays === 0 ? 'First' : '-'}</Text>
                )}
              </Col>

              {item.velDelta != null && (
                <Col label="Bar speed">
                  <Text style={[val, { color: velColor }]}>
                    {signed(item.velDelta, 2)}
                    <Text style={small}> m/s</Text>
                  </Text>
                </Col>
              )}

              <Col label="Fatigue">
                {setDropPct >= 1 ? (
                  <>
                    <Text style={[val, { color: setDropColor }]}>
                      -{Math.round(setDropPct)}%<Text style={small}> sets</Text>
                    </Text>
                    {item.maxRepLossPct >= 1 && (
                      <Text style={[small, { fontFamily: t.mono, color: item.maxRepLossPct >= REP_LOSS_HIGH_PCT ? t.warn : t.textMuted }]}>
                        {Math.round(item.maxRepLossPct)}% rep
                      </Text>
                    )}
                  </>
                ) : item.maxRepLossPct >= 1 ? (
                  <Text style={[val, { color: repLossColor }]}>
                    {Math.round(item.maxRepLossPct)}%<Text style={small}> rep</Text>
                  </Text>
                ) : (
                  <Text style={[val, { color: t.textMuted }]}>-</Text>
                )}
              </Col>
            </View>
          </View>
        )
      })}
    </Card>
  )
}
