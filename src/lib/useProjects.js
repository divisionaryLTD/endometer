import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from './api.js'
import { useApp } from '../App.jsx'

const quiet = () => {} // failures are already shown as a toast

// Projects are items with the type "project". Anything in the inbox or a queue can be linked to one, or to none.
// `items` and `inbox` are the page's own lists, so everything on the page stays in step.
export function useProjects(items, inbox) {
  const { notify } = useApp()
  const [ready, setReady] = useState(null) // null = still checking
  useEffect(() => { api.projectsReady().then(setReady).catch((e) => { setReady(false); notify(e.message) }) }, [notify])

  const all = useMemo(() => (items.rows || []).filter((i) => i.type === 'project').sort((a, b) => a.title.localeCompare(b.title)), [items.rows])
  const open = useMemo(() => all.filter((p) => p.status !== 'done'), [all]) // the ones you can pick
  const byId = useCallback((id) => (id && all.find((p) => p.id === id)) || null, [all])
  const tasksOf = (id) => (inbox.rows || []).filter((r) => r.project_id === id)

  // Resolves to the new project, or null if it couldn't be added.
  const create = (title, org_id) => items.add({ title, org_id, type: 'project', status: 'backlog' }).catch(() => null)
  const setStatus = (id, status) => items.update(id, { status })

  function link(row, project) {
    const before = row.project_id || null, id = project?.id || null
    if (before === id) return
    inbox.update(row.id, { project_id: id })
    notify(project ? `Added to ${project.title}` : `Removed from ${byId(before)?.title || 'its project'}`, () => inbox.update(row.id, { project_id: before }))
  }

  // Ticks a task off. If it was the last one open in its project, offers to mark the project done too.
  function finish(row) {
    inbox.update(row.id, { done: true })
    const p = byId(row.project_id)
    const last = p && p.status !== 'done' && !tasksOf(p.id).some((r) => !r.done && r.id !== row.id)
    notify(last ? `That was the last task in ${p.title}` : 'Marked as done', () => inbox.update(row.id, { done: false }),
      last ? { label: 'Mark project done', run: () => setStatus(p.id, 'done') } : null)
  }

  // Deleting a project keeps its tasks. Undo brings it back with the same ones linked.
  async function remove(p) {
    const ids = tasksOf(p.id).map((r) => r.id)
    if (!(await items.remove(p.id))) return false
    if (ids.length) await inbox.reload()
    notify(ids.length ? 'Project deleted. Its tasks are still in their queues.' : 'Project deleted', async () => {
      const again = await items.add(p).catch(quiet)
      if (again) await Promise.all(ids.map((id) => inbox.update(id, { project_id: again.id })))
    })
    return true
  }

  return { ready: !!ready, checked: ready !== null, all, open, byId, tasksOf, create, setStatus, link, finish, remove }
}
