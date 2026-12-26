import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { extractTasks } from '../src/lib/screenshot-tasks/taskExtraction.ts'

function titles(source: string): string[] {
  return extractTasks(source).tasks.map((task) => task.title)
}

describe('extractTasks', () => {
  it('finds three actionable meeting items and skips informational notes', () => {
    const source = [
      'Team sync notes',
      'Attendees: Maya, Jordan, Priya',
      '',
      'Summary',
      'The new onboarding flow looks good.',
      '',
      'Action items',
      '1. Maya will update the landing page copy by Friday.',
      '2. Send the beta invite email to testers.',
      '3. Jordan to review the analytics dashboard before Monday.',
      '4. The launch date was confirmed for April 3.',
    ].join('\n')

    const tasks = extractTasks(source).tasks

    assert.equal(tasks.length, 3)
    assert.match(tasks[0].title, /update the landing page copy/i)
    assert.match(tasks[0].deadline, /^Friday$/i)
    assert.match(tasks[1].title, /send the beta invite email/i)
    assert.equal(tasks[1].deadline, '')
    assert.match(tasks[2].title, /review the analytics dashboard/i)
    assert.match(tasks[2].deadline, /^Monday$/i)
    assert.ok(tasks.every((task) => task.priority === 'unspecified'))
  })

  it('extracts clear requests from an email and ignores commentary', () => {
    const source = [
      'Hi team,',
      '',
      'Could you please send the revised proposal to the client by tomorrow?',
      'Please update the project timeline by Friday.',
      'The client asked for a discount.',
      '',
      'Thanks,',
      'Alex',
    ].join('\n')

    const tasks = extractTasks(source).tasks

    assert.equal(tasks.length, 2)
    assert.match(tasks[0].title, /^send the revised proposal/i)
    assert.match(tasks[0].deadline, /^tomorrow$/i)
    assert.match(tasks[1].title, /^update the project timeline/i)
    assert.match(tasks[1].deadline, /^Friday$/i)
    assert.equal(tasks[0].sourceText, 'Could you please send the revised proposal to the client by tomorrow?')
  })

  it('reads numbered checklist items and respects completed boxes', () => {
    const source = [
      '1. [ ] Book the venue by March 20',
      '2. [x] Send invitations',
      '3. [ ] Confirm catering',
    ].join('\n')

    const tasks = extractTasks(source).tasks

    assert.equal(tasks.length, 3)
    assert.match(tasks[0].title, /^Book the venue$/i)
    assert.match(tasks[0].deadline, /^March 20$/i)
    assert.equal(tasks[0].completed, false)
    assert.equal(tasks[1].completed, true)
    assert.equal(tasks[2].completed, false)
    assert.equal(tasks[0].origin, 'checklist')
  })

  it('deduplicates repeated tasks and keeps the clearest deadline', () => {
    const source = ['- Send the final report', '- Send the final report by Friday'].join('\n')

    const tasks = extractTasks(source).tasks

    assert.equal(tasks.length, 1)
    assert.match(tasks[0].title, /^Send the final report$/i)
    assert.match(tasks[0].deadline, /^Friday$/i)
  })

  it('returns no tasks for a paragraph with no actionable language', () => {
    const source =
      'Thanks for coming to the meeting. We reviewed the budget and agreed to postpone the launch. The design team shared the updated mockups.'

    assert.deepEqual(titles(source), [])
  })

  it('parses explicit deadline formats without inventing other metadata', () => {
    const source = [
      'Submit the expense form by 2026-04-15',
      'Email the client due Friday',
      'Call the venue before 5 p.m.',
      'Review the draft no later than March 3',
      'Send the invoice by EOD',
      'Book travel by next week',
      'Pay the deposit by 15/04/2026',
    ].join('\n')

    const tasks = extractTasks(source).tasks

    assert.equal(tasks.length, 7)
    assert.deepEqual(
      tasks.map((task) => task.deadline),
      ['2026-04-15', 'Friday', '5 p.m', 'March 3', 'EOD', 'next week', '15/04/2026'],
    )
    assert.ok(tasks.every((task) => task.priority === 'unspecified'))
    assert.equal(tasks[0].title, 'Submit the expense form')
  })

  it('does not assign a deadline when none is stated', () => {
    const source = ['- Update the pricing page', '- Review the onboarding checklist'].join('\n')

    const tasks = extractTasks(source).tasks

    assert.equal(tasks.length, 2)
    assert.ok(tasks.every((task) => task.deadline === ''))
  })

  it('handles empty or whitespace-only OCR text', () => {
    assert.deepEqual(titles(''), [])
    assert.deepEqual(titles('   \n\t\n  '), [])
  })

  it('keeps clear tasks from noisy OCR without guessing unclear text', () => {
    const source = [
      '☐ Send  the final report by Fridav',
      '• Review  the budget  before launch',
    ].join('\n')

    const tasks = extractTasks(source).tasks

    assert.equal(tasks.length, 2)
    assert.match(tasks[0].title, /Send the final report by Fridav/i)
    assert.equal(tasks[0].deadline, '')
    assert.match(tasks[1].title, /Review the budget before launch/i)
    assert.equal(tasks[1].deadline, '')
  })

  it('treats TODO, task, and action markers as explicit tasks', () => {
    const source = [
      'TODO: Email the venue about parking',
      'Next step: Share the draft with Sam',
      'Task: Call Bob about the quote',
    ].join('\n')

    const tasks = extractTasks(source).tasks

    assert.equal(tasks.length, 3)
    assert.equal(tasks[0].origin, 'todo')
    assert.equal(tasks[1].origin, 'action')
    assert.equal(tasks[2].origin, 'action')
    assert.match(tasks[0].title, /^Email the venue about parking$/i)
    assert.match(tasks[1].title, /^Share the draft with Sam$/i)
    assert.match(tasks[2].title, /^Call Bob about the quote$/i)
  })

  it('does not turn informational labels or past-tense updates into tasks', () => {
    const source = [
      'Please find attached the report.',
      'Review is complete.',
      'Update: launch delayed',
      'Agreed to move the launch to May.',
      'Decided to hire a contractor by Friday.',
      'We discussed the launch and agreed to move it to May.',
    ].join('\n')

    assert.deepEqual(titles(source), [])
  })

  it('parses clear trailing deadlines and named assignments', () => {
    const source = [
      "We'll review the budget tomorrow.",
      'Send report tomorrow at 5pm',
      'Maya: update the landing page by Friday.',
      'Ava is going to prepare the slides.',
    ].join('\n')

    const tasks = extractTasks(source).tasks

    assert.equal(tasks.length, 4)
    assert.equal(tasks[0].title, 'review the budget')
    assert.equal(tasks[0].deadline, 'tomorrow')
    assert.equal(tasks[1].title, 'Send report')
    assert.equal(tasks[1].deadline, 'tomorrow at 5pm')
    assert.equal(tasks[2].deadline, 'Friday')
    assert.equal(tasks[2].origin, 'assignment')
    assert.match(tasks[3].title, /^Ava is going to prepare the slides$/i)
    assert.equal(tasks[3].origin, 'assignment')
  })

  it('recovers checklist tasks when OCR garbles checkbox brackets', () => {
    const source = [
      'Action Items:',
      '[1 Send the project report by Friday',
      '[ 1 Book meeting room tomorrow at 3pm',
      'Call Alex about the budget today',
      'The team reviewed the design.',
    ].join('\n')

    const tasks = extractTasks(source).tasks

    assert.equal(tasks.length, 3)
    assert.equal(tasks[0].origin, 'checklist')
    assert.equal(tasks[0].title, 'Send the project report')
    assert.equal(tasks[0].deadline, 'Friday')
    assert.equal(tasks[1].origin, 'checklist')
    assert.equal(tasks[1].title, 'Book meeting room')
    assert.equal(tasks[1].deadline, 'tomorrow at 3pm')
    assert.equal(tasks[2].title, 'Call Alex about the budget')
    assert.equal(tasks[2].deadline, 'today')
  })
})
