const express = require('express')
const cors = require('cors')
const { randomBytes } = require('node:crypto')
const { PinataSDK } = require('pinata')
const {
  BaseError, ContractFunctionRevertedError, createPublicClient, getAddress, http,
  isAddress, verifyMessage,
} = require('viem')

const PORT = 3001
const CHAIN_ID = 31337
const RPC_URL = 'http://127.0.0.1:8545'
const CONTRACT_ADDRESS = '0x5FbDB2315678afecb367f032d93F642f64180aa3'
const ABI = require('../src/contracts/escrowAbi.json')
const MAX_FILE_SIZE = 10 * 1024 * 1024
const CHALLENGE_TTL_MS = 120_000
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

function rateLimit(maxRequests, windowMs, now) {
  const requests = new Map()
  return (req, res, next) => {
    const timestamp = now()
    const key = req.ip || req.socket.remoteAddress || 'unknown'
    const current = requests.get(key)
    if (!current || timestamp >= current.resetAt) {
      requests.set(key, { count: 1, resetAt: timestamp + windowMs })
      return next()
    }
    if (current.count >= maxRequests) {
      res.set('Retry-After', String(Math.ceil((current.resetAt - timestamp) / 1000)))
      return res.status(429).json({ error: 'Too many requests. Try again later.' })
    }
    current.count += 1
    next()
  }
}

const agreementNotFound = {
  status: 404, reason: 'agreement_not_found', error: 'Agreement not found.',
}

const milestoneNotFound = {
  status: 404, reason: 'milestone_not_found', error: 'Milestone not found.',
}

const invalidOnChainData = {
  status: 503, reason: 'invalid_chain_data',
  error: 'Could not verify the agreement on Hardhat Local.',
}

function getEnumValue(value, max) {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max) {
    return value
  }
  if (typeof value === 'bigint' && value >= 0n && value <= BigInt(max)) {
    return Number(value)
  }
  return null
}

async function getAuthorizationFailure(publicClient, agreementId, milestoneId, address) {
  const id = BigInt(agreementId)
  try {
    if (await publicClient.getChainId() !== CHAIN_ID) {
      return {
        status: 503, reason: 'chain_mismatch', error: 'Hardhat Local network is unavailable.',
      }
    }

    const result = await publicClient.readContract({
      address: CONTRACT_ADDRESS,
      abi: ABI,
      functionName: 'getAgreement',
      args: [id],
    })

    if (!Array.isArray(result) || result.length !== 2) return invalidOnChainData
    const [agreement, milestones] = result
    if (!agreement || typeof agreement !== 'object' || typeof agreement.id !== 'bigint') {
      return invalidOnChainData
    }
    if (agreement.id !== id) return agreementNotFound
    if (
      typeof agreement.freelancer !== 'string' ||
      !Array.isArray(milestones)
    ) return invalidOnChainData

    if (agreement.freelancer.toLowerCase() !== address.toLowerCase()) {
      return {
        status: 403,
        reason: 'freelancer_mismatch',
        error: 'Only this agreement freelancer can upload evidence.',
      }
    }

    const agreementState = getEnumValue(agreement.state, 3)
    if (agreementState === null) return invalidOnChainData
    if (agreementState !== 0 && agreementState !== 1) {
      return {
        status: 403,
        reason: 'agreement_ineligible',
        error: 'Agreement does not accept evidence uploads.',
      }
    }

    const milestone = milestones[milestoneId]
    if (milestone === undefined) return milestoneNotFound
    if (!milestone || typeof milestone !== 'object') return invalidOnChainData

    const milestoneState = getEnumValue(milestone.state, 4)
    if (milestoneState === null) return invalidOnChainData
    if (milestoneState !== 0 && milestoneState !== 1) {
      return {
        status: 403,
        reason: 'milestone_ineligible',
        error: 'Milestone does not accept evidence uploads.',
      }
    }

    return null
  } catch (err) {
    if (err instanceof BaseError && err.walk((cause) =>
      cause instanceof ContractFunctionRevertedError && cause.data?.errorName === 'AgreementNotFound'
    )) {
      return agreementNotFound
    }
    return {
      status: 503,
      reason: 'rpc_failure',
      error: 'Could not verify the agreement on Hardhat Local.',
    }
  }
}

function createApp({ publicClient, pinata, now = Date.now, logger = console }) {
  const app = express()
  const challenges = new Map()

  function rejectAuthorization(res, stage, { status, reason, error }) {
    if (status === 503) {
      logger.error('Upload RPC verification failed.', { stage, reason })
    } else {
      logger.warn('Upload authorization denied.', { stage, reason })
    }
    return res.status(status).json({ error })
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

  app.post('/api/pinata/challenge', rateLimit(10, 60_000, now), async (req, res) => {
    const { address, agreementId, milestoneId } = req.body || {}
    if (typeof address !== 'string' || !isAddress(address) ||
      !Number.isSafeInteger(agreementId) || agreementId < 1 ||
      !Number.isSafeInteger(milestoneId) || milestoneId < 0) {
      return res.status(400).json({ error: 'Invalid wallet, agreement ID, or milestone ID.' })
    }

    const normalizedAddress = getAddress(address)
    const failure = await getAuthorizationFailure(
      publicClient, agreementId, milestoneId, normalizedAddress,
    )
    if (failure) return rejectAuthorization(res, 'challenge', failure)

    const origin = req.get('origin')
    const nonce = randomBytes(24).toString('hex')
    const issuedAt = now()
    const expiresAt = issuedAt + CHALLENGE_TTL_MS
    const message = [
      'FreelanceEscrow evidence upload authorization',
      `Origin: ${origin}`,
      `Chain ID: ${CHAIN_ID}`,
      `Contract: ${CONTRACT_ADDRESS}`,
      `Agreement ID: ${agreementId}`,
      `Milestone ID: ${milestoneId}`,
      `Wallet: ${normalizedAddress}`,
      `Nonce: ${nonce}`,
      `Expires: ${new Date(expiresAt).toISOString()}`,
      'This signature does not send a blockchain transaction.',
    ].join('\n')

    for (const [key, value] of challenges) {
      if (value.expiresAt <= issuedAt) challenges.delete(key)
    }
    if (challenges.size >= 1000) {
      return res.status(429).json({ error: 'Too many pending authorizations.' })
    }
    challenges.set(nonce, {
      normalizedAddress, agreementId, milestoneId, origin, message, expiresAt,
    })
    res.json({ nonce, message })
  })

  app.post('/api/pinata/signed-url', rateLimit(5, 60_000, now), async (req, res) => {
    const { address, agreementId, milestoneId, nonce, signature } = req.body || {}
    if (
      typeof address !== 'string' ||
      !isAddress(address) ||
      !Number.isSafeInteger(agreementId) ||
      agreementId < 1 ||
      !Number.isSafeInteger(milestoneId) ||
      milestoneId < 0 ||
      typeof nonce !== 'string' ||
      typeof signature !== 'string' ||
      !/^0x[0-9a-fA-F]{130}$/.test(signature)
    ) {
      return res.status(400).json({ error: 'Invalid authorization request.' })
    }

    const challenge = challenges.get(nonce)
    if (!challenge) return res.status(401).json({ error: 'Missing or used upload authorization.' })
    // Delete synchronously so a nonce cannot be raced or replayed, even on failure.
    challenges.delete(nonce)
    if (
      challenge.expiresAt <= now() ||
      challenge.normalizedAddress.toLowerCase() !== address.toLowerCase() ||
      challenge.agreementId !== agreementId ||
      challenge.milestoneId !== milestoneId ||
      challenge.origin !== req.get('origin')
    ) {
      return res.status(401).json({ error: 'Upload authorization has expired or does not match.' })
    }

    const validSignature = await verifyMessage({
      address: challenge.normalizedAddress,
      message: challenge.message,
      signature,
    }).catch(() => false)
    if (!validSignature) return res.status(401).json({ error: 'Invalid wallet signature.' })

    const failure = await getAuthorizationFailure(
      publicClient,
      challenge.agreementId,
      challenge.milestoneId,
      challenge.normalizedAddress,
    )
    if (failure) return rejectAuthorization(res, 'signed-url', failure)
    if (challenge.expiresAt <= now()) {
      return res.status(401).json({ error: 'Upload authorization has expired or does not match.' })
    }

    try {
      const url = await pinata.upload.public.createSignedURL({
        expires: 60,
        maxFileSize: MAX_FILE_SIZE,
        mimeTypes: ALLOWED_MIME_TYPES,
      })
      res.json({ url })
    } catch {
      logger.error('Pinata signed URL creation failed.', { stage: 'signed-url', reason: 'pinata_failure' })
      res.status(502).json({ error: 'Could not create a signed upload URL.' })
    }
  })

  app.use((err, _req, res, _next) => {
    // Do not let Express's default handler print parser errors containing request data.
    if ([400, 413, 415].includes(err.status)) {
      return res.status(err.status).json({ error: 'Invalid request body.' })
    }
    logger.error('Unexpected upload server error.', { reason: 'server_failure' })
    res.status(500).json({ error: 'Internal server error.' })
  })

  return app
}

if (require.main === module) {
  require('dotenv').config({ quiet: true })
  const pinataJwt = process.env.PINATA_JWT?.trim()
  if (!pinataJwt) {
    console.error('PINATA_JWT is missing from server/.env')
    process.exit(1)
  }

  const pinata = new PinataSDK({ pinataJwt })
  const publicClient = createPublicClient({ transport: http(RPC_URL) })
  createApp({ pinata, publicClient }).listen(PORT, '127.0.0.1', () => {
    console.log(`Pinata server running at http://127.0.0.1:${PORT}`)
  })
}

module.exports = { createApp }
