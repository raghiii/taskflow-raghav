import type { ApiErrorBody, Project, ProjectDetail, Task, User } from '@/lib/types'

const DEFAULT_BASE = 'http://localhost:4000'

export function getApiBase(): string {
  const raw = import.meta.env.VITE_API_URL as string | undefined
  return (raw && raw.replace(/\/$/, '')) || DEFAULT_BASE
}

export class ApiError extends Error {
  status: number
  body: ApiErrorBody

  constructor(status: number, body: ApiErrorBody) {
    super(body.error || `Request failed (${status})`)
    this.status = status
    this.body = body
  }
}

async function parseJson(res: Response): Promise<unknown> {
  const text = await res.text()
  if (!text) return null
  try {
    return JSON.parse(text) as unknown
  } catch {
    return { error: text }
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {},
): Promise<T> {
  const { token, headers: initHeaders, ...rest } = options
  const headers = new Headers(initHeaders)
  if (!headers.has('Content-Type') && rest.body) {
    headers.set('Content-Type', 'application/json')
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const res = await fetch(`${getApiBase()}${path}`, {
    ...rest,
    headers,
  })

  const data = (await parseJson(res)) as ApiErrorBody | T | null

  if (!res.ok) {
    const err = (data || { error: 'Request failed' }) as ApiErrorBody
    throw new ApiError(res.status, err)
  }

  return data as T
}

export type AuthResponse = {
  token: string
  user: User
}

export function register(body: {
  name: string
  email: string
  password: string
}) {
  return apiFetch<AuthResponse>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function login(body: { email: string; password: string }) {
  return apiFetch<AuthResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

export function listProjects(token: string) {
  return apiFetch<{ projects: Project[] }>('/projects', { token })
}

export function createProject(
  token: string,
  body: { name: string; description?: string },
) {
  return apiFetch<Project>('/projects', {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function getProject(token: string, id: string) {
  return apiFetch<ProjectDetail>(`/projects/${id}`, { token })
}

export function updateProject(
  token: string,
  id: string,
  body: { name?: string; description?: string },
) {
  return apiFetch<Project>(`/projects/${id}`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}

export function deleteProject(token: string, id: string) {
  return apiFetch<null>(`/projects/${id}`, {
    method: 'DELETE',
    token,
  })
}

export function listTasks(
  token: string,
  projectId: string,
  query?: { status?: string; assignee?: string },
) {
  const q = new URLSearchParams()
  if (query?.status) q.set('status', query.status)
  if (query?.assignee) q.set('assignee', query.assignee)
  const suffix = q.toString() ? `?${q.toString()}` : ''
  return apiFetch<{ tasks: Task[] }>(
    `/projects/${projectId}/tasks${suffix}`,
    { token },
  )
}

export function createTask(
  token: string,
  projectId: string,
  body: {
    title: string
    description?: string
    priority: string
    status?: string
    assignee_id?: string | null
    due_date?: string | null
  },
) {
  return apiFetch<Task>(`/projects/${projectId}/tasks`, {
    method: 'POST',
    token,
    body: JSON.stringify(body),
  })
}

export function updateTask(
  token: string,
  taskId: string,
  body: Partial<{
    title: string
    status: string
    priority: string
    assignee_id: string | null
    due_date: string | null
    description: string | null
  }>,
) {
  return apiFetch<Task>(`/tasks/${taskId}`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(body),
  })
}

export function deleteTask(token: string, taskId: string) {
  return apiFetch<null>(`/tasks/${taskId}`, {
    method: 'DELETE',
    token,
  })
}

export function listUsers(token: string) {
  return apiFetch<{ users: User[] }>('/users', { token })
}
