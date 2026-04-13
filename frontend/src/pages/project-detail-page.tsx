import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Plus } from 'lucide-react'
import { toast } from 'sonner'

import {
  ApiError,
  createTask,
  getProject,
  listTasks,
  listUsers,
  updateTask,
} from '@/lib/api'
import type { ProjectDetail, Task, TaskStatus, User } from '@/lib/types'
import { useAuth } from '@/lib/use-auth'
import { TaskDialog, type TaskFormValues } from '@/components/task-dialog'
import { TaskKanban } from '@/components/task-kanban'
import { Button } from '@/components/ui/button'
import { SelectNative } from '@/components/ui/select-native'
import { Skeleton } from '@/components/ui/skeleton'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'

export function ProjectDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { token } = useAuth()
  const [project, setProject] = useState<ProjectDetail | null>(null)
  const [users, setUsers] = useState<User[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<string>('')
  const [assigneeFilter, setAssigneeFilter] = useState<string>('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<Task | null>(null)
  const [defaultStatus, setDefaultStatus] = useState<TaskStatus>('todo')

  const load = useCallback(async () => {
    if (!token || !id) return
    setLoading(true)
    setError(null)
    try {
      const [p, u] = await Promise.all([
        getProject(token, id),
        listUsers(token),
      ])
      setProject(p)
      setUsers(u.users)
      setTasks(p.tasks)
    } catch (e) {
      setError(
        e instanceof ApiError
          ? e.body.error
          : 'Could not load project. Is the API running?',
      )
      setProject(null)
    } finally {
      setLoading(false)
    }
  }, [token, id])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!token || !id || !project) return
    let cancelled = false
    ;(async () => {
      if (!statusFilter && !assigneeFilter) {
        setTasks(project.tasks)
        return
      }
      try {
        if (assigneeFilter === 'unassigned') {
          const res = await listTasks(token, id, {
            status: statusFilter || undefined,
          })
          const filtered = res.tasks.filter((t) => !t.assignee_id)
          if (!cancelled) setTasks(filtered)
          return
        }
        const res = await listTasks(token, id, {
          status: statusFilter || undefined,
          assignee: assigneeFilter || undefined,
        })
        if (!cancelled) setTasks(res.tasks)
      } catch (e) {
        if (!cancelled) {
          toast.error(
            e instanceof ApiError ? e.body.error : 'Failed to filter tasks',
          )
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [statusFilter, assigneeFilter, token, id, project])

  const hasFilters = Boolean(statusFilter || assigneeFilter)

  const snapshot = useMemo(() => tasks.map((t) => ({ ...t })), [tasks])

  const handleStatusChange = useCallback(
    async (taskId: string, status: TaskStatus) => {
      if (!token) return
      const previous = snapshot.find((t) => t.id === taskId)
      if (!previous || previous.status === status) return

      const optimistic: Task = {
        ...previous,
        status,
        updated_at: new Date().toISOString(),
      }
      setTasks((prev) => prev.map((t) => (t.id === taskId ? optimistic : t)))

      try {
        const updated = await updateTask(token, taskId, { status })
        setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)))
        setProject((p) =>
          p
            ? {
                ...p,
                tasks: p.tasks.map((t) =>
                  t.id === taskId ? updated : t,
                ),
              }
            : p,
        )
      } catch (e) {
        setTasks((prev) =>
          prev.map((t) => (t.id === taskId ? previous : t)),
        )
        toast.error(
          e instanceof ApiError
            ? e.body.error
            : 'Could not update status — reverted',
        )
      }
    },
    [token, snapshot],
  )

  async function submitTask(values: TaskFormValues) {
    if (!token || !id) return
    const payload = {
      title: values.title,
      description: values.description || undefined,
      priority: values.priority,
      assignee_id: values.assignee_id ? values.assignee_id : null,
      due_date: values.due_date ? values.due_date : null,
    }
    try {
      if (editing) {
        const updated = await updateTask(token, editing.id, {
          ...payload,
          status: values.status,
        })
        setTasks((prev) =>
          prev.map((t) => (t.id === updated.id ? updated : t)),
        )
        setProject((p) =>
          p
            ? {
                ...p,
                tasks: p.tasks.map((t) =>
                  t.id === updated.id ? updated : t,
                ),
              }
            : p,
        )
        toast.success('Task updated')
      } else {
        const created = await createTask(token, id, {
          ...payload,
          status: values.status,
        })
        if (hasFilters) {
          const match =
            (!statusFilter || created.status === statusFilter) &&
            (!assigneeFilter ||
              (assigneeFilter === 'unassigned'
                ? !created.assignee_id
                : created.assignee_id === assigneeFilter))
          if (match) {
            setTasks((prev) => [...prev, created])
          }
        } else {
          setTasks((prev) => [...prev, created])
        }
        setProject((p) =>
          p ? { ...p, tasks: [...p.tasks, created] } : p,
        )
        toast.success('Task created')
      }
      setDialogOpen(false)
      setEditing(null)
    } catch (e) {
      toast.error(
        e instanceof ApiError ? e.body.error : 'Could not save task',
      )
    }
  }

  function openCreate(status?: TaskStatus) {
    setEditing(null)
    setDefaultStatus(status ?? 'todo')
    setDialogOpen(true)
  }

  function openEdit(t: Task) {
    setEditing(t)
    setDialogOpen(true)
  }

  if (!id) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Missing project</AlertTitle>
        <AlertDescription>Invalid URL.</AlertDescription>
      </Alert>
    )
  }

  if (loading && !project) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-10 w-full max-w-xl" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  if (error || !project) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" asChild>
          <Link to="/">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to projects
          </Link>
        </Button>
        <Alert variant="destructive">
          <AlertTitle>Project unavailable</AlertTitle>
          <AlertDescription>
            {error ?? 'Not found or you do not have access.'}
          </AlertDescription>
        </Alert>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-2">
          <Button variant="ghost" className="-ml-2 w-fit px-2" asChild>
            <Link to="/">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Projects
            </Link>
          </Button>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {project.name}
          </h1>
          <p className="text-sm text-muted-foreground">
            {project.description?.trim()
              ? project.description
              : 'No description'}
          </p>
        </div>
        <Button className="w-full sm:w-auto" onClick={() => openCreate()}>
          <Plus className="h-4 w-4" />
          Add task
        </Button>
      </div>

      <div className="flex flex-col gap-3 rounded-lg border bg-card p-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="grid w-full gap-3 sm:max-w-xl sm:grid-cols-2">
          <div className="grid gap-2">
            <span className="text-sm font-medium">Status</span>
            <SelectNative
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All statuses</option>
              <option value="todo">To do</option>
              <option value="in_progress">In progress</option>
              <option value="done">Done</option>
            </SelectNative>
          </div>
          <div className="grid gap-2">
            <span className="text-sm font-medium">Assignee</span>
            <SelectNative
              value={assigneeFilter}
              onChange={(e) => setAssigneeFilter(e.target.value)}
            >
              <option value="">Everyone</option>
              <option value="unassigned">Unassigned</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </SelectNative>
          </div>
        </div>
        {hasFilters ? (
          <Badge variant="secondary">Filters active — board shows matches</Badge>
        ) : (
          <span className="text-sm text-muted-foreground">
            Drag cards between columns to update status (optimistic).
          </span>
        )}
      </div>

      <TaskKanban
        tasks={tasks}
        users={users}
        onStatusChange={handleStatusChange}
        onOpenTask={openEdit}
      />

      <TaskDialog
        open={dialogOpen}
        onOpenChange={(o) => {
          setDialogOpen(o)
          if (!o) setEditing(null)
        }}
        mode={editing ? 'edit' : 'create'}
        users={users}
        initial={editing}
        defaultStatus={defaultStatus}
        onSubmit={submitTask}
      />
    </div>
  )
}
