import assert from 'node:assert/strict'
import test from 'node:test'
import { isPublicAddress, normalizeTargetUrl, UnsafeUrlError } from './urlSafety.js'

test('normalizes a bare hostname to HTTPS and strips fragments', () => {
  const url = normalizeTargetUrl('example.com/page#section')
  assert.equal(url.toString(), 'https://example.com/page')
})

test('rejects unsupported schemes, credentials, and nonstandard ports', () => {
  assert.throws(() => normalizeTargetUrl('file:///etc/passwd'), UnsafeUrlError)
  assert.throws(() => normalizeTargetUrl('https://user:pass@example.com'), UnsafeUrlError)
  assert.throws(() => normalizeTargetUrl('https://example.com:8080'), UnsafeUrlError)
})

test('rejects local and internal hostnames before DNS resolution', () => {
  assert.throws(() => normalizeTargetUrl('http://localhost'), UnsafeUrlError)
  assert.throws(() => normalizeTargetUrl('https://service.internal'), UnsafeUrlError)
})

test('distinguishes public addresses from private, local, and reserved addresses', () => {
  assert.equal(isPublicAddress('8.8.8.8'), true)
  assert.equal(isPublicAddress('2606:4700:4700::1111'), true)
  assert.equal(isPublicAddress('127.0.0.1'), false)
  assert.equal(isPublicAddress('192.168.1.1'), false)
  assert.equal(isPublicAddress('169.254.10.20'), false)
  assert.equal(isPublicAddress('::1'), false)
  assert.equal(isPublicAddress('not-an-address'), false)
})
