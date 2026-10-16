
import { mockAgreements } from '../data/mockAgreements'
import { mockMilestones } from '../data/mockMilestones'

interface AgreementDetailProps {
  agreementId: number
  onBack: () => void
}

function AgreementDetail({
  agreementId,
  onBack,
}: AgreementDetailProps) {
  const agreement = mockAgreements.find(
    (item) => item.id === agreementId
  )

  const milestones = mockMilestones.filter(
    (item) => item.agreementId === agreementId
  )

  if (!agreement) {
    return (
      <section>
        <h2>Agreement not found</h2>
        <button onClick={onBack}>Back to Dashboard</button>
      </section>
    )
  }

  return (
    <section style={{ marginTop: 40, textAlign: 'left' }}>
      <button type="button" onClick={onBack}>
        ← Back to Dashboard
      </button>

      <h2>{agreement.title}</h2>
      <p>Status: {agreement.status}</p>
      <p>Freelancer: {agreement.freelancer}</p>
      <p>Total Escrow: {agreement.totalEth.toFixed(2)} ETH</p>
      <p>Total Released: {agreement.releasedEth.toFixed(2)} ETH</p>

      <h3>Milestones</h3>

      {milestones.map((milestone, index) => (
        <article
          key={milestone.id}
          style={{
            border: '1px solid #e2e8f0',
            borderRadius: 12,
            padding: 20,
            marginBottom: 16,
            backgroundColor: '#fff',
          }}
        >
          <h4>
            Milestone {index + 1}: {milestone.title}
          </h4>

          <p>Payment: {milestone.amountEth} ETH</p>
          <p>Status: {milestone.status}</p>

          {milestone.status === 'DISPUTED' &&
            milestone.disputeReason && (
              <p>
                Dispute Reason: {milestone.disputeReason}
              </p>
            )}
        </article>
      ))}

      {milestones.length === 0 && (
        <p>No milestones found.</p>
      )}

      <p style={{ color: '#64748b', fontSize: 12 }}>
        Demo data only. No blockchain transactions are sent.
      </p>
    </section>
  )
}

export default AgreementDetail
