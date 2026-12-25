export function isSpeechSynthesisSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  )
}

/**
 * Sort voices so local (on-device) system voices come first, followed by
 * default/English voices and then alphabetical order.
 */
export function sortVoicesPreferLocal(
  voices: SpeechSynthesisVoice[],
): SpeechSynthesisVoice[] {
  return [...voices].sort((a, b) => {
    if (a.localService !== b.localService) {
      return a.localService ? -1 : 1
    }
    const aEn = a.lang.toLowerCase().startsWith('en')
    const bEn = b.lang.toLowerCase().startsWith('en')
    if (aEn !== bEn) {
      return aEn ? -1 : 1
    }
    if (a.default !== b.default) {
      return a.default ? -1 : 1
    }
    return a.name.localeCompare(b.name)
  })
}

export function pickPreferredVoice(
  voices: SpeechSynthesisVoice[],
): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null
  const sorted = sortVoicesPreferLocal(voices)
  return (
    sorted.find((v) => v.localService && v.default) ??
    sorted.find((v) => v.localService && v.lang.toLowerCase().startsWith('en')) ??
    sorted.find((v) => v.localService) ??
    sorted.find((v) => v.default) ??
    sorted[0]
  )
}
