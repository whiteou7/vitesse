import { useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { listSets, type SetSummary } from '../services/api'

// Every set on the server (newest first), fetched again each time the screen comes into view.
export function useSets() {
  const [sets, setSets] = useState<SetSummary[]>([])
  const [error, setError] = useState('')
  const [refreshing, setRefreshing] = useState(false)

  const reload = useCallback(async () => {
    setRefreshing(true)
    try {
      setSets(await listSets())
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
    setRefreshing(false)
  }, [])
  useFocusEffect(useCallback(() => void reload(), [reload]))

  return { sets, error, refreshing, reload }
}
