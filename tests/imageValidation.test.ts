import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  ImageValidationError,
  MAX_IMAGE_BYTES,
  formatImageValidationError,
  validateImageFile,
} from '../src/lib/screenshot-tasks/imageValidation.ts'

function fileWithBytes(name: string, type: string, bytes: number[]): File {
  return new File([new Uint8Array(bytes)], name, { type })
}

describe('validateImageFile', () => {
  it('rejects empty files', async () => {
    const file = fileWithBytes('empty.png', 'image/png', [])
    await assert.rejects(validateImageFile(file), (error: unknown) => {
      assert.ok(error instanceof ImageValidationError)
      assert.equal(error.code, 'empty')
      return true
    })
  })

  it('rejects unsupported MIME types even with an image extension', async () => {
    const file = fileWithBytes('animation.gif', 'image/gif', [0x47, 0x49, 0x46, 0x38])
    await assert.rejects(validateImageFile(file), (error: unknown) => {
      assert.ok(error instanceof ImageValidationError)
      assert.equal(error.code, 'type')
      return true
    })
  })

  it('rejects files over the size limit before decoding', async () => {
    const file = new File([new Uint8Array(MAX_IMAGE_BYTES + 1)], 'huge.png', {
      type: 'image/png',
    })
    await assert.rejects(validateImageFile(file), (error: unknown) => {
      assert.ok(error instanceof ImageValidationError)
      assert.equal(error.code, 'size')
      return true
    })
  })

  it('rejects spoofed files that do not contain a PNG, JPEG, or WebP signature', async () => {
    const file = fileWithBytes('fake.png', 'image/png', [0x3c, 0x73, 0x76, 0x67])
    await assert.rejects(validateImageFile(file), (error: unknown) => {
      assert.ok(error instanceof ImageValidationError)
      assert.equal(error.code, 'type')
      assert.match(error.message, /not a valid PNG, JPG, or WebP/i)
      return true
    })
  })

  it('accepts supported signatures with no MIME type and reaches decoding', async () => {
    const jpeg = fileWithBytes('screenshot.jpg', '', [0xff, 0xd8, 0xff, 0xe0])
    await assert.rejects(validateImageFile(jpeg), (error: unknown) => {
      assert.ok(error instanceof ImageValidationError)
      assert.equal(error.code, 'decode')
      return true
    })
  })

  it('respects an already-aborted signal', async () => {
    const controller = new AbortController()
    controller.abort()
    const file = fileWithBytes('shot.png', 'image/png', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    await assert.rejects(validateImageFile(file, { signal: controller.signal }), (error: unknown) => {
      assert.ok(error instanceof DOMException)
      assert.equal(error.name, 'AbortError')
      return true
    })
  })

  it('formats known and unknown errors safely', () => {
    assert.equal(
      formatImageValidationError(new ImageValidationError('size', 'Too large.')),
      'Too large.',
    )
    assert.match(formatImageValidationError(new Error('Unexpected.')), /Unexpected/)
    assert.match(formatImageValidationError(null), /Could not read this image/)
  })
})
