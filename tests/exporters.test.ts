import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  escapeCsvCell,
  formatTasksAsCsv,
  formatTasksAsText,
  getExportBaseName,
  neutralizeCsvFormula,
} from '../src/lib/screenshot-tasks/exporters.ts'
import type { ExtractedTask } from '../src/lib/screenshot-tasks/taskExtraction.ts'

function makeTask(overrides: Partial<ExtractedTask> = {}): ExtractedTask {
  return {
    id: 'task-1',
    title: 'Send the report',
    completed: false,
    deadline: 'Friday',
    priority: 'unspecified',
    sourceText: 'Send the report by Friday',
    origin: 'imperative',
    ...overrides,
  }
}

describe('task exporters', () => {
  it('formats readable plain text with deadlines, priorities, and sources', () => {
    const tasks = [
      makeTask(),
      makeTask({
        id: 'task-2',
        title: 'Book the venue',
        completed: true,
        deadline: '',
        priority: 'high',
        sourceText: 'Book the venue',
      }),
    ]

    const output = formatTasksAsText(tasks, { title: 'Screenshot Tasks' })

    assert.match(output, /^Screenshot Tasks\n2 tasks · 1 completed\n/)
    assert.match(output, /\[ \] 1\. Send the report\n    Deadline: Friday\n    Source: Send the report by Friday/)
    assert.match(output, /\[x\] 2\. Book the venue\n    Priority: High/)
    assert.ok(output.endsWith('\n'))
  })

  it('neutralizes spreadsheet formula prefixes', () => {
    assert.equal(neutralizeCsvFormula('=SUM(A1:A2)'), "'=SUM(A1:A2)")
    assert.equal(neutralizeCsvFormula('+1+2'), "'+1+2")
    assert.equal(neutralizeCsvFormula('-2+3'), "'-2+3")
    assert.equal(neutralizeCsvFormula('@cmd'), "'@cmd")
    assert.equal(neutralizeCsvFormula('\t=1+2'), "'\t=1+2")
    assert.equal(neutralizeCsvFormula('  =1+2'), "'  =1+2")
    assert.equal(neutralizeCsvFormula('Normal task'), 'Normal task')
  })

  it('escapes CSV quotes, commas, and newlines', () => {
    assert.equal(escapeCsvCell('plain'), 'plain')
    assert.equal(escapeCsvCell('a,b'), '"a,b"')
    assert.equal(escapeCsvCell('Say "hello"'), '"Say ""hello"""')
    assert.equal(escapeCsvCell('line one\nline two'), '"line one\nline two"')
    assert.equal(escapeCsvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`)
  })

  it('exports CSV with protected cells and all task fields', () => {
    const tasks = [
      makeTask({
        title: '=HYPERLINK("http://example.com","click")',
        deadline: '+Friday',
        priority: 'medium',
        sourceText: '@SUM(A1:A2), please',
      }),
      makeTask({
        id: 'task-2',
        title: 'Review "final", draft\nline two',
        completed: true,
        deadline: '',
        sourceText: '-Send the draft',
      }),
    ]

    const csv = formatTasksAsCsv(tasks)

    assert.ok(csv.startsWith('Done,Task,Deadline,Priority,Source text\r\n'))
    assert.ok(
      csv.includes(
        'No,"\'=HYPERLINK(""http://example.com"",""click"")",\'+Friday,Medium,"\'@SUM(A1:A2), please"\r\n',
      ),
    )
    assert.ok(
      csv.includes('Yes,"Review ""final"", draft line two",,Unspecified,\'-Send the draft\r\n'),
    )
  })

  it('creates safe export base names', () => {
    assert.equal(getExportBaseName('My Screenshot (final).png'), 'My-Screenshot-final')
    assert.equal(getExportBaseName('', 'screenshot-tasks'), 'screenshot-tasks')
    assert.equal(getExportBaseName('???'), 'screenshot-tasks')
  })
})
