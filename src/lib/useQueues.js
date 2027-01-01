import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from './api.js'
import { useApp } from '../App.jsx'

export const INBOX = { id: 'inbox', name: 'Inbox' }
export const nowPos = () => Date.now() / 1000
const byPos = (a, b) => (a.position ?? 0) - (b.position ?? 0)

// Your queues, and which one each inbox row is in. Waiting and Money are built in: they follow a row's bucket,
// so anything that only knows about buckets (like the Chrome extension) still files things correctly.
export function useQueues() {
  const { notify } = useApp()
  const [state, setState] = useState({ ready: false, loaded: false, queues: [], groups: [], groupsReady: false })

  const reload = useCallback(() => api.listQueues()
    .then((r) => setState({ groupsReady: false, ...r, loaded: true, queues: [...r.queues].sort(byPos), groups: [...(r.groups || [])].sort(byPos) }))
    .catch((e) => { setState((s) => ({ ...s, loaded: true })); notify(e.message) }), [notify])
  useEffect(() => { reload() }, [reload])

  const set = (fn) => setState((s) => ({ ...s, queues: fn(s.queues).sort(byPos) }))
  const attempt = useCallback(async (job) => {
    try { return await job() } catch (e) { notify(e.message); reload(); return null }
  }, [notify, reload])

  const add = (q) => attempt(async () => { const r = await api.addQueue(q); set((l) => [...l, r]); return r })
  // A group only holds its own organisation's queues, so one that changes organisation leaves it.
  const update = (id, change) => {
    const g = 'org_id' in change && state.groups.find((x) => x.id === state.queues.find((q) => q.id === id)?.group_id)
    const patch = g && g.org_id !== change.org_id ? { group_id: null, ...change } : change
    set((l) => l.map((q) => (q.id === id ? { ...q, ...patch } : q))); return attempt(() => api.updateQueue(id, patch))
  }
  const remove = (id) => attempt(async () => { await api.deleteQueue(id); set((l) => l.filter((q) => q.id !== id)); return true })

  const setGroups = (fn) => setState((s) => ({ ...s, groups: fn(s.groups).sort(byPos) }))
  const addGroup = (g) => attempt(async () => { const r = await api.addGroup(g); setGroups((l) => [...l, r]); return r })
  const updateGroup = (id, patch) => { setGroups((l) => l.map((g) => (g.id === id ? { ...g, ...patch } : g))); return attempt(() => api.updateGroup(id, patch)) }
  const removeGroup = (id) => attempt(async () => {
    await api.deleteGroup(id)
    setGroups((l) => l.filter((g) => g.id !== id)); set((l) => l.map((q) => (q.group_id === id ? { ...q, group_id: null } : q)))
    return true
  })

  const find = useMemo(() => {
    const ids = new Map(state.queues.map((q) => [q.id, q]))
    const buckets = new Map(state.queues.filter((q) => q.bucket).map((q) => [q.bucket, q]))
    return (row) => (ids.get(row.queue_id) || buckets.get(row.bucket) || INBOX).id
  }, [state.queues])

  // What to save on a row to put it in a queue.
  const fieldsFor = (q) => ({ bucket: q.bucket || 'attention', ...(state.ready ? { queue_id: q.id === 'inbox' || q.bucket ? null : q.id } : {}) })

  return { ...state, reload, add, update, remove, addGroup, updateGroup, removeGroup, find, fieldsFor }
}

// The rows waiting in one queue, in order. The inbox shows the newest first; queues are worked from the oldest.
export function rowsIn(rows, queues, id, done = false) {
  const dir = id === 'inbox' ? -1 : 1
  const at = (r) => r.position ?? new Date(r.created_at).getTime() / 1000
  const list = rows.filter((r) => !!r.done === done && queues.find(r) === id)
  return done ? list.sort((a, b) => b.updated_at.localeCompare(a.updated_at)) : list.sort((a, b) => (at(a) - at(b)) * dir)
}
