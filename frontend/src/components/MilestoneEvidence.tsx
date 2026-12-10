import { getIpfsGatewayUrl } from '../utils/ipfsGateway'

export default function MilestoneEvidence({ evidenceCID }: { evidenceCID: string }) {
  if (evidenceCID.trim().length === 0) return null

  const gatewayUrl = getIpfsGatewayUrl(evidenceCID)

  return (
    <div className="detail-evidence-cid">
      <p>
        <strong>Evidence CID:</strong>{' '}
        <code>{evidenceCID}</code>
      </p>

      {gatewayUrl ? (
        <a href={gatewayUrl} target="_blank" rel="noopener noreferrer">
          View Evidence (IPFS)
        </a>
      ) : <p className="field-hint">Stored evidence reference. No valid IPFS link is available.</p>}
    </div>
  )
}
