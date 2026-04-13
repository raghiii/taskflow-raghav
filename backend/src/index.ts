import cors from 'cors'
import express from 'express'
import jwt from 'jsonwebtoken'
import bcrypt from 'bcryptjs'
import pg from 'pg'
import { z } from 'zod'
import { randomUUID } from 'node:crypto'

import { runSeed } from './seed.js'

const { Pool } = pg

const PORT = Number(process.env.PORT || 4000)
const DATABASE_URL = process.env.DATABASE_URL
const SEED_ON_START = process.env.SEED_ON_START === 'true'

if (!DATABASE_URL) {
  console.error('DATABASE_URL is required')
  process.exit(1)
}

if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET is required (set in environment, e.g. via .env / docker-compose)')
  process.exit(1)
}

const JWT_SECRET = process.env.JWT_SECRET

const pool = new Pool({ connectionString: DATABASE_URL })

type JwtPayload = { sub: string; email: string }

function signToken(userId: string, email: string): string {
  return jwt.sign({ sub: userId, email } satisfies JwtPayload, JWT_SECRET, {
    expiresIn: '7d',
  })
}

function authMiddleware(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
) {
  const header = req.headers.authorization
  if (!header?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'unauthorized' })
  }
  const token = header.slice('Bearer '.length)
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as JwtPayload
    ;(req as express.Request & { user?: JwtPayload }).user = decoded
    next()
  } catch {
    return res.status(401).json({ error: 'unauthorized' })
  }
}

const app = express()
app.use(cors({ origin: true, credentials: true }))
app.use(express.json())

function validationError(fields: Record<string, string>) {
  return { error: 'validation failed', fields }
}

const registerSchema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  password: z.string().min(8),
})

app.post('/auth/register', async (req, res) => {
  const parsed = registerSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json(validationError({ form: 'invalid payload' }))
  }
  const { name, email, password } = parsed.data
  const passwordHash = await bcrypt.hash(password, 10)
  const id = randomUUID()
  try {
    await pool.query(
      `INSERT INTO users (id, name, email, password_hash) VALUES ($1, $2, $3, $4)`,
      [id, name, email, passwordHash],
    )
  } catch (e: unknown) {
    const err = e as { code?: string }
    if (err.code === '23505') {
      return res
        .status(400)
        .json(validationError({ email: 'already registered' }))
    }
    console.error(e)
    return res.status(500).json({ error: 'server error' })
  }
  const token = signToken(id, email)
  return res.status(201).json({
    token,
    user: { id, name, email },
  })
})

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
})

app.post('/auth/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json(validationError({ email: 'is required' }))
  }
  const { email, password } = parsed.data
  const r = await pool.query<{
    id: string
    name: string
    email: string
    password_hash: string
  }>(`SELECT id, name, email, password_hash FROM users WHERE email = $1`, [
    email,
  ])
  const row = r.rows[0]
  if (!row || !(await bcrypt.compare(password, row.password_hash))) {
    return res.status(401).json({ error: 'unauthorized' })
  }
  const token = signToken(row.id, row.email)
  return res.json({
    token,
    user: { id: row.id, name: row.name, email: row.email },
  })
})

app.get('/users', authMiddleware, async (req, res) => {
  const r = await pool.query<{ id: string; name: string; email: string }>(
    `SELECT id, name, email FROM users ORDER BY name ASC`,
  )
  return res.json({ users: r.rows })
})

app.get('/projects', authMiddleware, async (req, res) => {
  const user = (req as express.Request & { user: JwtPayload }).user
  const r = await pool.query(
    `SELECT id, name, description, owner_id, created_at FROM projects WHERE owner_id = $1 ORDER BY created_at DESC`,
    [user.sub],
  )
  return res.json({ projects: r.rows })
})

const createProjectSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
})

app.post('/projects', authMiddleware, async (req, res) => {
  const user = (req as express.Request & { user: JwtPayload }).user
  const parsed = createProjectSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json(validationError({ name: 'is required' }))
  }
  const id = randomUUID()
  const { name, description } = parsed.data
  const r = await pool.query(
    `INSERT INTO projects (id, name, description, owner_id)
     VALUES ($1, $2, $3, $4)
     RETURNING id, name, description, owner_id, created_at`,
    [id, name, description ?? null, user.sub],
  )
  return res.status(201).json(r.rows[0])
})

async function getOwnedProject(projectId: string, ownerId: string) {
  const r = await pool.query(
    `SELECT id, name, description, owner_id, created_at FROM projects WHERE id = $1 AND owner_id = $2`,
    [projectId, ownerId],
  )
  return r.rows[0] as
    | {
        id: string
        name: string
        description: string | null
        owner_id: string
        created_at: Date
      }
    | undefined
}

app.get('/projects/:id', authMiddleware, async (req, res) => {
  const user = (req as express.Request & { user: JwtPayload }).user
  const project = await getOwnedProject(req.params.id, user.sub)
  if (!project) return res.status(404).json({ error: 'not found' })

  const tasks = await pool.query(
    `SELECT id, project_id, title, description, status, priority, assignee_id, due_date, created_at, updated_at
     FROM tasks WHERE project_id = $1 ORDER BY created_at ASC`,
    [project.id],
  )
  return res.json({
    ...project,
    created_at: project.created_at.toISOString(),
    tasks: tasks.rows.map(mapTaskRow),
  })
})

const patchProjectSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().nullable().optional(),
})

app.patch('/projects/:id', authMiddleware, async (req, res) => {
  const user = (req as express.Request & { user: JwtPayload }).user
  const project = await getOwnedProject(req.params.id, user.sub)
  if (!project) return res.status(404).json({ error: 'not found' })
  const parsed = patchProjectSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json(validationError({ name: 'invalid' }))
  }
  const name = parsed.data.name ?? project.name
  const description =
    parsed.data.description !== undefined
      ? parsed.data.description
      : project.description
  const r = await pool.query(
    `UPDATE projects SET name = $2, description = $3 WHERE id = $1
     RETURNING id, name, description, owner_id, created_at`,
    [project.id, name, description],
  )
  const row = r.rows[0]
  return res.json({
    ...row,
    created_at: row.created_at.toISOString(),
  })
})

app.delete('/projects/:id', authMiddleware, async (req, res) => {
  const user = (req as express.Request & { user: JwtPayload }).user
  const project = await getOwnedProject(req.params.id, user.sub)
  if (!project) return res.status(404).json({ error: 'not found' })
  await pool.query(`DELETE FROM projects WHERE id = $1`, [project.id])
  return res.status(204).send()
})

function mapTaskRow(row: Record<string, unknown>) {
  return {
    id: row.id as string,
    title: row.title as string,
    description: row.description as string | null,
    status: row.status as string,
    priority: row.priority as string,
    assignee_id: row.assignee_id as string | null,
    due_date: row.due_date
      ? (row.due_date as Date).toISOString().slice(0, 10)
      : null,
    created_at: (row.created_at as Date).toISOString(),
    updated_at: (row.updated_at as Date).toISOString(),
  }
}

app.get('/projects/:id/tasks', authMiddleware, async (req, res) => {
  const user = (req as express.Request & { user: JwtPayload }).user
  const project = await getOwnedProject(req.params.id, user.sub)
  if (!project) return res.status(404).json({ error: 'not found' })

  const status = req.query.status as string | undefined
  const assignee = req.query.assignee as string | undefined

  const params: unknown[] = [project.id]
  let where = 'project_id = $1'
  if (status) {
    params.push(status)
    where += ` AND status = $${params.length}`
  }
  if (assignee) {
    params.push(assignee)
    where += ` AND assignee_id = $${params.length}`
  }

  const tasks = await pool.query(
    `SELECT id, project_id, title, description, status, priority, assignee_id, due_date, created_at, updated_at
     FROM tasks WHERE ${where} ORDER BY created_at ASC`,
    params,
  )
  return res.json({ tasks: tasks.rows.map(mapTaskRow) })
})

const createTaskSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional(),
  priority: z.enum(['low', 'medium', 'high']),
  status: z.enum(['todo', 'in_progress', 'done']).optional(),
  assignee_id: z.string().uuid().nullable().optional(),
  due_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
})

app.post('/projects/:id/tasks', authMiddleware, async (req, res) => {
  const user = (req as express.Request & { user: JwtPayload }).user
  const project = await getOwnedProject(req.params.id, user.sub)
  if (!project) return res.status(404).json({ error: 'not found' })

  const parsed = createTaskSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json(validationError({ title: 'is required' }))
  }
  const body = parsed.data
  const id = randomUUID()
  const status = body.status ?? 'todo'
  const r = await pool.query(
    `INSERT INTO tasks (id, project_id, title, description, status, priority, assignee_id, due_date)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id, project_id, title, description, status, priority, assignee_id, due_date, created_at, updated_at`,
    [
      id,
      project.id,
      body.title,
      body.description ?? null,
      status,
      body.priority,
      body.assignee_id ?? null,
      body.due_date ?? null,
    ],
  )
  return res.status(201).json(mapTaskRow(r.rows[0]))
})

const patchTaskSchema = z.object({
  title: z.string().min(1).optional(),
  description: z.string().nullable().optional(),
  status: z.enum(['todo', 'in_progress', 'done']).optional(),
  priority: z.enum(['low', 'medium', 'high']).optional(),
  assignee_id: z.string().uuid().nullable().optional(),
  due_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
})

app.patch('/tasks/:id', authMiddleware, async (req, res) => {
  const user = (req as express.Request & { user: JwtPayload }).user
  const parsed = patchTaskSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json(validationError({ form: 'invalid payload' }))
  }

  const cur = await pool.query<{
    title: string
    description: string | null
    status: string
    priority: string
    assignee_id: string | null
    due_date: Date | null
  }>(
    `SELECT tasks.title, tasks.description, tasks.status, tasks.priority, tasks.assignee_id, tasks.due_date
     FROM tasks
     INNER JOIN projects ON projects.id = tasks.project_id
     WHERE tasks.id = $1 AND projects.owner_id = $2`,
    [req.params.id, user.sub],
  )
  const c = cur.rows[0]
  if (!c) {
    return res.status(404).json({ error: 'not found' })
  }

  const p = parsed.data
  const title = p.title ?? c.title
  const description = p.description !== undefined ? p.description : c.description
  const status = p.status ?? c.status
  const priority = p.priority ?? c.priority
  const assignee_id =
    p.assignee_id !== undefined ? p.assignee_id : c.assignee_id
  let due_date: string | null
  if (p.due_date !== undefined) {
    due_date = p.due_date
  } else if (c.due_date) {
    due_date = c.due_date.toISOString().slice(0, 10)
  } else {
    due_date = null
  }

  const r = await pool.query(
    `UPDATE tasks SET
       title = $2,
       description = $3,
       status = $4,
       priority = $5,
       assignee_id = $6,
       due_date = $7,
       updated_at = NOW()
     WHERE id = $1
     RETURNING id, project_id, title, description, status, priority, assignee_id, due_date, created_at, updated_at`,
    [
      req.params.id,
      title,
      description,
      status,
      priority,
      assignee_id,
      due_date,
    ],
  )
  const updated = r.rows[0]
  if (!updated) {
    return res.status(404).json({ error: 'not found' })
  }
  return res.json(mapTaskRow(updated))
})

app.get('/health', (_req, res) => {
  res.json({ ok: true })
})

app.delete('/tasks/:id', authMiddleware, async (req, res) => {
  const user = (req as express.Request & { user: JwtPayload }).user
  const r0 = await pool.query(
    `SELECT tasks.id FROM tasks
     INNER JOIN projects ON projects.id = tasks.project_id
     WHERE tasks.id = $1 AND projects.owner_id = $2`,
    [req.params.id, user.sub],
  )
  if (!r0.rows[0]) return res.status(404).json({ error: 'not found' })
  await pool.query(`DELETE FROM tasks WHERE id = $1`, [req.params.id])
  return res.status(204).send()
})

async function start() {
  if (SEED_ON_START) {
    await runSeed(pool)
    console.log('Seed completed')
  }
  app.listen(PORT, () => {
    console.log(`TaskFlow API listening on :${PORT}`)
  })
}

start().catch((e) => {
  console.error(e)
  process.exit(1)
})
