import type { TaskPriority } from '@/lib/types'

export function priorityLabel(p: TaskPriority) {
  switch (p) {
    case 'low':
      return 'Low'
    case 'medium':
      return 'Medium'
    case 'high':
      return 'High'
    default:
      return p
  }
}
