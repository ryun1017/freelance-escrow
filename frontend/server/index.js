const express = require('express')
const cors = require('cors')
const { randomBytes } = require('node:crypto')
const { PinataSDK } = require('pinata')
const { createPublicClient, getAddress, http, isAddress, verifyMessage } = require('viem')
require('dotenv').config()

const app = express()
const PORT = 3001
const PINATA_JWT = process.env.PINATA_JWT?.trim()
const CHAIN_ID = 31337
const RPC_URL = 'http://127.0.0.1:8545'
const CONTRACT_ADDRESS = '0x5FbDB2315678afecb367f032d93F642f64180aa3'
const ABI = require('../src/contracts/escrowAbi.json')
const MAX_FILE_SIZE = 10 * 1024 * 1024
const ALLOWED_MIME_TYPES = [
  'text/plain',
  'application/pdf',
  'image/png',
  'image/jpeg',
  'application/json',
  'application/zip',
  'application/x-zip-compressed',
]
const allowedOrigins = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]

if (!PINATA_JWT) {
  console.error('PINATA_JWT is missing from server/.env')
  process.exit(1)
}

const pinata = new PinataSDK({ pinataJwt: PINATA_JWT })
const publicClient = createPublicClient({ transport: http(RPC_URL) })
const challenges = new Map()

function rateLimit(maxRequests, windowMs) {
  const requests = new Map()
  return (req, res, next) => {
    const now = Date.now()
    const key = req.ip || req.socket.remoteAddress || 'unknown'
    const current = requests.get(key)
    if (!current || now >= current.resetAt) {
      requests.set(key, { count: 1, resetAt: now + windowMs })
      return next()
    }
    if (current.count >= maxRequests) {
      res.set('Retry-After', String(Math.ceil((current.resetAt - now) / 1000)))
      return res.status(429).json({ error: 'Too many requests. Try again later.' })
    }
    current.count += 1
    next()
  }
}

app.use(cors({ origin: allowedOrigins }))
app.use(express.json({ limit: '4kb' }))

app.get('/health', (_req, res) => res.json({ status: 'ok' }))

// Origin checking is defense in depth; wallet signatures are the authentication.
app.use('/api/pinata', (req, res, next) => {
  if (!allowedOrigins.includes(req.get('origin'))) {
    return res.status(403).json({ error: 'Origin not allowed.' })
  }
  next()
})

app.post('/api/pinata/challenge', rateLimit(10, 60_000), async (req, res) => {
  const { address, agreementId } = req.body || {}
  if (!isAddress(address) || !Number.isSafeInteger(agreementId) || agreementId < 1) {
    return res.status(400).json({ error: 'Invalid wallet or agreement ID.' })
  }

  try {
    if (await publicClient.getChainId() !== CHAIN_ID) {
      return res.status(503).json({ error: 'Hardhat Local network is unavailable.' })
    }
    const [agreement] = await publicClient.readContract({
      address: CONTRACT_ADDRESS,
      abi: ABI,
      functionName: 'getAgreement',
      args: [BigInt(agreementId)],
    })

    if (agreement.freelancer.toLowerCase() !== address.toLowerCase()) {
      return res.status(403).json({ error: 'Only this agreement freelancer can upload evidence.' })
    }

    const normalizedAddress = getAddress(address)
    const nonce = randomBytes(24).toString('hex')
    const expiresAt = Date.now() + 120_000
    const message = [
      'FreelanceEscrow evidence upload authorization',
      `Origin: ${req.get('origin')}`,
      `Chain ID: ${CHAIN_ID}`,
      `Contract: ${CONTRACT_ADDRESS}`,
      `Agreement ID: ${agreementId}`,
      `Wallet: ${normalizedAddress}`,
      `Nonce: ${nonce}`,
      `Expires: ${new Date(expiresAt).toISOString()}`,
      'This signature does not send a blockchain transaction.',
    ].join('\n')

    for (const [key, value] of challenges) {
      if (value.expiresAt <= Date.now()) challenges.delete(key)
    }
    if (challenges.size >= 1000) {
      return res.status(429).json({ error: 'Too many pending authorizations.' })
    }
    challenges.set(nonce, { normalizedAddress, agreementId, message, expiresAt })
    res.json({ nonce, message })
  } catch (err) {
    console.error('Cannot verify freelancer on Hardhat:', err.message)
    res.status(503).json({ error: 'Could not verify the agreement on Hardhat Local.' })
  }
})

app.post('/api/pinata/signed-url', rateLimit(5, 60_000), async (req, res) => {
  const { address, agreementId, nonce, signature } = req.body || {}
  if (
    !isAddress(address) ||
    !Number.isSafeInteger(agreementId) ||
    agreementId < 1 ||
    typeof nonce !== 'string' ||
    typeof signature !== 'string' ||
    !/^0x[0-9a-fA-F]{130}$/.test(signature)
  ) {
    return res.status(400).json({ error: 'Invalid authorization request.' })
  }

  const challenge = challenges.get(nonce)
  if (!challenge) return res.status(401).json({ error: 'Missing or used upload authorization.' })
  // Delete before asynchronous verification so a nonce cannot be raced/replayed.
  challenges.delete(nonce)
  if (
    challenge.expiresAt <= Date.now() ||
    challenge.normalizedAddress.toLowerCase() !== address.toLowerCase() ||
    challenge.agreementId !== agreementId
  ) {
    return res.status(401).json({ error: 'Upload authorization has expired or does not match.' })
  }

  try {
    const validSignature = await verifyMessage({
      address: challenge.normalizedAddress,
      message: challenge.message,
      signature,
    })
    if (!validSignature) return res.status(401).json({ error: 'Invalid wallet signature.' })

    const url = await pinata.upload.public.createSignedURL({
      expires: 60,
      maxFileSize: MAX_FILE_SIZE,
      mimeTypes: ALLOWED_MIME_TYPES,
    })
    res.json({ url })
  } catch (err) {
    console.error('Could not create Pinata signed URL:', err.message)
    res.status(502).json({ error: 'Could not create a signed upload URL.' })
  }
})

app.listen(PORT, '127.0.0.1', () => {
  console.log(`Pinata server running at http://127.0.0.1:${PORT}`)
})
