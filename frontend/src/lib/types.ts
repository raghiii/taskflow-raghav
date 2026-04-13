export type User = {
  id: string
  name: string
  email: string
}

export type Project = {
  id: string
  name: string
  description: string | null
  owner_id: string
  created_at: string
}

export type TaskStatus = 'todo' | 'in_progress' | 'done'

export type TaskPriority = 'low' | 'medium' | 'high'

export type Task = {
  id: string
  title: string
  description?: string | null
  status: TaskStatus
  priority: TaskPriority
  assignee_id: string | null
  due_date: string | null
  created_at: string
  updated_at: string
}

export type ProjectDetail = Project & {
  tasks: Task[]
}

export type ApiErrorBody = {
  error: string
  fields?: Record<string, string>
}
