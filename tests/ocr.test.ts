import test from 'node:test'
import assert from 'node:assert/strict'
import { OcrError, formatOcrError, normalizeOcrText } from '../src/lib/screenshot-tasks/ocr.ts'

test('normalizes OCR line endings, spacing, and excess blank lines', () => {
  assert.equal(
    normalizeOcrText('  Todo: send report  \r\n\r\n\r\n\tCall  Alex   tomorrow \r\n'),
    'Todo: send report\n\nCall Alex tomorrow',
  )
})

test('keeps single blank lines between OCR paragraphs', () => {
  assert.equal(
    normalizeOcrText('Action items:\n\n\n\n- Send report\n\n- Book room\n\n'),
    'Action items:\n\n- Send report\n\n- Book room',
  )
})

test('returns an empty string for empty or whitespace-only OCR output', () => {
  assert.equal(normalizeOcrText(''), '')
  assert.equal(normalizeOcrText('  \n\t\n  '), '')
})

test('formats known OCR errors with their user-facing guidance', () => {
  const error = new OcrError(
    'language-load',
    'Could not load the English OCR language data. Check your connection.',
  )
  assert.equal(formatOcrError(error), error.message)
  assert.equal(formatOcrError(new OcrError('engine-load', 'Engine unavailable.')), 'Engine unavailable.')
})

test('classifies generic OCR failures without leaking raw internals', () => {
  assert.match(formatOcrError(new Error('out of memory while allocating')), /Not enough browser memory/i)
  assert.match(formatOcrError(new Error('network request failed')), /CDN|internet connection/i)
  assert.match(formatOcrError(new Error('unexpected decoder fault')), /Text recognition failed/i)
})
