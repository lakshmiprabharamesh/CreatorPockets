export const MAX_IMAGE_BYTES = 15 * 1024 * 1024
export const MAX_IMAGE_DIMENSION = 12_000
export const MAX_IMAGE_PIXELS = 25_000_000
export const MIN_IMAGE_DIMENSION = 16

export const IMAGE_ACCEPT_ATTRIBUTE = 'image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp'

export const IMAGE_FORMAT_HINT =
  'PNG, JPG, JPEG, or WebP up to 15 MB and 25 megapixels.'

export type ImageValidationErrorCode =
  | 'empty'
  | 'type'
  | 'size'
  | 'decode'
  | 'dimensions'
  | 'too-small'
  | 'read'

export class ImageValidationError extends Error {
  code: ImageValidationErrorCode

  constructor(code: ImageValidationErrorCode, message: string) {
    super(message)
    this.name = 'ImageValidationError'
    this.code = code
  }
}

const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp'])
const ALLOWED_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp'])

export interface ValidatedImage {
  width: number
  height: number
}

export interface ImageValidationOptions {
  signal?: AbortSignal
}

function getExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.')
  if (dot < 0 || dot === fileName.length - 1) return ''
  return fileName.slice(dot + 1).toLowerCase()
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) {
    throw new DOMException('Image validation cancelled.', 'AbortError')
  }
}

async function hasSupportedSignature(file: File, signal?: AbortSignal): Promise<boolean> {
  let bytes: Uint8Array
  try {
    const buffer = await file.slice(0, 12).arrayBuffer()
    throwIfAborted(signal)
    bytes = new Uint8Array(buffer)
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ImageValidationError(
      'read',
      'Could not read this file from your device. Try selecting it again.',
    )
  }

  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return true
  }

  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return true
  }

  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return true
  }

  return false
}

async function decodeDimensions(blob: Blob): Promise<ValidatedImage> {
  if (typeof createImageBitmap === 'function') {
    let bitmap: ImageBitmap | null = null
    try {
      bitmap = await createImageBitmap(blob)
      const width = bitmap.width
      const height = bitmap.height
      return { width, height }
    } catch {
      throw new ImageValidationError(
        'decode',
        'This image could not be decoded. It may be corrupt, incomplete, or not a supported PNG, JPG, or WebP file.',
      )
    } finally {
      bitmap?.close()
    }
  }

  if (typeof Image !== 'undefined' && typeof URL !== 'undefined') {
    return new Promise<ValidatedImage>((resolve, reject) => {
      const url = URL.createObjectURL(blob)
      const image = new Image()
      image.onload = () => {
        URL.revokeObjectURL(url)
        resolve({ width: image.naturalWidth, height: image.naturalHeight })
      }
      image.onerror = () => {
        URL.revokeObjectURL(url)
        reject(
          new ImageValidationError(
            'decode',
            'This image could not be decoded. It may be corrupt, incomplete, or not a supported PNG, JPG, or WebP file.',
          ),
        )
      }
      image.src = url
    })
  }

  throw new ImageValidationError(
    'decode',
    'This browser could not decode the image. Try a current version of Chrome, Edge, Firefox, or Safari.',
  )
}

function validateDimensions(width: number, height: number): void {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new ImageValidationError(
      'decode',
      'This image has no readable dimensions. It may be corrupt or incomplete.',
    )
  }

  if (width < MIN_IMAGE_DIMENSION || height < MIN_IMAGE_DIMENSION) {
    throw new ImageValidationError(
      'too-small',
      `This image is too small to read reliably (${width} × ${height} px). Use a screenshot at least ${MIN_IMAGE_DIMENSION} px wide and tall.`,
    )
  }

  if (width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION) {
    throw new ImageValidationError(
      'dimensions',
      `This image is too large to process safely (${width} × ${height} px). The maximum side length is ${MAX_IMAGE_DIMENSION.toLocaleString('en-US')} px. Crop or resize the screenshot and try again.`,
    )
  }

  if (width * height > MAX_IMAGE_PIXELS) {
    throw new ImageValidationError(
      'dimensions',
      `This image has too many pixels to process safely (${width} × ${height} px). The limit is ${(MAX_IMAGE_PIXELS / 1_000_000).toFixed(0)} megapixels. Crop or resize the screenshot and try again.`,
    )
  }
}

export async function validateImageFile(
  file: File,
  options: ImageValidationOptions = {},
): Promise<ValidatedImage> {
  const { signal } = options
  throwIfAborted(signal)

  if (!file || file.size === 0) {
    throw new ImageValidationError(
      'empty',
      'This file is empty. Choose a PNG, JPG, or WebP screenshot that contains an image.',
    )
  }

  if (file.size > MAX_IMAGE_BYTES) {
    throw new ImageValidationError(
      'size',
      `This file is larger than 15 MB. Resize or crop the screenshot, or save it as a compressed JPG or WebP, then try again.`,
    )
  }

  const mime = (file.type || '').split(';')[0].trim().toLowerCase()
  const extension = getExtension(file.name || '')

  if (mime && !ALLOWED_MIME_TYPES.has(mime)) {
    throw new ImageValidationError(
      'type',
      'Unsupported file type. Upload a PNG, JPG, JPEG, or WebP image. Other image formats and documents are not supported.',
    )
  }

  if (!mime && !ALLOWED_EXTENSIONS.has(extension)) {
    throw new ImageValidationError(
      'type',
      'Unsupported file type. Upload a PNG, JPG, JPEG, or WebP image. Other image formats and documents are not supported.',
    )
  }

  const signatureMatches = await hasSupportedSignature(file, signal)
  if (!signatureMatches) {
    throw new ImageValidationError(
      'type',
      'This file is not a valid PNG, JPG, or WebP image, even if its name suggests otherwise. Export the screenshot again and retry.',
    )
  }

  const dimensions = await decodeDimensions(file)
  throwIfAborted(signal)
  validateDimensions(dimensions.width, dimensions.height)

  return dimensions
}

export function formatImageValidationError(error: unknown): string {
  if (error instanceof ImageValidationError) return error.message
  if (error instanceof DOMException && error.name === 'AbortError') return 'Image check was cancelled.'
  if (error instanceof Error && error.message) return error.message
  return 'Could not read this image. Try selecting it again or use a different screenshot.'
}
