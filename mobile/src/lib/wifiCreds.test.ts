import test from 'node:test'
import assert from 'node:assert/strict'
import { addError, credsError, describeReply, encodeCreds, encodeNetworks, MAX_NETWORKS, withNetwork } from './wifiCreds.ts'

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

test('encodeNetworks joins every network with NUL', () => {
  const list = [{ ssid: 'home', password: 'password1' }, { ssid: 'gym', password: '' }, { ssid: 'nhà', password: 'p@ss:word' }]
  assert.deepEqual(Buffer.from(encodeNetworks(list), 'base64'), Buffer.from('home\0password1\0gym\0\0nhà\0p@ss:word', 'utf8'))
})

test('the list is capped and names are unique', () => {
  const full = Array.from({ length: MAX_NETWORKS }, (_, i) => ({ ssid: `n${i}`, password: 'password1' }))
  assert.ok(addError(full, 'extra', 'password1'))
  assert.equal(addError(full.slice(1), 'extra', 'password1'), null)
  const updated = withNetwork(full, 'n2', 'newpassword')
  assert.equal(updated.length, MAX_NETWORKS)
  assert.equal(updated[2].password, 'newpassword')
})

test('describeReply reads the tracker status', () => {
  assert.ok(describeReply('ok:home').ok)
  assert.match(describeReply('ok:home').text, /home/)
  assert.ok(!describeReply('wrongpw:gym').ok)
  assert.ok(describeReply('saved').ok)
  assert.ok(!describeReply('bad').ok)
  assert.ok(!describeReply('???').ok)
})
