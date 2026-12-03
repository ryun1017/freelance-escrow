import { getIpfsGatewayUrl } from '../utils/ipfsGateway'

export default function MilestoneEvidence({ evidenceCID }: { evidenceCID: string }) {
  if (evidenceCID.trim().length === 0) return null

  const gatewayUrl = getIpfsGatewayUrl(evidenceCID)

  return (
    <div style={{ overflowWrap: 'anywhere', marginBottom: 16 }}>
      <p>
        <strong>Evidence CID:</strong>{' '}
        {evidenceCID}
      </p>

      {gatewayUrl && (
        <a href={gatewayUrl} target="_blank" rel="noopener noreferrer">
          View Evidence (IPFS)
        </a>
      )}
    </div>
  )
}
