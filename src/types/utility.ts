export type CategoryId = 'all' | 'pdf' | 'video' | 'audio' | 'images' | 'text'

export type InputMode = 'file' | 'text' | 'recording'

export type UtilitySlug =
  | 'video-to-text'
  | 'audio-to-text'
  | 'pdf-to-voice'
  | 'pdf-to-quiz'
  | 'screenshot-to-tasks'
  | 'voice-to-notes'
  | 'text-to-notes'
  | 'transcript-to-content'
  | 'audio-to-subtitles'
  | 'lecture-to-notes'

export interface CategoryMeta {
  id: CategoryId
  label: string
}

export interface UtilityConfig {
  slug: UtilitySlug
  title: string
  eyebrow: string
  shortDescription: string
  workspaceDescription: string
  categories: Exclude<CategoryId, 'all'>[]
  keywords: string[]
  inputModes: InputMode[]
  defaultInputMode: InputMode
  dropzoneLabel?: string
  dropzoneHint?: string
  textPlaceholder?: string
  actionLabel: string
  resultsTitle: string
  resultsPlaceholder: string
  downloadFilename: string
  processingNote: string
}
