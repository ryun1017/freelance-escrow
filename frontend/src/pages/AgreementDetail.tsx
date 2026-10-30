
import { useEffect, useState } from 'react'
import MilestoneActions, {
  type DemoRole,
} from '../components/MilestoneActions'
import {
  fetchAgreementDetail,
  type OnChainAgreementDetail,
} from '../contracts/escrowDetailAdapter'

interface AgreementDetailProps {
  agreementId: number
  onBack: () => void
}

function AgreementDetail({
  agreementId,
  onBack,
}: AgreementDetailProps) {
  const [agreement, setAgreement] =
    useState<OnChainAgreementDetail | null>(null)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [role, setRole] = useState<DemoRole>('CLIENT')

  useEffect(() => {
    let active = true

    async function loadAgreement() {
      setLoading(true)
      setError('')
      setAgreement(null)

      try {
        const data = await fetchAgreementDetail(agreementId)

        if (active) {
          setAgreement(data)
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : 'Failed to load Agreement Detail.'
          )
        }
      } finally {
        if (active) {
          setLoading(false)
        }
      }
    }

    void loadAgreement()

    return () => {
      active = false
    }
  }, [agreementId])

  return (
    <section style={{ marginTop: 40, textAlign: 'left' }}>
      <button type="button" onClick={onBack}>
        Back to Dashboard
      </button>

      {loading && (
        <p role="status">
          Loading Agreement from blockchain...
        </p>
      )}

      {!loading && error && (
        <p role="alert" style={{ color: 'red' }}>
          Blockchain error: {error}
        </p>
      )}

      {!loading && !error && !agreement && (
        <p>Agreement not found.</p>
      )}

      {!loading && agreement && (
        <>
          <p style={{ color: '#64748b', marginTop: 24 }}>
            ON-CHAIN AGREEMENT #{agreement.id}
          </p>

          <h2>{agreement.title}</h2>

          <p>
            <strong>Status:</strong> {agreement.status}
          </p>

          <div style={{ overflowWrap: 'anywhere' }}>
            <p>
              <strong>Client:</strong> {agreement.client}
            </p>

            <p>
              <strong>Freelancer:</strong> {agreement.freelancer}
            </p>

            <p>
              <strong>Arbiter:</strong> {agreement.arbiter}
            </p>
          </div>

          <h3>Payment Information</h3>

          <p>
            <strong>Total Deposited:</strong>{' '}
            {agreement.totalDepositedEth} ETH
          </p>

          <p>
            <strong>Total Released:</strong>{' '}
            {agreement.totalReleasedEth} ETH
          </p>

          <p>
            <strong>Total Refunded:</strong>{' '}
            {agreement.totalRefundedEth} ETH
          </p>

          <div style={{ margin: '24px 0' }}>
            <label htmlFor="demo-role">
              Demo Role:
            </label>

            <select
              id="demo-role"
              value={role}
              onChange={(e) =>
                setRole(e.target.value as DemoRole)
              }
              style={{
                marginLeft: 12,
                padding: '8px 12px',
                borderRadius: 8,
                border: '1px solid #cbd5e1',
              }}
            >
              <option value="CLIENT">Client</option>
              <option value="FREELANCER">Freelancer</option>
              <option value="ARBITER">Arbiter</option>
              <option value="VISITOR">Visitor</option>
            </select>

            <p style={{ fontSize: 12, color: '#64748b' }}>
              Demo role selection only.
              Actual wallet roles are not verified here.
            </p>
          </div>

          <h3>Milestones ({agreement.milestones.length})</h3>

          {agreement.milestones.map((milestone) => (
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
                Milestone {milestone.id + 1}: {milestone.title}
              </h4>

              <p>
                <strong>Payment:</strong>{' '}
                {milestone.amountEth} ETH
              </p>

              <p>
                <strong>Status:</strong> {milestone.status}
              </p>

              {milestone.evidenceCID && (
                <p style={{ overflowWrap: 'anywhere' }}>
                  <strong>Evidence CID:</strong>{' '}
                  {milestone.evidenceCID}
                </p>
              )}

              {milestone.disputeReason && (
                <p>
                  <strong>Dispute Reason:</strong>{' '}
                  {milestone.disputeReason}
                </p>
              )}

              <MilestoneActions
                milestone={milestone}
                role={role}
              />
            </article>
          ))}

          {agreement.milestones.length === 0 && (
            <p>No milestones found.</p>
          )}

          <p style={{ color: '#64748b', fontSize: 12 }}>
            Agreement and Milestone data are read from the
            blockchain. Action buttons are demo only;
            no transactions are sent.
          </p>
        </>
      )}
    </section>
  )
}

export default AgreementDetail
