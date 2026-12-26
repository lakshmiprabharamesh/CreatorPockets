export function createAbortError(message = 'Note processing cancelled.'): DOMException {
  return new DOMException(message, 'AbortError')
}

export function createTimeoutError(message = 'Note processing timed out.'): DOMException {
  return new DOMException(message, 'TimeoutError')
}

export function isAbortError(error: unknown): boolean {
  if (typeof DOMException !== 'undefined' && error instanceof DOMException) {
    return error.name === 'AbortError'
  }
  return error instanceof Error && error.name === 'AbortError'
}

export function isTimeoutError(error: unknown): boolean {
  if (typeof DOMException !== 'undefined' && error instanceof DOMException) {
    return error.name === 'TimeoutError'
  }
  return error instanceof Error && error.name === 'TimeoutError'
}

export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw createAbortError()
}
