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
    workspaceDescription: 'Extract audio from videos and transcribe it locally with Whisper.',
    categories: ['video', 'text'],
    keywords: ['transcribe', 'transcript', 'captions', 'clip', 'movie', 'mp4', 'webm'],
    inputModes: ['file'],
    defaultInputMode: 'file',
    dropzoneLabel: 'Drop your video here',
    dropzoneHint:
      'Supports browser-decodable video files such as MP4 and WebM with an audio track. Processed 100% locally.',
    actionLabel: 'Transcribe Video',
    resultsTitle: 'Your Transcription',
    resultsPlaceholder: 'Your transcribed text and timestamps will appear here...',
    downloadFilename: 'video-transcription.txt',
    processingNote:
      'Video audio extraction and Whisper transcription run locally in your browser.',
  },
  {
    slug: 'audio-to-text',
    title: 'Audio to Text',
    eyebrow: 'AUDIO TO TEXT',
    shortDescription: 'Convert audio to written text',
    workspaceDescription: 'Convert spoken audio into clean, timestamped transcripts locally with Whisper.',
    categories: ['audio', 'text'],
    keywords: ['transcribe', 'speech', 'voice', 'podcast', 'recording', 'mp3', 'wav', 'm4a'],
    inputModes: ['file'],
    defaultInputMode: 'file',
    dropzoneLabel: 'Drop your audio file here',
    dropzoneHint:
      'Supports browser-decodable audio files such as MP3, WAV, and M4A. Processed 100% locally.',
    actionLabel: 'Transcribe Audio',
    resultsTitle: 'Your Transcription',
    resultsPlaceholder: 'Your transcribed text and timestamps will appear here...',
    downloadFilename: 'audio-transcription.txt',
    processingNote:
      'Whisper transcription runs locally in your browser.',
  },
  {
    slug: 'pdf-to-voice',
    title: 'PDF to Voice',
    eyebrow: 'PDF TO VOICE',
    shortDescription: 'Listen to your PDFs anytime',
    workspaceDescription: 'Extract text locally from any PDF, listen immediately, or generate a downloadable WAV file.',
    categories: ['pdf', 'audio'],
    keywords: ['read aloud', 'tts', 'speech', 'listen', 'document'],
    inputModes: ['file'],
    defaultInputMode: 'file',
    dropzoneLabel: 'Drop your PDF here',
    dropzoneHint:
      'Select a text-based PDF (.pdf). Processed 100% locally in your browser — nothing is uploaded.',
    actionLabel: 'Generate Voice',
    resultsTitle: 'Extracted Text',
    resultsPlaceholder: 'Extracted text from your PDF will appear here...',
    downloadFilename: 'pdf-extracted.txt',
    processingNote:
      'PDF text extraction, Quick Listen, and Kokoro.js WAV generation run locally in your browser.',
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
      'Coming soon. PDF quiz generation is not available yet — files stay in your browser and are not uploaded.',
    actionLabel: 'Create Quiz',
    resultsTitle: 'Your Quiz',
    resultsPlaceholder: 'Your generated quiz questions will appear here when this feature launches...',
    downloadFilename: 'pdf-quiz.txt',
    processingNote:
      'Coming soon — PDF to Quiz is not available yet. No files are uploaded and no AI model is downloaded.',
  },
  {
    slug: 'screenshot-to-tasks',
    title: 'Screenshot to Tasks',
    eyebrow: 'SCREENSHOT TO TASKS',
    shortDescription: 'Turn screenshots into action items',
    workspaceDescription:
      'Turn a screenshot into an editable checklist using local OCR and clear, rule-based task extraction.',
    categories: ['images', 'text'],
    keywords: ['image', 'photo', 'ocr', 'todo', 'checklist', 'action items', 'capture'],
    inputModes: ['file'],
    defaultInputMode: 'file',
    dropzoneLabel: 'Drop your screenshot here',
    dropzoneHint:
      'Supports PNG, JPG, JPEG, and WebP up to 15 MB and 25 megapixels. Drop, browse, or paste with Ctrl+V / ⌘V — your image stays on this device.',
    actionLabel: 'Extract Tasks',
    resultsTitle: 'Your Action Items',
    resultsPlaceholder: 'Your extracted tasks and checklist will appear here...',
    downloadFilename: 'screenshot-tasks.txt',
    processingNote:
      'Image validation, Tesseract.js English OCR, task extraction, and exports run locally in your browser. On first use, the OCR engine and language data (a few MB) download from a CDN and are cached; your image is never uploaded.',
  },
  {
    slug: 'voice-to-notes',
    title: 'Voice to Notes',
    eyebrow: 'VOICE TO NOTES',
    shortDescription: 'Capture and organise your thoughts',
    workspaceDescription: 'Record or upload audio to turn a voice memo, meeting or lecture into editable notes.',
    categories: ['audio', 'text'],
    keywords: ['record', 'microphone', 'memo', 'dictation', 'thoughts', 'speech', 'meeting', 'lecture', 'transcript'],
    inputModes: ['recording', 'file'],
    defaultInputMode: 'recording',
    dropzoneLabel: 'Drop your voice memo here',
    dropzoneHint:
      'Choose browser-supported audio up to 25 MB and 10 minutes. Audio stays on your device.',
    actionLabel: 'Organise Notes',
    resultsTitle: 'Your Notes',
    resultsPlaceholder: 'Your organised voice notes will appear here...',
    downloadFilename: 'voice-notes.txt',
    processingNote:
      'Whisper and MiniLM run in your browser. Model files download on first use. Your audio, transcript and notes are never uploaded.',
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
    workspaceDescription: 'Generate, edit, and export accurate SRT and VTT subtitles locally with Whisper.',
    categories: ['audio', 'video'],
    keywords: ['captions', 'srt', 'vtt', 'cc', 'subtitles', 'timing'],
    inputModes: ['file'],
    defaultInputMode: 'file',
    dropzoneLabel: 'Drop your audio file here',
    dropzoneHint:
      'Supports browser-decodable audio files such as MP3, WAV, and M4A. Processed 100% locally.',
    actionLabel: 'Generate Subtitles',
    resultsTitle: 'Your Subtitles',
    resultsPlaceholder: 'Your editable subtitle cues will appear here...',
    downloadFilename: 'subtitles.srt',
    processingNote:
      'Whisper subtitle generation runs locally in your browser.',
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
