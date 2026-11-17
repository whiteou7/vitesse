import test from 'node:test'
import assert from 'node:assert/strict'
import { credsError, encodeCreds } from './wifiCreds.ts'

test('credsError follows the tracker rules', () => {
  assert.equal(credsError('home', 'password1'), null)
  assert.equal(credsError('cafe', ''), null) // open network
  assert.ok(credsError('', 'password1'))
  assert.ok(credsError('home', 'short'))
  assert.ok(credsError('x'.repeat(33), 'password1'))
  assert.ok(credsError('é'.repeat(17), 'password1')) // 34 bytes
  assert.ok(credsError('home', 'x'.repeat(64)))
})

test('encodeCreds is base64 of utf-8 ssid, NUL, password', () => {
  assert.deepEqual(Buffer.from(encodeCreds('nhà', 'pass'), 'base64'), Buffer.from('nhà\0pass', 'utf8'))
})
