import { useCallback, useEffect, useState } from 'react'
import { getSet, listSets, patchSet, type SetFields, type SetFull, type SetSummary } from '../services/api'

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

// One set from the server, kept fresh while its overlay video renders, with the rest of the history (`all`)
// for its estimates. save() patches fields and merges the server's reply.
export function useSet(id: string) {
  const [set, setSet] = useState<SetFull | null>(null)
  const [all, setAll] = useState<SetSummary[]>([])
  const [error, setError] = useState('')
  const fail = useCallback((e: unknown) => setError(message(e)), [])

  const refresh = useCallback(async () => {
    try {
      const s = await getSet(id)
      setSet(s)
      setError('')
      return s
    } catch (e) {
      fail(e)
    }
  }, [id, fail])

  useEffect(() => {
    listSets().then(setAll).catch(() => {})
  }, [id])

  const running = set?.render_state === 'running'
  useEffect(() => {
    if (!running) return
    const i = setInterval(refresh, 2000)
    return () => clearInterval(i)
  }, [running, refresh])

  const save = async (fields: SetFields) => {
    try {
      const s = await patchSet(id, fields)
      setSet((cur) => (cur ? { ...cur, ...s } : cur))
    } catch (e) {
      fail(e)
    }
  }

  return { set, all, error, fail, refresh, save, running }
}
