import bcrypt from 'bcryptjs'
import type { Pool } from 'pg'

const SEED_USER_EMAIL = 'test@example.com'
const SEED_USER_PASSWORD = 'password123'

const USER_A = '11111111-1111-1111-1111-111111111111'
const USER_B = '22222222-2222-2222-2222-222222222222'
const PROJECT_A = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
const TASK_1 = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'
const TASK_2 = 'cccccccc-cccc-cccc-cccc-cccccccccccc'
const TASK_3 = 'dddddddd-dddd-dddd-dddd-dddddddddddd'

/** Idempotent seed for local/reviewer demos. */
export async function runSeed(pool: Pool): Promise<void> {
  const passwordHash = bcrypt.hashSync(SEED_USER_PASSWORD, 10)
  const client = await pool.connect()
  try {
    const u = await client.query<{ id: string }>(
      `INSERT INTO users (id, name, email, password_hash)
       VALUES ($1::uuid, $2, $3, $4)
       ON CONFLICT (email) DO UPDATE SET
         name = EXCLUDED.name,
         password_hash = EXCLUDED.password_hash
       RETURNING id`,
      [USER_A, 'Test User', SEED_USER_EMAIL, passwordHash],
    )
    const ownerId = u.rows[0].id

    await client.query(
      `INSERT INTO users (id, name, email, password_hash)
       VALUES ($1::uuid, $2, $3, $4)
       ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [USER_B, 'Teammate User', 'teammate@example.com', passwordHash],
    )

    await client.query(
      `INSERT INTO projects (id, name, description, owner_id)
       VALUES ($1::uuid, $2, $3, $4::uuid)
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         description = EXCLUDED.description,
         owner_id = EXCLUDED.owner_id`,
      [
        PROJECT_A,
        'Website Redesign',
        'Q2 project — demo data',
        ownerId,
      ],
    )

    await client.query(
      `INSERT INTO tasks (id, project_id, title, description, status, priority, assignee_id, due_date)
       VALUES
         ($1::uuid, $2::uuid, $3, $4, 'todo', 'high', $5::uuid, '2026-04-20'),
         ($6::uuid, $2::uuid, $7, $8, 'in_progress', 'medium', $5::uuid, '2026-04-15'),
         ($9::uuid, $2::uuid, $10, $11, 'done', 'low', $5::uuid, '2026-04-10')
       ON CONFLICT (id) DO NOTHING`,
      [
        TASK_1,
        PROJECT_A,
        'Design homepage',
        'Hero, typography, spacing',
        ownerId,
        TASK_2,
        'Implement API client',
        'Fetch wrapper + auth header',
        TASK_3,
        'Write README',
        'Architecture + runbook',
      ],
    )
  } finally {
    client.release()
  }
}
