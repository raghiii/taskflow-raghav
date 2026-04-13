import { useMemo, useState } from 'react'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { GripVertical } from 'lucide-react'

import type { Task, TaskStatus, User } from '@/lib/types'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { priorityLabel } from '@/lib/task-i18n'

const COLUMNS: { id: TaskStatus; title: string }[] = [
  { id: 'todo', title: 'To do' },
  { id: 'in_progress', title: 'In progress' },
  { id: 'done', title: 'Done' },
]

function Column({
  id,
  title,
  children,
}: {
  id: TaskStatus
  title: string
  children: React.ReactNode
}) {
  const { setNodeRef, isOver } = useDroppable({ id })
  return (
    <div className="flex min-h-[280px] min-w-0 flex-1 flex-col rounded-lg border bg-muted/30">
      <div className="border-b px-3 py-2 text-sm font-semibold">{title}</div>
      <div
        ref={setNodeRef}
        className={cn(
          'flex flex-1 flex-col gap-2 p-2',
          isOver && 'ring-2 ring-primary/40 ring-inset',
        )}
      >
        {children}
      </div>
    </div>
  )
}

function DraggableTask({
  task,
  userMap,
  onOpen,
}: {
  task: Task
  userMap: Map<string, string>
  onOpen: (t: Task) => void
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({ id: task.id })

  const style = transform
    ? {
        transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
      }
    : undefined

  return (
    <div ref={setNodeRef} style={style}>
      <Card
        className={cn(
          'cursor-grab shadow-sm active:cursor-grabbing',
          isDragging && 'opacity-40',
        )}
      >
        <CardContent className="p-3">
        <div className="flex gap-2">
          <button
            type="button"
            className="mt-0.5 text-muted-foreground hover:text-foreground"
            aria-label="Drag handle"
            {...attributes}
            {...listeners}
          >
            <GripVertical className="h-4 w-4" />
          </button>
          <button
            type="button"
            className="min-w-0 flex-1 text-left"
            onClick={() => onOpen(task)}
          >
            <div className="font-medium leading-snug">{task.title}</div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Badge variant="secondary">{priorityLabel(task.priority)}</Badge>
              {task.assignee_id ? (
                <Badge variant="outline" className="max-w-full truncate">
                  {userMap.get(task.assignee_id) ?? 'Assignee'}
                </Badge>
              ) : (
                <Badge variant="outline">Unassigned</Badge>
              )}
              {task.due_date ? (
                <Badge variant="outline">Due {task.due_date}</Badge>
              ) : null}
            </div>
          </button>
        </div>
      </CardContent>
      </Card>
    </div>
  )
}

type Props = {
  tasks: Task[]
  users: User[]
  onStatusChange: (taskId: string, status: TaskStatus) => void
  onOpenTask: (task: Task) => void
}

export function TaskKanban({
  tasks,
  users,
  onStatusChange,
  onOpenTask,
}: Props) {
  const userMap = useMemo(() => {
    const m = new Map<string, string>()
    for (const u of users) m.set(u.id, u.name)
    return m
  }, [users])

  const grouped = useMemo(() => {
    const g: Record<TaskStatus, Task[]> = {
      todo: [],
      in_progress: [],
      done: [],
    }
    for (const t of tasks) {
      g[t.status].push(t)
    }
    return g
  }, [tasks])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  )

  const [activeId, setActiveId] = useState<string | null>(null)

  function onDragStart(e: DragStartEvent) {
    setActiveId(String(e.active.id))
  }

  function resolveStatus(overId: string): TaskStatus | null {
    if (overId === 'todo' || overId === 'in_progress' || overId === 'done') {
      return overId
    }
    const t = tasks.find((x) => x.id === overId)
    return t ? t.status : null
  }

  function onDragEnd(e: DragEndEvent) {
    setActiveId(null)
    const over = e.over
    if (!over) return
    const taskId = String(e.active.id)
    const status = resolveStatus(String(over.id))
    if (!status) return
    const t = tasks.find((x) => x.id === taskId)
    if (t && t.status !== status) onStatusChange(taskId, status)
  }

  const activeTask = activeId
    ? tasks.find((t) => t.id === activeId) ?? null
    : null

  return (
    <DndContext
      sensors={sensors}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        {COLUMNS.map((col) => (
          <Column key={col.id} id={col.id} title={col.title}>
            {grouped[col.id].length === 0 ? (
              <p className="px-1 py-6 text-center text-sm text-muted-foreground">
                Drop tasks here
              </p>
            ) : (
              grouped[col.id].map((t) => (
                <DraggableTask
                  key={t.id}
                  task={t}
                  userMap={userMap}
                  onOpen={onOpenTask}
                />
              ))
            )}
          </Column>
        ))}
      </div>
      <DragOverlay dropAnimation={null}>
        {activeTask ? (
          <Card className="w-[min(100vw-2rem,320px)] shadow-lg">
            <CardContent className="p-3">
              <div className="font-medium">{activeTask.title}</div>
            </CardContent>
          </Card>
        ) : null}
      </DragOverlay>
    </DndContext>
  )
}
