import { processNotes } from '../src/lib/note-processing/index.ts'

const samples = [
  {
    noteType: 'meeting',
    text: [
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
      '',
      'Decisions',
      'We decided to move the launch to May 12.',
    ].join('\n'),
  },
  {
    noteType: 'lecture',
    text: [
      'Photosynthesis',
      'Photosynthesis is the process by which plants convert light energy into chemical energy.',
      'Chlorophyll absorbs light in the blue and red parts of the spectrum.',
      'For example, a plant with more chlorophyll can absorb more light.',
      'The light reactions happen in the thylakoid membrane.',
      'The Calvin cycle uses ATP and NADPH to produce glucose.',
    ].join('\n'),
  },
  {
    noteType: 'general',
    text: [
      'Project update',
      'The team reviewed the pricing page and collected customer feedback.',
      '',
      'Key points',
      'The main risk is the delayed migration deadline.',
      'Customer feedback shows that pricing clarity matters most.',
      'The budget was approved for the next quarter.',
      '',
      'Next steps',
      'TODO: Prepare a pricing comparison table by Friday.',
      'Owner: Priya - email the updated timeline to stakeholders tomorrow.',
    ].join('\n'),
  },
]

for (const sample of samples) {
  const result = await processNotes(sample.text, {
    noteType: sample.noteType,
    embedder: null,
    maxKeyPoints: 4,
    maxTopics: 5,
  })
  console.log(`\n=== ${sample.noteType.toUpperCase()} (${result.mode}) ===`)
  console.log('Summary:', result.summary)
  console.log('Key points:')
  for (const point of result.keyPoints) {
    console.log(`  ${point.rank}. [${point.score}] ${point.text}`)
  }
  console.log('Topics:')
  for (const topic of result.topics) {
    console.log(`  - ${topic.label} (${topic.keywords.join(', ')}) [${topic.sentenceIds.length} sentences]`)
  }
  console.log('Actions:')
  for (const action of result.actionItems) {
    console.log(`  - ${action.text} | owner=${action.owner ?? 'none'} | deadline=${action.deadline ?? 'none'}`)
  }
  console.log('Decisions:')
  for (const decision of result.decisions) {
    console.log(`  - ${decision.text}`)
  }
  console.log('Warnings:', result.warnings)
}
