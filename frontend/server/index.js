
const express = require('express')
const cors = require('cors')
require('dotenv').config()

const { PinataSDK } = require('pinata')

const app = express()
const PORT = 3001

const jwt = process.env.PINATA_JWT?.trim()

if (!jwt) {
  console.error('PINATA_JWT is missing from server/.env')
  process.exit(1)
}

const pinata = new PinataSDK({
  pinataJwt: jwt,
})

const allowedOrigins = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]

app.use(cors({ origin: allowedOrigins }))

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' })
})

app.post('/api/pinata/signed-url', async (req, res) => {
  const origin = req.get('origin')

  if (origin && !allowedOrigins.includes(origin)) {
    return res.status(403).json({
      error: 'Origin not allowed.',
    })
  }

  try {
    const url = await pinata.upload.public.createSignedURL({
      expires: 180,
    })

    res.json({ url })
  } catch {
    console.error('Could not create Pinata signed upload URL.')

    res.status(502).json({
      error: 'Could not create a signed upload URL.',
    })
  }
})

app.listen(PORT, '127.0.0.1', () => {
  console.log(`Pinata server running at http://127.0.0.1:${PORT}`)
})
