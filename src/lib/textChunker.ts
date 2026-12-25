/** Count words in a string after trimming whitespace. */
export function countWords(text: string): number {
  const trimmed = text.trim()
  if (!trimmed) return 0
  return trimmed.split(/\s+/).length
}

/**
 * Split long text into natural, manageable chunks for speech synthesis or TTS
 * generation without cutting mid-word whenever avoidable.
 */
export function splitTextIntoChunks(text: string, maxChars = 260): string[] {
  const normalized = text
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

  if (!normalized) return []
  if (normalized.length <= maxChars) return [normalized]

  const paragraphs = normalized.split(/\n{2,}/)
  const units: string[] = []

  for (const paragraph of paragraphs) {
    const cleanPara = paragraph.replace(/\n+/g, ' ').trim()
    if (!cleanPara) continue
    if (cleanPara.length <= maxChars) {
      units.push(cleanPara)
      continue
    }

    // Split overly long paragraphs into sentences
    const sentences = cleanPara.match(/[^.!?;:]+(?:[.!?;:]+["'”’)]*|$)/g) ?? [
      cleanPara,
    ]
    for (const rawSentence of sentences) {
      const sentence = rawSentence.trim()
      if (!sentence) continue
      if (sentence.length <= maxChars) {
        units.push(sentence)
        continue
      }

      // Split overly long sentences on commas, then words
      const clauses = sentence.split(/(?<=,)\s+/)
      for (const rawClause of clauses) {
        const clause = rawClause.trim()
        if (!clause) continue
        if (clause.length <= maxChars) {
          units.push(clause)
          continue
        }

        const words = clause.split(/\s+/)
        let current = ''
        for (const word of words) {
          if (!current) {
            if (word.length <= maxChars) {
              current = word
            } else {
              // Hard split a single pathological token longer than maxChars
              for (let i = 0; i < word.length; i += maxChars) {
                units.push(word.slice(i, i + maxChars))
              }
            }
          } else if (current.length + 1 + word.length <= maxChars) {
            current = `${current} ${word}`
          } else {
            units.push(current)
            if (word.length <= maxChars) {
              current = word
            } else {
              for (let i = 0; i < word.length; i += maxChars) {
                units.push(word.slice(i, i + maxChars))
              }
              current = ''
            }
          }
        }
        if (current) units.push(current)
      }
    }
  }

  // Merge adjacent short units up to maxChars for smoother prosody
  const chunks: string[] = []
  let buffer = ''

  for (const unit of units) {
    if (!buffer) {
      buffer = unit
    } else if (buffer.length + 1 + unit.length <= maxChars) {
      buffer = `${buffer} ${unit}`
    } else {
      chunks.push(buffer)
      buffer = unit
    }
  }
  if (buffer) chunks.push(buffer)

  return chunks
}
