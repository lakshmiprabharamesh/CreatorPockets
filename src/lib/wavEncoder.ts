/**
 * Combine one or more mono Float32Array PCM buffers (values in [-1, 1]) into a
 * valid 16-bit signed linear PCM RIFF/WAVE Blob, with optional silence gaps
 * between chunks.
 */
export function encodeWavFromFloat32Chunks(
  chunks: Float32Array[],
  sampleRate: number,
  gapSeconds = 0.22,
): Blob {
  const safeSampleRate = Math.max(8000, Math.round(sampleRate))
  const gapSamples =
    chunks.length > 1 ? Math.max(0, Math.round(gapSeconds * safeSampleRate)) : 0

  let totalSamples = 0
  for (let i = 0; i < chunks.length; i += 1) {
    totalSamples += chunks[i].length
    if (i < chunks.length - 1) totalSamples += gapSamples
  }

  const numChannels = 1
  const bytesPerSample = 2
  const blockAlign = numChannels * bytesPerSample
  const byteRate = safeSampleRate * blockAlign
  const dataSize = totalSamples * bytesPerSample
  const buffer = new ArrayBuffer(44 + dataSize)
  const view = new DataView(buffer)

  writeAscii(view, 0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  writeAscii(view, 8, 'WAVE')

  writeAscii(view, 12, 'fmt ')
  view.setUint32(16, 16, true) // PCM chunk size
  view.setUint16(20, 1, true) // PCM format (uncompressed integer)
  view.setUint16(22, numChannels, true)
  view.setUint32(24, safeSampleRate, true)
  view.setUint32(28, byteRate, true)
  view.setUint16(32, blockAlign, true)
  view.setUint16(34, 16, true) // bits per sample

  writeAscii(view, 36, 'data')
  view.setUint32(40, dataSize, true)

  let offset = 44
  for (let c = 0; c < chunks.length; c += 1) {
    const samples = chunks[c]
    for (let i = 0; i < samples.length; i += 1) {
      const clamped = Math.max(-1, Math.min(1, samples[i]))
      const int16 = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff)
      view.setInt16(offset, int16, true)
      offset += 2
    }
    if (c < chunks.length - 1 && gapSamples > 0) {
      // ArrayBuffer is zero-initialized, so advancing offset inserts silence
      offset += gapSamples * 2
    }
  }

  return new Blob([buffer], { type: 'audio/wav' })
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i += 1) {
    view.setUint8(offset + i, text.charCodeAt(i))
  }
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const whole = Math.round(seconds)
  const mins = Math.floor(whole / 60)
  const secs = whole % 60
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb.toFixed(1)} KB`
  const mb = kb / 1024
  if (mb < 1024) return `${mb.toFixed(1)} MB`
  return `${(mb / 1024).toFixed(2)} GB`
}
