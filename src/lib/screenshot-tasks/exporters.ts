import type { ExtractedTask, TaskPriority } from './taskExtraction'

export const TASK_PRIORITY_OPTIONS: ReadonlyArray<{
  value: TaskPriority
  label: string
}> = [
  { value: 'unspecified', label: 'Unspecified' },
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
]

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  unspecified: 'Unspecified',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
}

export interface TaskTextExportOptions {
  title?: string
}

function singleLine(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

export function formatTasksAsText(
  tasks: ExtractedTask[],
  options: TaskTextExportOptions = {},
): string {
  const title = singleLine(options.title || 'Screenshot Tasks') || 'Screenshot Tasks'
  const completedCount = tasks.filter((task) => task.completed).length
  const lines: string[] = [
    title,
    `${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'} · ${completedCount} completed`,
    '',
  ]

  tasks.forEach((task, index) => {
    const taskTitle = singleLine(task.title) || 'Untitled task'
    lines.push(`${task.completed ? '[x]' : '[ ]'} ${index + 1}. ${taskTitle}`)

    const deadline = singleLine(task.deadline)
    if (deadline) lines.push(`    Deadline: ${deadline}`)

    if (task.priority !== 'unspecified') {
      lines.push(`    Priority: ${TASK_PRIORITY_LABELS[task.priority]}`)
    }

    const source = singleLine(task.sourceText)
    if (source && source.toLowerCase() !== taskTitle.toLowerCase()) {
      lines.push(`    Source: ${source}`)
    }

    lines.push('')
  })

  return `${lines.join('\n').trimEnd()}\n`
}

export function neutralizeCsvFormula(value: string): string {
  if (/^[=+\-@\t\r]/.test(value) || /^\s*[=+\-@]/.test(value)) {
    return `'${value}`
  }
  return value
}

export function escapeCsvCell(value: string): string {
  const safeValue = neutralizeCsvFormula(value)
  if (/[",\r\n]/.test(safeValue)) {
    return `"${safeValue.replace(/"/g, '""')}"`
  }
  return safeValue
}

export function formatTasksAsCsv(tasks: ExtractedTask[]): string {
  const rows: string[][] = [['Done', 'Task', 'Deadline', 'Priority', 'Source text']]

  for (const task of tasks) {
    rows.push([
      task.completed ? 'Yes' : 'No',
      singleLine(task.title) || 'Untitled task',
      singleLine(task.deadline),
      TASK_PRIORITY_LABELS[task.priority],
      task.sourceText.replace(/\r\n?/g, '\n').trim(),
    ])
  }

  return `${rows
    .map((row) => row.map((cell) => escapeCsvCell(cell)).join(','))
    .join('\r\n')}\r\n`
}

export function getExportBaseName(
  fileName: string | undefined,
  fallback = 'screenshot-tasks',
): string {
  if (!fileName) return fallback
  const base = fileName
    .replace(/\.[^.]+$/, '')
    .replace(/[^\w.-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
  return base || fallback
}
