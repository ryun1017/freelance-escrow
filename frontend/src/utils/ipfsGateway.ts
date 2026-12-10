import { base16, base16upper } from 'multiformats/bases/base16'
import { base32, base32upper } from 'multiformats/bases/base32'
import { base36, base36upper } from 'multiformats/bases/base36'
import { base58btc } from 'multiformats/bases/base58'
import { CID } from 'multiformats/cid'
import { create as createDigest } from 'multiformats/hashes/digest'

const ipfsGateway = 'https://gateway.pinata.cloud/ipfs/'
const cidV1Bases = [base16, base16upper, base32, base32upper, base36, base36upper, base58btc]

export function getIpfsGatewayUrl(value: string): string | null {
  const base = cidV1Bases.find(({ prefix }) => value.startsWith(prefix))

  try {
    const cid = CID.parse(value, base)
    const { code, size, digest } = cid.multihash
    if (cid.version === 0 && size !== 32) return null

    // Re-encode to reject non-canonical encodings, including overlong varints.
    const canonical = CID.create(cid.version, cid.code, createDigest(code, digest))
    if (canonical.toString(base) !== value) return null

    return `${ipfsGateway}${canonical.toString()}`
  } catch {
    return null
  }
}
