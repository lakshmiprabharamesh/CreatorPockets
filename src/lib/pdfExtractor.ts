import * as pdfjsLib from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.mjs?url'
import { countWords } from './textChunker'

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl

export type PdfExtractionErrorKind =
  | 'invalid-file'
  | 'password-protected'
  | 'corrupted'
  | 'empty'
  | 'scanned-or-no-text'
  | 'unknown'

export class PdfExtractionError extends Error {
  kind: PdfExtractionErrorKind

  constructor(kind: PdfExtractionErrorKind, message: string) {
    super(message)
    this.name = 'PdfExtractionError'
    this.kind = kind
  }
}

export interface PdfExtractionResult {
  text: string
  pageCount: number
  wordCount: number
  charCount: number
  warning?: string
}

interface PdfTextItemLike {
  str?: string
  hasEOL?: boolean
  transform?: number[]
}

function hasPdfSignature(bytes: Uint8Array): boolean {
  // PDF header "%PDF-" may appear within the first 1024 bytes per spec
  const limit = Math.min(bytes.length, 1024)
  for (let i = 0; i <= limit - 5; i += 1) {
    if (
      bytes[i] === 0x25 && // %
      bytes[i + 1] === 0x50 && // P
      bytes[i + 2] === 0x44 && // D
      bytes[i + 3] === 0x46 && // F
      bytes[i + 4] === 0x2d // -
    ) {
      return true
    }
  }
  return false
}

function extractPageText(items: unknown[]): string {
  const lines: string[] = []
  let currentLine = ''
  let prevY: number | null = null

  for (const rawItem of items) {
    const item = rawItem as PdfTextItemLike
    if (typeof item?.str !== 'string') continue

    const y =
      Array.isArray(item.transform) && typeof item.transform[5] === 'number'
        ? item.transform[5]
        : null

    if (prevY !== null && y !== null && Math.abs(y - prevY) > 6) {
      const trimmedLine = currentLine.trim()
      if (trimmedLine) lines.push(trimmedLine)
      // Extra blank line when vertical jump looks like a paragraph break
      if (Math.abs(y - prevY) > 20 && lines.length > 0 && lines[lines.length - 1] !== '') {
        lines.push('')
      }
      currentLine = ''
    }

    if (currentLine && item.str && !currentLine.endsWith(' ') && !item.str.startsWith(' ')) {
      currentLine += ' '
    }
    currentLine += item.str

    if (item.hasEOL) {
      const trimmedLine = currentLine.trim()
      if (trimmedLine) lines.push(trimmedLine)
      currentLine = ''
      prevY = null
      continue
    }

    if (y !== null) {
      prevY = y
    }
  }

  const finalLine = currentLine.trim()
  if (finalLine) lines.push(finalLine)

  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

export interface ExtractPdfOptions {
  onProgress?: (page: number, totalPages: number) => void
  signal?: AbortSignal
}

/**
 * Extract readable text from a local PDF File using PDF.js.
 * Runs 100% locally in the browser and releases PDF resources when finished.
 */
export async function extractTextFromPdf(
  file: File,
  options: ExtractPdfOptions = {},
): Promise<PdfExtractionResult> {
  if (file.size === 0) {
    throw new PdfExtractionError(
      'empty',
      'This file is empty. Please choose a valid PDF document.',
    )
  }

  const isPdfType =
    file.type === 'application/pdf' ||
    file.name.toLowerCase().endsWith('.pdf')

  const buffer = await file.arrayBuffer()
  const bytes = new Uint8Array(buffer)

  if (!isPdfType && !hasPdfSignature(bytes)) {
    throw new PdfExtractionError(
      'invalid-file',
      'Please choose a PDF file (.pdf). Other file formats are not supported here.',
    )
  }

  if (!hasPdfSignature(bytes)) {
    throw new PdfExtractionError(
      'corrupted',
      'This file does not look like a valid PDF (missing PDF header). It may be corrupted or renamed.',
    )
  }

  const loadingTask = pdfjsLib.getDocument({
    data: bytes,
    useSystemFonts: true,
  })

  let pdfDocument: pdfjsLib.PDFDocumentProxy | null = null

  try {
    pdfDocument = await loadingTask.promise
    const pageCount = pdfDocument.numPages

    if (pageCount <= 0) {
      throw new PdfExtractionError(
        'empty',
        'This PDF has no pages to read.',
      )
    }

    const pageTexts: string[] = []

    for (let pageNum = 1; pageNum <= pageCount; pageNum += 1) {
      if (options.signal?.aborted) {
        throw new DOMException('PDF extraction cancelled.', 'AbortError')
      }

      options.onProgress?.(pageNum, pageCount)
      const page = await pdfDocument.getPage(pageNum)
      try {
        const content = await page.getTextContent()
        const pageText = extractPageText(content.items)
        if (pageText) {
          pageTexts.push(pageText)
        }
      } finally {
        page.cleanup()
      }
    }

    const text = pageTexts.join('\n\n').trim()
    const wordCount = countWords(text)
    const charCount = text.length

    if (!text || wordCount === 0) {
      throw new PdfExtractionError(
        'scanned-or-no-text',
        `This PDF has ${pageCount} ${pageCount === 1 ? 'page' : 'pages'}, but no selectable text was found. It may be a scanned or image-only PDF. Optical character recognition (OCR) is not included yet.`,
      )
    }

    let warning: string | undefined
    if (pageCount >= 2 && wordCount < pageCount * 5) {
      warning =
        'Very little selectable text was found. Some pages may contain scanned images or graphics that cannot be read aloud without OCR.'
    }

    return {
      text,
      pageCount,
      wordCount,
      charCount,
      warning,
    }
  } catch (error) {
    if (error instanceof PdfExtractionError) {
      throw error
    }
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error
    }

    const errName = error instanceof Error ? error.name : ''
    const errMessage = error instanceof Error ? error.message.toLowerCase() : ''

    if (errName === 'PasswordException' || errMessage.includes('password')) {
      throw new PdfExtractionError(
        'password-protected',
        'This PDF is password-protected. Please unlock it first and try uploading the unlocked copy.',
      )
    }

    if (
      errName === 'InvalidPDFException' ||
      errName === 'FormatError' ||
      errName === 'MissingPDFException' ||
      errMessage.includes('invalid pdf') ||
      errMessage.includes('corrupt')
    ) {
      throw new PdfExtractionError(
        'corrupted',
        'Could not read this PDF. The file appears to be corrupted or uses an unsupported structure.',
      )
    }

    throw new PdfExtractionError(
      'unknown',
      error instanceof Error
        ? `Could not extract text from this PDF: ${error.message}`
        : 'An unexpected error occurred while reading this PDF.',
    )
  } finally {
    if (pdfDocument) {
      await pdfDocument.cleanup().catch(() => {})
    }
    await loadingTask.destroy().catch(() => {})
  }
}
