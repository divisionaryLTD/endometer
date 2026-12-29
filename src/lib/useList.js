import { useCallback, useEffect, useState } from 'react'
import { api } from './api.js'
import { useApp } from '../App.jsx'

// Loads one table for the current organisation (or all), with add/update/remove that keep the list in step.
export function useList(table) {
  const { notify } = useApp()
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')

  const reload = useCallback(() => api.list(table).then(setRows).catch((e) => setError(e.message)), [table])
  useEffect(() => { reload() }, [reload])

  const add = useCallback(async (row) => {
    try { const r = await api.add(table, row); setRows((l) => [r, ...(l || [])]); return r }
    catch (e) { notify(e.message); throw e }
  }, [table, notify])
  const update = useCallback(async (id, patch) => {
    setRows((l) => l.map((r) => (r.id === id ? { ...r, ...patch } : r)))
    try { const r = await api.update(table, id, patch); setRows((l) => l.map((x) => (x.id === id ? r : x))); return r }
    catch (e) { notify(e.message); reload() }
  }, [table, notify, reload])
  const remove = useCallback(async (id) => {
    setRows((l) => l.filter((r) => r.id !== id))
    try { await api.remove(table, id); return true } catch (e) { notify(e.message); reload() }
  }, [table, notify, reload])

  return { rows, error, notify, add, update, remove, reload }
}
