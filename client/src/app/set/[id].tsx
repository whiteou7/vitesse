import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useMemo, useState } from 'react'
import { Platform, ScrollView, Text, View } from 'react-native'
import { deleteSet, deleteVideo, renderedUrl, renderSet, videoUrl } from '../../services/api'
import { saveOriginal, saveRendered, shareRendered } from '../../services/gallery'
import { addPending, pendingUri, removePending, uploadPending, useUploadState } from '../../services/uploads'
import { confirm, notify } from '../../lib/confirm'
import { setEstimate } from '../../lib/estimates'
import { best, fullReps, velocityAt, velocityTrace } from '../../lib/metrics'
import { showLoad, useSettings } from '../../lib/settings'
import { theme as t } from '../../lib/theme'
import { AddVideo } from '../../components/media/AddVideo'
import { OverlayVideoCard, type Layout } from '../../components/set/OverlayVideoCard'
import { RepTable } from '../../components/set/RepTable'
import { SetDetailsCard } from '../../components/set/SetDetailsCard'
import { SetStatsCard } from '../../components/set/SetStatsCard'
import { SetVideo } from '../../components/set/SetVideo'
import { SyncCard } from '../../components/set/SyncCard'
import { UploadCard } from '../../components/set/UploadCard'
import { Button, ErrorCard } from '../../components/ui'
import { useBusy } from '../../hooks/useBusy'
import { useSet } from '../../hooks/useSet'
import { useSetPlayer } from '../../hooks/useSetPlayer'
import { useSyncOffset } from '../../hooks/useSyncOffset'

export default function SetScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const settings = useSettings()
  const upload = useUploadState(id)
  const { set, all, error, fail, refresh, save, running } = useSet(id)
  const { offset, setOffset, nudge } = useSyncOffset((next) => save({ offset: next }))
  const { busy, setBusy, run } = useBusy(fail)
  const [load, setLoad] = useState('')
  const [rpe, setRpe] = useState('')
  const [local, setLocal] = useState<string | null>(null)
  const [rendered, setRendered] = useState(false)
  const [layout, setLayout] = useState<Layout>('panel')
  const [note, setNote] = useState('') // how a picked video was lined up, or a save result
  const [percent, setPercent] = useState<number | null>(null)

  useEffect(() => {
    refresh().then((s) => {
      if (!s) return
      setOffset(s.offset ?? 0)
      setLoad(s.load_kg != null ? String(+showLoad(settings, s.load_kg).toFixed(1)) : '')
      setRpe(s.rpe != null ? String(s.rpe) : '')
    })
    Promise.resolve(pendingUri(id)).then((u) => setLocal(u ?? null)) // may be sync or async
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps
  // Once the upload is done the server has the video.
  useEffect(() => {
    if (upload.state === 'none') {
      setLocal(null)
      refresh()
    }
  }, [upload.state]) // eslint-disable-line react-hooks/exhaustive-deps

  const hasVideo = !!local || !!set?.has_video
  const source = rendered ? renderedUrl(id) : local ?? (set?.has_video ? videoUrl(id, set.video) : null)
  // sample time + offset = time in the untrimmed video. The server's copy is cut to the reps and starts at
  // trim_start of it; the phone's own copy is untrimmed; the render has the offset baked in.
  const shift = rendered ? 0 : local ? offset : offset - (set?.trim_start ?? 0)
  const { player, sampleTime, seek } = useSetPlayer(source, shift, !settings.videoSound)

  const trace = useMemo(() => velocityTrace(set?.samples ?? []), [set?.samples])
  if (!set) return <View style={{ flex: 1, padding: 16 }}>{error ? <ErrorCard message={error} onRetry={refresh} /> : null}</View>

  const reps = fullReps(set)
  const top = best(reps)
  const { rpe: est, rm } = setEstimate(settings, id, set, all)
  const live = set.reps.findIndex((r) => sampleTime >= r.start && sampleTime <= r.end)
  const hasRender = set.has_render || set.render_state === 'done'
  const toggle = (i: number) => {
    const ex = set.excluded ?? []
    save({ excluded: ex.includes(i) ? ex.filter((x) => x !== i) : [...ex, i] })
  }
  const said = (msg: string) => {
    if (msg) Platform.OS === 'web' ? setNote(msg) : notify(msg)
  }
  const plain = layout === 'none' && set.has_video ? videoUrl(id, set.video) : undefined
  // How far the video download got, shown on the save and share buttons; null before the first bytes.
  const progressed = (f: number) => setPercent(Math.min(99, Math.round(f * 100)))
  const withPercent = (fn: () => Promise<void>) => async () => {
    setPercent(null)
    try {
      await fn()
    } finally {
      setPercent(null)
    }
  }
  const gallery = run('gallery', withPercent(async () => said(await saveRendered(id, plain, progressed))))
  const share = run('share', withPercent(async () => said(await shareRendered(id, plain, progressed))))
  const original = run('original', async () => said(await saveOriginal!(id)))
  const render = run('render', async () => {
    if (layout === 'none') return
    await renderSet(id, load ? `${load} ${settings.units}` : '', layout)
    await refresh()
  })
  const remove = () =>
    confirm('Delete this set?', 'The set and its video are removed from the server.', 'Delete', async () => {
      setBusy('delete')
      try {
        await deleteSet(id)
        if (router.canGoBack()) router.back()
        else router.replace('/history') // opened from a link or a reload, with nothing to go back to
      } catch (e) {
        notify('Could not delete the set', e instanceof Error ? e.message : String(e)) // the error card is off screen up top
      }
      setBusy('')
    })
  const unvideo = () =>
    confirm(
      'Remove the video?',
      local && !set.has_video
        ? 'The upload stops and the copy on this phone is deleted. A video you picked from the gallery stays in the gallery.'
        : 'The video and its render are removed from the server. The set and its data stay. A video you picked from the gallery stays in the gallery.',
      'Remove',
      run('unvideo', async () => {
        removePending(id)
        setLocal(null)
        setRendered(false)
        setNote('')
        if (set.has_video) await deleteVideo(id)
        await refresh()
      }),
    )
  // A video from the phone's own camera. start: where it begins in server time, null when it has no usable time.
  const attach = (uri: string, start: number | null, why: string) =>
    run('attach', async () => {
      await addPending(id, uri, true) // a copy: the original stays in the gallery
      setLocal(pendingUri(id) ?? null)
      setNote(why)
      const off = start == null ? null : Math.round((set.start - start) * 10) / 10 // the video's timestamp lines it up; nudge to fine-tune
      const lined = off != null && Math.abs(off) <= 600
      if (lined) setOffset(off)
      await save({ rotate: 0, ...(lined ? { offset: off } : {}) }) // a camera app's video is already the right way up
      uploadPending(id, () => {})
    })()
  const aspect = set.video_size && !local ? set.video_size[0] / set.video_size[1] : 9 / 16 // portrait until the server has measured it

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 16 }}>
      {error ? <ErrorCard message={error} /> : null}

      {hasVideo && (
        <SetVideo
          player={player}
          aspect={aspect}
          velocity={velocityAt(trace, sampleTime)}
          live={live}
          sound={settings.videoSound}
          onSound={(videoSound) => settings.update({ videoSound })}
        />
      )}
      {upload.state !== 'none' && <UploadCard upload={upload} onRetry={() => uploadPending(id, () => {})} />}

      {!hasVideo && upload.state === 'none' && <AddVideo set={set} busy={busy === 'attach'} onAttach={attach} onError={fail} />}
      {hasVideo && saveOriginal && <Button title="Save video to Photos" variant="secondary" busy={busy === 'original'} onPress={original} />}
      {!!note && <Text style={{ color: t.textMuted, fontSize: 12 }}>{note}</Text>}

      <SetStatsCard set={set} reps={reps} top={top} est={est} rm={rm} trace={trace} playhead={hasVideo ? sampleTime : undefined} onSeek={hasVideo ? (at) => seek(at, false) : undefined} />
      <RepTable set={set} top={top} onSeek={seek} onToggle={toggle} />
      {hasVideo && <SyncCard offset={offset} onNudge={nudge} removing={busy === 'unvideo'} onRemove={unvideo} />}
      <SetDetailsCard set={set} load={load} rpe={rpe} onLoad={setLoad} onRpe={setRpe} save={save} />

      {set.has_video && (
        <OverlayVideoCard
          failed={!!set.render_state?.startsWith('failed')}
          running={running}
          hasRender={hasRender}
          layout={layout}
          onLayout={setLayout}
          rendered={rendered}
          onToggleRendered={() => setRendered(!rendered)}
          busy={busy}
          percent={percent}
          onRender={render}
          onGallery={gallery}
          onShare={share}
        />
      )}

      <Button title="Delete set" variant="danger" busy={busy === 'delete'} onPress={remove} />
    </ScrollView>
  )
}
