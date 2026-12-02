
import { useEffect, useState } from 'react'
import MilestoneActions, {
  type DemoRole,
} from '../components/MilestoneActions'
import { ESCROW_CHAIN_ID } from '../contracts/escrowConfig'
import {
  fetchAgreementDetail,
  type OnChainAgreementDetail,
} from '../contracts/escrowDetailAdapter'
import EvidenceSubmission from '../components/EvidenceSubmission'
import MilestoneApproval from '../components/MilestoneApproval'
import DisputeSubmission from '../components/DisputeSubmission'
import DisputeResolution from '../components/DisputeResolution'
import AgreementCancellation from '../components/AgreementCancellation'
import Toast, { type ToastType } from '../components/Toast'
import AgreementTimeline from '../components/AgreementTimeline'


interface AgreementDetailProps {
  agreementId: number
  onBack: () => void
  connectedAccount: string | null
  connectedChainId: number | null
  refreshVersion: number
  onTransactionConfirmed: () => void
}

function AgreementDetail({
  agreementId,
  onBack,
  connectedAccount,
  connectedChainId,
  refreshVersion,
  onTransactionConfirmed,
}: AgreementDetailProps) {
  const [agreement, setAgreement] =
    useState<OnChainAgreementDetail | null>(null)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [toast, setToast] = useState<{
    type: ToastType
    message: string
  } | null>(null)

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

  // Detect role using the connected MetaMask account
  // and participant addresses from the smart contract.
  const walletAddress =
    connectedChainId === ESCROW_CHAIN_ID
      ? connectedAccount?.toLowerCase()
      : null

  let role: DemoRole = 'VISITOR'

  if (agreement && walletAddress) {
    if (walletAddress === agreement.client.toLowerCase()) {
      role = 'CLIENT'
    } else if (
      walletAddress === agreement.freelancer.toLowerCase()
    ) {
      role = 'FREELANCER'
    } else if (
      walletAddress === agreement.arbiter.toLowerCase()
    ) {
      role = 'ARBITER'
    }
  }

  async function refreshAgreementAfterEvidence() {
    try {
      const updatedAgreement = await fetchAgreementDetail(agreementId)

      setAgreement(updatedAgreement)
      setError('')
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to refresh Agreement Detail.'
      )
    } finally {
      onTransactionConfirmed()
    }
  }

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

          <p><strong>Status:</strong> {agreement.status}</p>

          <div style={{ overflowWrap: 'anywhere' }}>
            <p><strong>Client:</strong> {agreement.client}</p>
            <p><strong>Freelancer:</strong> {agreement.freelancer}</p>
            <p><strong>Arbiter:</strong> {agreement.arbiter}</p>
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
            <p>
              <strong>Connected Wallet Role:</strong> {role}
            </p>

            <p style={{ fontSize: 12, color: '#64748b' }}>
              {!connectedAccount
                ? 'Connect MetaMask to identify your role.'
                : connectedChainId !== ESCROW_CHAIN_ID
                  ? 'Switch MetaMask to Hardhat Local (31337).'
                  : role === 'VISITOR'
                    ? 'Connected wallet is not a participant in this agreement.'
                    : 'Role detected from the connected wallet address and on-chain agreement.'}
            </p>
          </div>

          {role === 'CLIENT' &&
            agreement.status === 'ACTIVE' &&
            agreement.totalReleasedEth === '0' &&
            agreement.totalRefundedEth === '0' &&
            agreement.milestones.length > 0 &&
            agreement.milestones.every(
              (milestone) => milestone.status === 'PENDING'
            ) && (
              <AgreementCancellation
                agreementId={agreement.id}
                totalDepositedEth={String(agreement.totalDepositedEth)}
                onCancelled={() => {
                  void refreshAgreementAfterEvidence()
                }}
                onNotify={(type, message) => {
                  setToast({ type, message })
                }}
              />
            )}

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


              {milestone.evidenceCID.trim().length > 0 && (
                <div style={{ overflowWrap: 'anywhere', marginBottom: 16 }}>
                  <p>
                    <strong>Evidence CID:</strong>{' '}
                    {milestone.evidenceCID}
                  </p>

                  <a
                    href={`https://gateway.pinata.cloud/ipfs/${encodeURIComponent(milestone.evidenceCID.trim())}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    View Evidence (IPFS)
                  </a>
                </div>
              )}


              {milestone.disputeReason && (
                <p>
                  <strong>Dispute Reason:</strong>{' '}
                  {milestone.disputeReason}
                </p>
              )}

              {role === 'FREELANCER' &&
              (milestone.status === 'PENDING' ||
                milestone.status === 'SUBMITTED') ? (
                <>
                  <EvidenceSubmission
                    agreementId={agreement.id}
                    milestoneId={milestone.id}
                    onSubmitted={() => {
                      void refreshAgreementAfterEvidence()
                    }}
                  />

                  {milestone.status === 'SUBMITTED' && (
                    <DisputeSubmission
                      agreementId={agreement.id}
                      milestoneId={milestone.id}
                      onDisputed={() => {
                        void refreshAgreementAfterEvidence()
                      }}
                      onNotify={(type, message) => {
                        setToast({ type, message })
                      }}
                    />
                  )}
                </>
              ) : role === 'CLIENT' &&
                milestone.status === 'SUBMITTED' ? (
                <>
                  <MilestoneApproval
                    agreementId={agreement.id}
                    milestoneId={milestone.id}
                    onApproved={() => {
                      void refreshAgreementAfterEvidence()
                    }}
                    onNotify={(type, message) => {
                      setToast({ type, message })
                    }}
                  />

                  <DisputeSubmission
                    agreementId={agreement.id}
                    milestoneId={milestone.id}
                    onDisputed={() => {
                      void refreshAgreementAfterEvidence()
                    }}
                    onNotify={(type, message) => {
                      setToast({ type, message })
                    }}
                  />
                </>

              ) : role === 'ARBITER' &&
                milestone.status === 'DISPUTED' ? (
                <DisputeResolution
                  agreementId={agreement.id}
                  milestoneId={milestone.id}
                  onResolved={() => {
                    void refreshAgreementAfterEvidence()
                  }}
                  onNotify={(type, message) => {
                    setToast({ type, message })
                  }}
                />
              ) : (
                <MilestoneActions
                  milestone={milestone}
                  role={role}
                />
              )}


            </article>
          ))}

          {agreement.milestones.length === 0 && (
            <p>No milestones found.</p>
          )}

          <p style={{ color: '#64748b', fontSize: 12 }}>
            Agreement and milestone data are read from the blockchain.
            Agreement creation, evidence submission, milestone approval,
            dispute submission, dispute resolution, and agreement
            cancellation are executed on Hardhat Local (31337).
            All ETH transactions use local test funds only.
          </p>
        </>
      )}

      {agreement && (
        <AgreementTimeline
          agreementId={agreement.id}
          refreshVersion={refreshVersion}
        />
      )}

      {toast && (
        <Toast
          notification={toast}
          onClose={() => setToast(null)}
        />
      )}
    </section>
  )
}

export default AgreementDetail
