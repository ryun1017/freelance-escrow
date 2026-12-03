const assert = require('node:assert/strict')
const { once } = require('node:events')
const { setImmediate: nextTurn } = require('node:timers/promises')
const { test } = require('node:test')
const { BaseError, ContractFunctionRevertedError, encodeErrorResult } = require('viem')
const { privateKeyToAccount } = require('viem/accounts')
const { createApp } = require('../index.js')
const abi = require('../../src/contracts/escrowAbi.json')

const origin = 'http://localhost:5173'
const alternateOrigin = 'http://127.0.0.1:5173'
const contract = '0x5FbDB2315678afecb367f032d93F642f64180aa3'
const signedUrl = 'https://uploads.pinata.cloud/test?token=fake-signed-url-token'
// Deterministic test wallets used solely for local message signing.
const [freelancer, client, arbiter, visitor] = [1, 2, 3, 4].map((id) =>
  privateKeyToAccount(`0x${String(id).padStart(64, '0')}`),
)
const agreement = { id: 1n, freelancer: freelancer.address, client: client.address, arbiter: arbiter.address }
const challengeBody = { address: freelancer.address, agreementId: 1 }
const upstreamMarkers = [
  'fake-upstream-jwt',
  'Authorization: Bearer fake-authorization-header',
  'fake-wallet-signature',
  'fake-private-key',
  signedUrl,
]

function missingAgreementError() {
  const data = encodeErrorResult({ abi, errorName: 'AgreementNotFound', args: [1n] })
  return new BaseError('Read failed', {
    cause: new ContractFunctionRevertedError({ abi, data, functionName: 'getAgreement' }),
  })
}

async function fixture(t) {
  const state = {
    time: Date.UTC(2026, 0, 1),
    getChainId: async () => 31337,
    readContract: async () => [agreement, []],
    createSignedURL: async () => signedUrl,
  }
  const publicClient = {
    getChainId: t.mock.fn(() => state.getChainId()),
    readContract: t.mock.fn((options) => state.readContract(options)),
  }
  const createSignedURL = t.mock.fn((options) => state.createSignedURL(options))
  const logger = { error: t.mock.fn(), warn: t.mock.fn() }
  const app = createApp({
    publicClient,
    pinata: { upload: { public: { createSignedURL } } },
    now: () => state.time,
    logger,
  })
  const server = app.listen(0, '127.0.0.1')
  t.after(() => {
    server.closeAllConnections()
    return new Promise((resolve) => server.close(resolve))
  })
  await once(server, 'listening')

  async function post(route, body, requestOrigin = origin) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/pinata/${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: requestOrigin },
      body: typeof body === 'string' ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    })
    return { status: response.status, headers: response.headers, body: await response.json() }
  }

  async function authorization(signer = freelancer) {
    const { status, body } = await post('challenge', challengeBody)
    assert.equal(status, 200)
    return {
      ...challengeBody,
      nonce: body.nonce,
      signature: await signer.signMessage({ message: body.message }),
    }
  }

  return { state, publicClient, createSignedURL, logger, post, authorization }
}

test('authorization: the current Freelancer receives a URL after two checks of server context', async (t) => {
  const { post, state, publicClient, createSignedURL } = await fixture(t)
  const input = { ...challengeBody, chainId: 1, contractAddress: visitor.address, role: 'CLIENT' }
  const challenge = await post('challenge', input)
  assert.equal(challenge.status, 200)
  assert.equal(challenge.headers.get('access-control-allow-origin'), origin)
  const { nonce, message } = challenge.body
  assert.match(nonce, /^[a-f0-9]{48}$/)
  const lines = message.split('\n')
  for (const line of [
    `Origin: ${origin}`, 'Chain ID: 31337', `Contract: ${contract}`, 'Agreement ID: 1',
    `Wallet: ${freelancer.address}`, `Nonce: ${nonce}`,
    `Expires: ${new Date(state.time + 120_000).toISOString()}`,
  ]) assert.ok(lines.includes(line))

  const signature = await freelancer.signMessage({ message })
  const response = await post('signed-url', { ...input, nonce, signature })
  assert.equal(response.status, 200)
  assert.deepEqual(response.body, { url: signedUrl })
  assert.equal(publicClient.getChainId.mock.callCount(), 2)
  assert.deepEqual(publicClient.readContract.mock.calls.map(({ arguments: args }) => args), [
    [{ address: contract, abi, functionName: 'getAgreement', args: [1n] }],
    [{ address: contract, abi, functionName: 'getAgreement', args: [1n] }],
  ])
  assert.deepEqual(createSignedURL.mock.calls.map(({ arguments: args }) => args), [[{
    expires: 60,
    maxFileSize: 10 * 1024 * 1024,
    mimeTypes: [
      'text/plain', 'application/pdf', 'image/png', 'image/jpeg',
      'application/json', 'application/zip', 'application/x-zip-compressed',
    ],
  }]])
})

for (const [role, account] of Object.entries({ Client: client, Arbiter: arbiter, Visitor: visitor })) {
  test(`authorization: ${role} cannot obtain a challenge or Signed URL`, async (t) => {
    const { post, authorization, createSignedURL } = await fixture(t)
    const challenge = await post('challenge', { ...challengeBody, address: account.address })
    assert.equal(challenge.status, 403)
    const payload = await authorization(account)
    assert.equal((await post('signed-url', { ...payload, address: account.address })).status, 401)
    assert.equal(createSignedURL.mock.callCount(), 0)
  })
}

test('authorization: AgreementNotFound is handled at issuance and after challenge signing', async (t) => {
  const { state, post, authorization, createSignedURL } = await fixture(t)
  const payload = await authorization()
  state.readContract = async () => { throw missingAgreementError() }
  for (const [route, body] of [['challenge', challengeBody], ['signed-url', payload]]) {
    const response = await post(route, body)
    assert.equal(response.status, 404)
    assert.deepEqual(response.body, { error: 'Agreement not found.' })
  }
  assert.equal(createSignedURL.mock.callCount(), 0)
})

for (const [description, update, expectedStatus] of [
  ['Agreement no longer authorizes that Freelancer', (s) => {
    s.readContract = async () => [{ ...agreement, freelancer: visitor.address }, []]
  }, 403],
  ['RPC returns a different Agreement', (s) => {
    s.readContract = async () => [{ ...agreement, id: 2n }, []]
  }, 404],
  ['RPC chain changes', (s) => { s.getChainId = async () => 1 }, 503],
  ['RPC chain lookup fails', (s) => {
    s.getChainId = async () => { throw new Error(upstreamMarkers.join('\n')) }
  }, 503],
  ['RPC Agreement lookup fails', (s) => {
    s.readContract = async () => { throw new Error(upstreamMarkers.join('\n')) }
  }, 503],
]) {
  test(`authorization recheck: ${description}`, async (t) => {
    const { state, post, authorization, createSignedURL } = await fixture(t)
    const payload = await authorization()
    update(state)
    assert.equal((await post('signed-url', payload)).status, expectedStatus)
    assert.equal((await post('signed-url', payload)).status, 401)
    assert.equal(createSignedURL.mock.callCount(), 0)
  })
}

for (const [description, overrides, requestOrigin = origin, signer = freelancer] of [
  ['Agreement ID mismatch', { agreementId: 2 }],
  ['allowed but mismatched origin', {}, alternateOrigin],
  ['valid signature from another wallet', {}, origin, visitor],
  ['malformed signature with valid hex length', { signature: `0x${'0'.repeat(130)}` }],
]) {
  test(`authorization context: ${description} is rejected before RPC or Pinata`, async (t) => {
    const { post, authorization, publicClient, createSignedURL } = await fixture(t)
    const payload = { ...await authorization(signer), ...overrides }
    assert.equal((await post('signed-url', payload, requestOrigin)).status, 401)
    assert.equal(publicClient.getChainId.mock.callCount(), 1)
    assert.equal(publicClient.readContract.mock.callCount(), 1)
    assert.equal(createSignedURL.mock.callCount(), 0)
  })
}

test('origin allowlist: either endpoint rejects a disallowed origin', async (t) => {
  const { post, authorization, createSignedURL } = await fixture(t)
  const outside = 'https://example.test'
  const challenge = await post('challenge', challengeBody, outside)
  assert.equal(challenge.status, 403)
  assert.equal(challenge.headers.get('access-control-allow-origin'), null)
  assert.equal((await post('signed-url', await authorization(), outside)).status, 403)
  assert.equal(createSignedURL.mock.callCount(), 0)
})

test('nonce: a successful request consumes its nonce; replay cannot call Pinata', async (t) => {
  const { post, authorization, createSignedURL } = await fixture(t)
  const payload = await authorization()
  assert.equal((await post('signed-url', payload)).status, 200)
  assert.equal((await post('signed-url', payload)).status, 401)
  assert.equal(createSignedURL.mock.callCount(), 1)
})

test('nonce: a concurrent request is rejected while the winner waits for RPC', async (t) => {
  const { state, post, authorization, createSignedURL } = await fixture(t)
  const payload = await authorization()
  let markReading
  const reading = new Promise((resolve) => { markReading = resolve })
  let finishRead
  const rpcResult = new Promise((resolve) => { finishRead = resolve })
  state.readContract = async () => {
    markReading()
    return rpcResult
  }

  const first = post('signed-url', payload)
  try {
    await Promise.race([reading, first.then(() => assert.fail('First request did not wait for RPC'))])
    assert.equal((await post('signed-url', payload)).status, 401)
    assert.equal(createSignedURL.mock.callCount(), 0)
  } finally {
    finishRead([agreement, []])
  }
  assert.equal((await first).status, 200)
  assert.equal(createSignedURL.mock.callCount(), 1)
})

for (const timing of ['before the request', 'during asynchronous RPC verification']) {
  test(`nonce: challenge expiry ${timing} prevents Pinata issuance`, async (t) => {
    const { state, post, authorization, createSignedURL } = await fixture(t)
    const payload = await authorization()
    if (timing === 'before the request') {
      state.time += 120_000
    } else {
      state.time += 119_999
      state.readContract = async () => {
        await nextTurn()
        state.time += 1
        return [agreement, []]
      }
    }
    assert.equal((await post('signed-url', payload)).status, 401)
    assert.equal(createSignedURL.mock.callCount(), 0)
  })
}

test('rate limit: ten challenge requests per minute, with reset and Retry-After', async (t) => {
  const { state, post, publicClient, createSignedURL } = await fixture(t)
  const nonces = new Set()
  for (let i = 0; i < 10; i += 1) {
    const response = await post('challenge', challengeBody)
    assert.equal(response.status, 200)
    nonces.add(response.body.nonce)
  }
  assert.equal(nonces.size, 10)
  const limited = await post('challenge', challengeBody)
  assert.equal(limited.status, 429)
  assert.equal(limited.headers.get('retry-after'), '60')
  assert.equal(publicClient.readContract.mock.callCount(), 10)
  assert.equal(createSignedURL.mock.callCount(), 0)
  state.time += 60_000
  assert.equal((await post('challenge', challengeBody)).status, 200)
})

test('rate limit: six valid challenges still allow only five Signed URL requests per minute', async (t) => {
  const { state, post, authorization, createSignedURL } = await fixture(t)
  for (let i = 0; i < 5; i += 1) {
    assert.equal((await post('signed-url', await authorization())).status, 200)
  }
  const sixth = await authorization()
  const limited = await post('signed-url', sixth)
  assert.equal(limited.status, 429)
  assert.equal(limited.headers.get('retry-after'), '60')
  assert.equal(createSignedURL.mock.callCount(), 5)
  state.time += 60_000
  assert.equal((await post('signed-url', sixth)).status, 200)
  assert.equal(createSignedURL.mock.callCount(), 6)
})

test('logging: Pinata failure returns a fixed 502 and the consumed nonce cannot be used again', async (t) => {
  const { state, post, authorization, logger, createSignedURL } = await fixture(t)
  const payload = await authorization()
  state.createSignedURL = async () => {
    throw new Error([...upstreamMarkers, payload.signature].join('\n'))
  }
  const response = await post('signed-url', payload)
  assert.equal(response.status, 502)
  assert.deepEqual(response.body, { error: 'Could not create a signed upload URL.' })
  assert.deepEqual(logger.error.mock.calls.map(({ arguments: args }) => args), [[
    'Pinata signed URL creation failed.', { stage: 'signed-url', reason: 'pinata_failure' },
  ]])
  assert.equal(logger.warn.mock.callCount(), 0)
  assert.equal((await post('signed-url', payload)).status, 401)
  assert.equal(createSignedURL.mock.callCount(), 1)
})

test('logging: RPC and authorization failures use distinct fixed messages and safe metadata', async (t) => {
  const { state, post, authorization, logger, createSignedURL } = await fixture(t)
  const payload = await authorization()
  state.readContract = async () => { throw new Error(upstreamMarkers.join('\n')) }
  const response = await post('signed-url', payload)
  assert.equal(response.status, 503)
  assert.deepEqual(response.body, { error: 'Could not verify the agreement on Hardhat Local.' })
  assert.deepEqual(logger.error.mock.calls.map(({ arguments: args }) => args), [[
    'Upload RPC verification failed.', { stage: 'signed-url', reason: 'rpc_failure' },
  ]])
  state.readContract = async () => [agreement, []]
  assert.equal((await post('challenge', { ...challengeBody, address: client.address })).status, 403)
  assert.deepEqual(logger.warn.mock.calls.map(({ arguments: args }) => args), [[
    'Upload authorization denied.', { stage: 'challenge', reason: 'freelancer_mismatch' },
  ]])
  assert.equal(createSignedURL.mock.callCount(), 0)
})

test('logging: malformed JSON containing a credential marker is never echoed', async (t) => {
  const { post, logger, createSignedURL } = await fixture(t)
  const response = await post('signed-url', '{"signature": FAKE_SECRET_MARKER}')
  assert.equal(response.status, 400)
  assert.deepEqual(response.body, { error: 'Invalid request body.' })
  assert.equal(logger.error.mock.callCount(), 0)
  assert.equal(logger.warn.mock.callCount(), 0)
  assert.equal(createSignedURL.mock.callCount(), 0)
})
