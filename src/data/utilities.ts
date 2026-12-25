import type { CategoryMeta, UtilityConfig, UtilitySlug } from '../types/utility'

export const SITE_META = {
  brand: 'CreatorPockets',
  tagline: 'Little tools. Big possibilities.',
  eyebrow: "A Creator's Toolkit",
  subtitle:
    'Simple, smart and fun utilities for creators, students and everyday dreamers.',
  githubUrl: 'https://github.com/lakshmiprabharamesh/CreatorPockets',
} as const

export const CATEGORIES: CategoryMeta[] = [
  { id: 'all', label: 'All' },
  { id: 'pdf', label: 'PDF' },
  { id: 'video', label: 'Video' },
  { id: 'audio', label: 'Audio' },
  { id: 'images', label: 'Images' },
  { id: 'text', label: 'Text' },
]

export const UTILITIES: UtilityConfig[] = [
  {
    slug: 'video-to-text',
    title: 'Video to Text',
    eyebrow: 'VIDEO TO TEXT',
    shortDescription: 'Turn videos into clear text',
    workspaceDescription: 'Turn videos into clear, readable text.',
    categories: ['video', 'text'],
    keywords: ['transcribe', 'transcript', 'captions', 'clip', 'movie', 'mp4'],
    inputModes: ['file'],
    defaultInputMode: 'file',
    dropzoneLabel: 'Drop your video here',
    dropzoneHint:
      'Processing is coming soon. Supported video formats and size limits will be announced at launch — files stay in your browser.',
    actionLabel: 'Convert to Text',
    resultsTitle: 'Your Transcription',
    resultsPlaceholder: 'Your transcribed text will appear here...',
    downloadFilename: 'video-transcription.txt',
    processingNote:
      'Coming soon — browser-based video transcription is not implemented yet. No files are uploaded and no output is generated.',
  },
  {
    slug: 'audio-to-text',
    title: 'Audio to Text',
    eyebrow: 'AUDIO TO TEXT',
    shortDescription: 'Convert audio to written text',
    workspaceDescription: 'Convert spoken audio into clean, readable text.',
    categories: ['audio', 'text'],
    keywords: ['transcribe', 'speech', 'voice', 'podcast', 'recording'],
    inputModes: ['file'],
    defaultInputMode: 'file',
    dropzoneLabel: 'Drop your audio file here',
    dropzoneHint:
      'Processing is coming soon. Supported audio formats and size limits will be announced at launch — files stay in your browser.',
    actionLabel: 'Convert to Text',
    resultsTitle: 'Your Transcription',
    resultsPlaceholder: 'Your transcribed text will appear here...',
    downloadFilename: 'audio-transcription.txt',
    processingNote:
      'Coming soon — browser-based audio transcription is not implemented yet. No files are uploaded and no output is generated.',
  },
  {
    slug: 'pdf-to-voice',
    title: 'PDF to Voice',
    eyebrow: 'PDF TO VOICE',
    shortDescription: 'Listen to your PDFs anytime',
    workspaceDescription: 'Turn written PDF documents into natural spoken audio.',
    categories: ['pdf', 'audio'],
    keywords: ['read aloud', 'tts', 'speech', 'listen', 'document'],
    inputModes: ['file'],
    defaultInputMode: 'file',
    dropzoneLabel: 'Drop your PDF here',
    dropzoneHint:
      'Processing is coming soon. Supported PDF limits and voice options will be announced at launch — files stay in your browser.',
    actionLabel: 'Generate Voice',
    resultsTitle: 'Your Audio Script',
    resultsPlaceholder: 'Your generated audio and text summary will appear here...',
    downloadFilename: 'pdf-voice-script.txt',
    processingNote:
      'Coming soon — PDF-to-speech synthesis is not implemented yet. No files are uploaded and no audio is generated.',
  },
  {
    slug: 'pdf-to-quiz',
    title: 'PDF to Quiz',
    eyebrow: 'PDF TO QUIZ',
    shortDescription: 'Turn any PDF into a quick quiz',
    workspaceDescription: 'Transform study guides and PDFs into quick practice questions.',
    categories: ['pdf', 'text'],
    keywords: ['study', 'flashcards', 'questions', 'exam', 'document', 'test'],
    inputModes: ['file'],
    defaultInputMode: 'file',
    dropzoneLabel: 'Drop your PDF here',
    dropzoneHint:
      'Processing is coming soon. Supported PDF limits and question formats will be announced at launch — files stay in your browser.',
    actionLabel: 'Create Quiz',
    resultsTitle: 'Your Quiz',
    resultsPlaceholder: 'Your generated quiz questions will appear here...',
    downloadFilename: 'pdf-quiz.txt',
    processingNote:
      'Coming soon — PDF quiz generation is not implemented yet. No files are uploaded and no questions are generated.',
  },
  {
    slug: 'screenshot-to-tasks',
    title: 'Screenshot to Tasks',
    eyebrow: 'SCREENSHOT TO TASKS',
    shortDescription: 'Turn screenshots into action items',
    workspaceDescription: 'Extract clear, actionable checklists right from your screenshots.',
    categories: ['images', 'text'],
    keywords: ['image', 'photo', 'ocr', 'todo', 'checklist', 'action items', 'capture'],
    inputModes: ['file'],
    defaultInputMode: 'file',
    dropzoneLabel: 'Drop your screenshot here',
    dropzoneHint:
      'Processing is coming soon. Supported image formats and size limits will be announced at launch — files stay in your browser.',
    actionLabel: 'Extract Tasks',
    resultsTitle: 'Your Action Items',
    resultsPlaceholder: 'Your extracted tasks and checklist will appear here...',
    downloadFilename: 'screenshot-tasks.txt',
    processingNote:
      'Coming soon — screenshot task extraction is not implemented yet. No images are uploaded and no tasks are generated.',
  },
  {
    slug: 'voice-to-notes',
    title: 'Voice to Notes',
    eyebrow: 'VOICE TO NOTES',
    shortDescription: 'Capture and organise your thoughts',
    workspaceDescription: 'Turn spoken ideas and quick voice memos into tidy, structured notes.',
    categories: ['audio', 'text'],
    keywords: ['record', 'microphone', 'memo', 'dictation', 'thoughts', 'speech'],
    inputModes: ['recording', 'file'],
    defaultInputMode: 'recording',
    dropzoneLabel: 'Drop your voice memo here',
    dropzoneHint:
      'Processing is coming soon. Supported audio formats and recording limits will be announced at launch — audio stays in your browser.',
    actionLabel: 'Organise Notes',
    resultsTitle: 'Your Notes',
    resultsPlaceholder: 'Your organised voice notes will appear here...',
    downloadFilename: 'voice-notes.txt',
    processingNote:
      'Coming soon — voice recording and note organisation are not implemented yet. No audio is captured, uploaded, or transcribed.',
  },
  {
    slug: 'text-to-notes',
    title: 'Text to Notes',
    eyebrow: 'TEXT TO NOTES',
    shortDescription: 'Turn any text into clean notes',
    workspaceDescription: 'Distil rough drafts, articles or messy paragraphs into crisp notes.',
    categories: ['text'],
    keywords: ['summarise', 'summarize', 'bullets', 'outline', 'clean', 'draft'],
    inputModes: ['text'],
    defaultInputMode: 'text',
    textPlaceholder: 'Paste or type your text here to preview the notes workspace...',
    actionLabel: 'Create Clean Notes',
    resultsTitle: 'Your Clean Notes',
    resultsPlaceholder: 'Your structured notes will appear here...',
    downloadFilename: 'clean-notes.txt',
    processingNote:
      'Coming soon — automated note formatting is not implemented yet. Your text stays locally in your browser and no output is generated.',
  },
  {
    slug: 'transcript-to-content',
    title: 'Transcript to Content',
    eyebrow: 'TRANSCRIPT TO CONTENT',
    shortDescription: 'Convert transcripts into blogs, posts or summaries',
    workspaceDescription: 'Repurpose raw transcripts into blogs, social posts or bite-sized summaries.',
    categories: ['text', 'video'],
    keywords: ['blog', 'social', 'summary', 'repurpose', 'post', 'newsletter', 'video'],
    inputModes: ['text', 'file'],
    defaultInputMode: 'text',
    dropzoneLabel: 'Drop your transcript file here',
    dropzoneHint:
      'Processing is coming soon. Supported transcript file formats will be announced at launch — files stay in your browser.',
    textPlaceholder: 'Paste a video or podcast transcript here to preview the workspace...',
    actionLabel: 'Generate Content',
    resultsTitle: 'Your Content Draft',
    resultsPlaceholder: 'Your repurposed blog post, social draft or summary will appear here...',
    downloadFilename: 'content-draft.txt',
    processingNote:
      'Coming soon — transcript repurposing is not implemented yet. Your transcript stays locally in your browser and no content is generated.',
  },
  {
    slug: 'audio-to-subtitles',
    title: 'Audio to Subtitles',
    eyebrow: 'AUDIO TO SUBTITLES',
    shortDescription: 'Generate subtitles for your audio or video',
    workspaceDescription: 'Create clean, readable subtitle cues for your audio and video projects.',
    categories: ['audio', 'video'],
    keywords: ['captions', 'srt', 'vtt', 'cc', 'subtitles', 'timing'],
    inputModes: ['file'],
    defaultInputMode: 'file',
    dropzoneLabel: 'Drop your audio or video here',
    dropzoneHint:
      'Processing is coming soon. Supported media formats and subtitle export options will be announced at launch — files stay in your browser.',
    actionLabel: 'Generate Subtitles',
    resultsTitle: 'Your Subtitles',
    resultsPlaceholder: 'Your timed subtitle cues will appear here...',
    downloadFilename: 'subtitles.srt',
    processingNote:
      'Coming soon — subtitle generation is not implemented yet. No files are uploaded and no captions are generated.',
  },
  {
    slug: 'lecture-to-notes',
    title: 'Lecture to Notes',
    eyebrow: 'LECTURE TO NOTES',
    shortDescription: 'Turn lectures into simple, structured notes',
    workspaceDescription: 'Turn long lectures and study recordings into clear, structured revision notes.',
    categories: ['audio', 'video', 'pdf'],
    keywords: ['study', 'class', 'school', 'university', 'revision', 'outline', 'education'],
    inputModes: ['file', 'text'],
    defaultInputMode: 'file',
    dropzoneLabel: 'Drop your lecture recording or file here',
    dropzoneHint:
      'Processing is coming soon. Supported lecture formats and size limits will be announced at launch — files stay in your browser.',
    textPlaceholder: 'Paste lecture notes or a transcript here to preview the workspace...',
    actionLabel: 'Summarise Lecture',
    resultsTitle: 'Your Lecture Notes',
    resultsPlaceholder: 'Your simple, structured lecture notes will appear here...',
    downloadFilename: 'lecture-notes.txt',
    processingNote:
      'Coming soon — lecture summarisation is not implemented yet. No files are uploaded and no study notes are generated.',
  },
]

export function getUtilityBySlug(slug: string): UtilityConfig | undefined {
  return UTILITIES.find((utility) => utility.slug === slug)
}

export function getUtilityPath(slug: UtilitySlug): string {
  return `/tools/${slug}`
}
