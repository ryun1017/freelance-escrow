
import { useLayoutEffect, useMemo, useState } from 'react'
import MilestoneActions, {
  type DemoRole,
} from '../components/MilestoneActions'
import { ESCROW_CHAIN_ID } from '../contracts/escrowConfig'
import {
  fetchAgreementDetail,
  type OnChainAgreementDetail,
} from '../contracts/escrowDetailAdapter'
import EvidenceSubmission from '../components/EvidenceSubmission'
import MilestoneEvidence from '../components/MilestoneEvidence'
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
}

function AgreementDetail({
  agreementId,
  onBack,
  connectedAccount,
  connectedChainId,
  refreshVersion,
}: AgreementDetailProps) {
  const context = useMemo(
    () => ({ agreementId, connectedAccount, connectedChainId }),
    [agreementId, connectedAccount, connectedChainId],
  )
  const [result, setResult] = useState<{
    context: typeof context
    refreshVersion: number
    agreement: OnChainAgreementDetail | null
    error: string
  } | null>(null)
  const [toast, setToast] = useState<{
    type: ToastType
    message: string
  } | null>(null)

  const currentResult = result?.context === context ? result : null
  const agreement = currentResult?.agreement ?? null
  const isCancelled = agreement?.status === 'CANCELLED'
  const loading = currentResult?.refreshVersion !== refreshVersion
  const error = loading ? '' : currentResult?.error ?? ''

  useLayoutEffect(() => {
    // Invalidate this read at commit time when the context or version changes.
    let active = true

    async function loadAgreement() {
      try {
        const data = await fetchAgreementDetail(context.agreementId)
        if (active) {
          setResult({ context, refreshVersion, agreement: data, error: '' })
        }
      } catch (err) {
        if (active) {
          setResult((previous) => ({
            context,
            refreshVersion,
            agreement: previous?.context === context ? previous.agreement : null,
            error: err instanceof Error ? err.message : 'Failed to load Agreement Detail.',
          }))
        }
      }
    }

    void loadAgreement()
    return () => {
      active = false
    }
  }, [context, refreshVersion])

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

  return (
    <section className="agreement-page">
      <button type="button" className="button button-outline" onClick={onBack}>
        Back to Dashboard
      </button>

      {loading && (
        <p className="notice" role="status">
          Loading Agreement from blockchain...
        </p>
      )}

      {!loading && error && (
        <p className="notice notice-error" role="alert">
          Blockchain error: {error}
        </p>
      )}

      {!loading && !error && !agreement && (
        <p className="notice notice-neutral">Agreement not found.</p>
      )}

      {agreement && (
        <>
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

            <p className="field-hint">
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
                onNotify={(type, message) => {
                  setToast({ type, message })
                }}
              />
            )}

          <h3>Milestones ({agreement.milestones.length})</h3>

          {isCancelled && (
            <p className="notice notice-warning">
              This agreement was cancelled. Its escrow was refunded to the client,
              and milestone actions are no longer available.
            </p>
          )}

          {agreement.milestones.map((milestone) => (
            <article
              key={milestone.id}
              className="card milestone-card"
            >
              <h4>
                Milestone {milestone.id + 1}: {milestone.title}
              </h4>

              <p>
                <strong>Payment:</strong>{' '}
                {milestone.amountEth} ETH
              </p>

              <p>
                <strong>Status:</strong>{' '}
                {isCancelled ? 'Closed by agreement cancellation' : milestone.status}
              </p>


              <MilestoneEvidence evidenceCID={milestone.evidenceCID} />


              {milestone.disputeReason && (
                <p>
                  <strong>Dispute Reason:</strong>{' '}
                  {milestone.disputeReason}
                </p>
              )}

              {isCancelled ? null : role === 'FREELANCER' &&
              (milestone.status === 'PENDING' ||
                milestone.status === 'SUBMITTED') ? (
                <>
                  <EvidenceSubmission
                    agreementId={agreement.id}
                    milestoneId={milestone.id}
                  />

                  {milestone.status === 'SUBMITTED' && (
                    <DisputeSubmission
                      agreementId={agreement.id}
                      milestoneId={milestone.id}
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
                    onNotify={(type, message) => {
                      setToast({ type, message })
                    }}
                  />

                  <DisputeSubmission
                    agreementId={agreement.id}
                    milestoneId={milestone.id}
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
            <p className="notice notice-neutral">No milestones found.</p>
          )}

          <p className="field-hint">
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
