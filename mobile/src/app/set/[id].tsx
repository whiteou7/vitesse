import { useEvent } from 'expo'
import { File, Paths } from 'expo-file-system'
import { useLocalSearchParams, useRouter } from 'expo-router'
import * as MediaLibrary from 'expo-media-library'
import * as Gallery from 'expo-media-library/legacy'
import * as Sharing from 'expo-sharing'
import { useVideoPlayer, VideoView, type TimeUpdateEventPayload } from 'expo-video'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Pressable, ScrollView, Text, View } from 'react-native'
import { clockSkew, deleteSet, deleteVideo, getSet, getStatus, listSets, patchSet, renderedUrl, renderSet, videoUrl, type SetFields, type SetFull, type SetSummary } from '../../lib/api'
import { best, estimateRMs, estimateRpe, fullReps, lossPct, meanOf, placeVideo, rpeFit, rpeRange, rpeText, velocityAt, velocityTrace } from '../../lib/metrics'
import { mainLiftOf, showLoad, toKg, useSettings, withLifts } from '../../lib/settings'
import { theme as t } from '../../lib/theme'
import { addPending, pendingUri, removePending, uploadPending, useUploadState } from '../../lib/uploads'
import { TraceChart } from '../../components/charts'
import { Button, Card, Chip, ErrorCard, Field, fmt, Stat } from '../../components/ui'

const cell = { color: t.text, fontFamily: t.mono, fontSize: 13, flex: 1 } as const
const head = { color: t.textMuted, fontSize: 11, fontWeight: '600', textTransform: 'uppercase', flex: 1 } as const
const strike = { textDecorationLine: 'line-through' } as const
const when = (s: number) => new Date(s * 1000).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })
const clock = (d: number) => `${Math.floor(Math.round(d) / 60)}:${String(Math.round(d) % 60).padStart(2, '0')}`
const megabytes = (uri: string) => {
  try {
    return (new File(uri).size ?? 0) / 1e6
  } catch {
    return 0
  }
}

export default function SetScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const settings = useSettings()
  const upload = useUploadState(id)
  const [set, setSet] = useState<SetFull | null>(null)
  const [error, setError] = useState('')
  const [offset, setOffset] = useState(0)
  const [load, setLoad] = useState('')
  const [rpe, setRpe] = useState('')
  const [all, setAll] = useState<SetSummary[]>([])
  const [local, setLocal] = useState<string | null>(null)
  const [rendered, setRendered] = useState(false)
  const [layout, setLayout] = useState<'panel' | 'box'>('panel')
  const [busy, setBusy] = useState('')
  const [videos, setVideos] = useState<Gallery.Asset[] | null>(null) // gallery list, open while not null
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e))

  const refresh = useCallback(async () => {
    try {
      const s = await getSet(id)
      setSet(s)
      setError('')
      return s
    } catch (e) {
      fail(e)
    }
  }, [id])
  useEffect(() => {
    refresh().then((s) => {
      if (!s) return
      setOffset(s.offset ?? 0)
      setLoad(s.load_kg != null ? String(+showLoad(settings, s.load_kg).toFixed(1)) : '')
      setRpe(s.rpe != null ? String(s.rpe) : '')
    })
    listSets().then(setAll).catch(() => {})
    Promise.resolve(pendingUri(id)).then((u) => setLocal(u ?? null)) // may be sync or async
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps
  // Once the upload is done the server has the video.
  useEffect(() => {
    if (upload.state === 'none') {
      setLocal(null)
      refresh()
    }
  }, [upload.state]) // eslint-disable-line react-hooks/exhaustive-deps
  const running = set?.render_state === 'running'
  useEffect(() => {
    if (!running) return
    const i = setInterval(refresh, 2000)
    return () => clearInterval(i)
  }, [running, refresh])
  useEffect(() => () => clearTimeout(timer.current), [])

  const save = async (fields: SetFields) => {
    try {
      const s = await patchSet(id, fields)
      setSet((cur) => (cur ? { ...cur, ...s } : cur))
    } catch (e) {
      fail(e)
    }
  }
  const nudge = (d: number) => {
    const next = Math.round((offset + d) * 10) / 10
    if (Math.abs(next) > 600) return
    setOffset(next)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => save({ offset: next }), 600)
  }

  const hasVideo = !!local || !!set?.has_video
  const source = rendered ? renderedUrl(id) : local ?? (set?.has_video ? videoUrl(id, set.video) : null)
  const player = useVideoPlayer(source, (p) => {
    p.timeUpdateEventInterval = 0.1
  })
  const time = useEvent(player, 'timeUpdate', { currentTime: 0 } as TimeUpdateEventPayload).currentTime
  // sample time + offset = time in the untrimmed video. The server's copy is cut to the reps and starts at
  // trim_start of it; the phone's own copy is untrimmed; the render has the offset baked in.
  const shift = rendered ? 0 : local ? offset : offset - (set?.trim_start ?? 0)
  const sampleTime = time - shift

  const trace = useMemo(() => velocityTrace(set?.samples ?? []), [set?.samples])
  if (!set) return <View style={{ flex: 1, padding: 16 }}>{error ? <ErrorCard message={error} onRetry={refresh} /> : null}</View>

  const reps = fullReps(set)
  const top = best(reps)
  const lift = mainLiftOf(settings, set.exercise) ?? set.exercise ?? '' // a variation uses its main lift's constants
  const others = all.filter((s) => s.id !== id)
  const est = estimateRpe(reps, rpeFit(withLifts(settings, others), lift)) // the viewed set stays out of its own training data
  const rm = estimateRMs(withLifts(settings, [...others, set]), lift).find((x) => x.set.id === id)?.rm // the live set replaces its stale copy
  const learn = set.learn !== false
  const felt = +rpe.replace(',', '.')
  const live = set.reps.findIndex((r) => sampleTime >= r.start && sampleTime <= r.end)
  const hasRender = set.has_render || set.render_state === 'done'
  const seek = (start: number) => {
    player.currentTime = Math.max(start + shift, 0)
    player.play()
  }
  const toggle = (i: number) => {
    const ex = set.excluded ?? []
    save({ excluded: ex.includes(i) ? ex.filter((x) => x !== i) : [...ex, i] })
  }
  const run = (name: string, fn: () => Promise<void>) => async () => {
    setBusy(name)
    try {
      await fn()
    } catch (e) {
      fail(e)
    }
    setBusy('')
  }
  const download = async () =>
    (await File.downloadFileAsync(renderedUrl(id), new File(Paths.cache, `vbt-${id}.mp4`), { idempotent: true })).uri
  const gallery = run('gallery', async () => {
    if (!(await MediaLibrary.requestPermissionsAsync(true)).granted) throw new Error('Gallery permission denied')
    await MediaLibrary.Asset.create(await download())
    Alert.alert('Saved to gallery')
  })
  const share = run('share', async () => Sharing.shareAsync(await download()))
  const render = run('render', async () => {
    await renderSet(id, load ? `${load} ${settings.units}` : '', layout)
    await refresh()
  })
  const remove = () =>
    Alert.alert('Delete this set?', 'The set and its video are removed from the server.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setBusy('delete')
          try {
            await deleteSet(id)
            router.back()
          } catch (e) {
            Alert.alert('Could not delete the set', e instanceof Error ? e.message : String(e)) // the error card is off screen up top
          }
          setBusy('')
        },
      },
    ])
  const unvideo = () =>
    Alert.alert(
      'Remove the video?',
      local && !set.has_video
        ? 'The upload stops and the copy on this phone is deleted. A video you picked from the gallery stays in the gallery.'
        : 'The video and its render are removed from the server. The set and its data stay. A video you picked from the gallery stays in the gallery.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: run('unvideo', async () => {
            removePending(id)
            setLocal(null)
            setRendered(false)
            if (set.has_video) await deleteVideo(id)
            await refresh()
          }),
        },
      ],
    )
  // Your own recording: recent gallery videos, the ones covering this set first (then newest).
  const browse = run('browse', async () => {
    await getStatus().catch(() => {}) // measures how far the phone's clock is from the server's
    if (!(await Gallery.requestPermissionsAsync(false, ['video'])).granted) throw new Error('Gallery permission denied')
    const page = await Gallery.getAssetsAsync({ mediaType: Gallery.MediaType.video, sortBy: [[Gallery.SortBy.creationTime, false]], first: 30 })
    setVideos(page.assets)
  })
  // Place videos against the reps (10 s either side) rather than the whole set, in server time.
  const span: [number, number] = set.reps.length ? [set.start + set.reps[0].start - 10, set.start + set.reps[set.reps.length - 1].end + 10] : [set.start, set.stop ?? set.start]
  const picks = (videos ?? [])
    .map((a) => ({ a, at: placeVideo(a.creationTime / 1000 + clockSkew(), a.duration, ...span), edited: a.modificationTime / 1000 - a.creationTime / 1000 > a.duration + 60 }))
    .sort((x, y) => +(y.at.covered > 0) - +(x.at.covered > 0))
  const attach = (a: Gallery.Asset, start: number) =>
    run('attach', async () => {
      await addPending(id, a.uri, true) // a copy: the original stays in the gallery
      setLocal(pendingUri(id) ?? null)
      setVideos(null)
      const off = Math.round((set.start - start) * 10) / 10 // the video's timestamp lines it up; nudge to fine-tune
      if (Math.abs(off) <= 600) {
        setOffset(off)
        await save({ offset: off })
      }
      uploadPending(id, () => {})
    })()
  const aspect = set.video_size && !local ? set.video_size[0] / set.video_size[1] : 9 / 16 // portrait until the server has measured it

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 16 }}>
      {error ? <ErrorCard message={error} /> : null}

      {hasVideo && (
        <View style={{ aspectRatio: aspect, maxHeight: 420, width: '100%', alignSelf: 'center', backgroundColor: '#000', borderRadius: t.radius, overflow: 'hidden' }}>
          <VideoView player={player} nativeControls contentFit="contain" style={{ flex: 1 }} />
          <View pointerEvents="none" style={{ position: 'absolute', top: 8, left: 8, right: 8, flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: t.accent, fontFamily: t.mono, fontSize: 28, fontWeight: '700' }}>{fmt(Math.max(velocityAt(trace, sampleTime), 0))} m/s</Text>
            {live >= 0 && <Text style={{ color: t.text, fontFamily: t.mono, fontSize: 28, fontWeight: '700' }}>#{live + 1}</Text>}
          </View>
        </View>
      )}

      {upload.state !== 'none' && (
        <Card style={{ gap: 8 }}>
          <Text style={{ color: upload.state === 'failed' ? t.danger : t.text }}>
            {upload.state === 'uploading'
              ? `Uploading video ${Math.round(upload.progress * 100)}%`
              : upload.state === 'failed'
                ? `The video didn't upload. Check your connection and try again.${upload.error ? ` (${upload.error})` : ''}`
                : 'Video waiting to upload'}
          </Text>
          {upload.state !== 'uploading' && <Button title="Retry upload" variant="secondary" onPress={() => uploadPending(id, () => {})} />}
        </Card>
      )}

      {!hasVideo && upload.state === 'none' && (
        <Button
          title={videos ? 'Close gallery' : 'Add video from gallery'}
          variant="secondary"
          busy={busy === 'browse' || busy === 'attach'}
          onPress={videos ? () => setVideos(null) : browse}
        />
      )}
      {videos && (
        <Card style={{ padding: 0 }}>
          {picks.length === 0 && <Text style={{ color: t.textMuted, padding: 12 }}>No videos in your gallery.</Text>}
          {picks.map(({ a, at, edited }, i) => {
            const mb = megabytes(a.uri)
            return (
              <Pressable
                key={a.id}
                accessibilityRole="button"
                onPress={() => attach(a, at.start)}
                style={{ minHeight: 48, paddingHorizontal: 12, paddingVertical: 8, gap: 2, borderTopWidth: i ? 1 : 0, borderTopColor: t.border }}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={{ color: t.text, fontFamily: t.mono }}>{when(at.start)} · {clock(a.duration)}</Text>
                  {at.covered > 0 && <Text style={{ color: t.accent, fontSize: 12, fontWeight: '600' }}>Matches this set</Text>}
                </View>
                <Text style={{ color: edited ? t.danger : t.textMuted, fontSize: 12 }}>
                  {a.filename} · {fmt(mb, 0)} MB{edited ? ' · edited copy, the original lines up better' : ''}
                </Text>
              </Pressable>
            )
          })}
        </Card>
      )}

      <Card style={{ gap: 12 }}>
        <Text style={{ color: t.textMuted, fontFamily: t.mono }}>Recorded {when(set.start)}</Text>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Stat label="Reps" value={reps.length} />
          <Stat label="Fastest" value={fmt(top)} unit="m/s" />
          <Stat label="Avg" value={fmt(meanOf(reps))} unit="m/s" />
          <Stat label="Drop %" value={fmt(lossPct(reps), 0)} />
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Stat label="Est. RPE" value={rpeText(est)} />
          <Stat label="Est. 1RM" value={rm == null ? '-' : fmt(showLoad(settings, rm), 1)} unit={rm == null ? undefined : settings.units} />
        </View>
        <TraceChart samples={trace} reps={set.reps} excluded={set.excluded} playhead={hasVideo ? sampleTime : undefined} />
      </Card>

      <Card style={{ padding: 0 }}>
        <View style={{ flexDirection: 'row', padding: 12 }}>
          {['#', 'Avg', 'Peak', 'Range cm', 'Time s', 'Drop %'].map((h) => <Text key={h} style={head}>{h}</Text>)}
        </View>
        {set.reps.length === 0 && <Text style={{ color: t.textMuted, padding: 12 }}>No reps found in this set.</Text>}
        {set.reps.length > 0 && <Text style={{ color: t.textMuted, fontSize: 12, paddingHorizontal: 12, paddingBottom: 8 }}>Tap a rep to jump to it in the video. Long press to leave it out.</Text>}
        {set.reps.map((r, i) => {
          const out = !!set.excluded?.includes(i)
          return (
            <Pressable
              key={i}
              accessibilityHint="Tap to seek, long press to exclude or include"
              onPress={() => seek(r.start)}
              onLongPress={() => toggle(i)}
              style={{ flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: 12, borderTopWidth: 1, borderTopColor: t.border, opacity: r.partial || out ? 0.5 : 1 }}
            >
              <Text style={[cell, out && strike]}>{i + 1}</Text>
              <Text style={[cell, { color: t.accent }, out && strike]}>{fmt(r.mean_velocity)}</Text>
              <Text style={[cell, out && strike]}>{fmt(r.peak_velocity)}</Text>
              <Text style={[cell, out && strike]}>
                {fmt(r.rom * 100, 0)}
                {r.partial ? ' short' : ''}
              </Text>
              <Text style={[cell, { color: t.textMuted }]}>{fmt(r.end - r.start, 1)}</Text>
              <Text style={[cell, { color: t.textMuted }]}>{top > 0 ? fmt(((top - r.mean_velocity) / top) * 100, 0) : '-'}</Text>
            </Pressable>
          )
        })}
      </Card>

      {hasVideo && (
        <Card style={{ gap: 8 }}>
          <Text style={{ color: t.textMuted, fontSize: 12, fontWeight: '600', textTransform: 'uppercase' }}>Line up video</Text>
          <Text style={{ color: t.textMuted, fontSize: 12 }}>If the speed numbers run ahead of or behind the movement, shift the video.</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Button title="-1" variant="secondary" onPress={() => nudge(-1)} />
            <Button title="-0.1" variant="secondary" onPress={() => nudge(-0.1)} />
            <Text style={{ color: t.text, fontFamily: t.mono, flex: 1, textAlign: 'center' }}>{offset.toFixed(1)} s</Text>
            <Button title="+0.1" variant="secondary" onPress={() => nudge(0.1)} />
            <Button title="+1" variant="secondary" onPress={() => nudge(1)} />
          </View>
          {set.has_video && !local && <Text style={{ color: t.textMuted, fontSize: 12 }}>The saved video is trimmed to your reps, with 10 s either side.</Text>}
          <Button title="Remove video" variant="secondary" busy={busy === 'unvideo'} onPress={unvideo} />
        </Card>
      )}

      <Card style={{ gap: 12 }}>
        <Field label="Lift" defaultValue={set.exercise ?? ''} maxLength={40} onEndEditing={(e) => save({ exercise: e.nativeEvent.text })} />
        <Field
          label={`Load (${settings.units})`}
          value={load}
          keyboardType="decimal-pad"
          onChangeText={setLoad}
          onEndEditing={() => save({ load_kg: load && !isNaN(+load) ? toKg(settings, +load) : null })}
        />
        <Field
          label={`RPE felt${rpe && felt >= 1 && felt <= 10 ? ` (${rpeRange(felt)})` : ' (how hard it felt, 1-10)'}`}
          value={rpe}
          keyboardType="decimal-pad"
          onChangeText={setRpe}
          onEndEditing={() => save({ rpe: rpe.trim() && !isNaN(felt) ? felt : null })}
        />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ color: t.textMuted, flex: 1 }}>
            {learn
              ? `Helps personalise your ${lift} estimates. Turn off for a bad or unusual set.`
              : `Not used for your ${lift} estimates.`}
          </Text>
          <Chip label={learn ? 'Learning on' : 'Learning off'} selected={learn} onPress={() => save({ learn: !learn })} />
        </View>
        <Field label="Notes" defaultValue={set.notes ?? ''} maxLength={500} multiline onEndEditing={(e) => save({ notes: e.nativeEvent.text })} />
      </Card>

      {set.has_video && (
        <Card style={{ gap: 12 }}>
          <Text style={{ color: t.text, fontSize: 16, fontWeight: '600' }}>Speed overlay video</Text>
          {set.render_state?.startsWith('failed') && <Text style={{ color: t.danger }}>Making the video failed. Try again.</Text>}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title="Side panel" variant={layout === 'panel' ? 'primary' : 'secondary'} style={{ flex: 1 }} onPress={() => setLayout('panel')} />
            <Button title="Corner box" variant={layout === 'box' ? 'primary' : 'secondary'} style={{ flex: 1 }} onPress={() => setLayout('box')} />
          </View>
          <Button title={running ? 'Making video...' : hasRender ? 'Make again' : 'Make overlay video'} busy={running || busy === 'render'} onPress={render} />
          {hasRender && !running && (
            <>
              <Button title={rendered ? 'Play original' : 'Play overlay video'} variant="secondary" onPress={() => setRendered(!rendered)} />
              <Button title="Save to gallery" variant="secondary" busy={busy === 'gallery'} onPress={gallery} />
              <Button title="Share" variant="secondary" busy={busy === 'share'} onPress={share} />
            </>
          )}
        </Card>
      )}

      <Button title="Delete set" variant="danger" busy={busy === 'delete'} onPress={remove} />
    </ScrollView>
  )
}
