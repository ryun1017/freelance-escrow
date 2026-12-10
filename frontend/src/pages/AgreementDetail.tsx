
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
import MilestoneApproval from '../components/MilestoneApproval'
import DisputeSubmission from '../components/DisputeSubmission'
import DisputeResolution from '../components/DisputeResolution'
import AgreementCancellation from '../components/AgreementCancellation'
import AgreementTimeline from '../components/AgreementTimeline'
import AgreementMilestoneCard from '../components/AgreementMilestoneCard'
import AgreementPaymentOverview from '../components/AgreementPaymentOverview'
import CopyValue from '../components/CopyValue'
import DashboardIcon from '../components/DashboardIcon'
import './AgreementDetail.css'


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
    // null means the read succeeded; an empty string still means the read failed.
    error: string | null
  } | null>(null)
  const currentResult = result?.context === context ? result : null
  const agreement = currentResult?.agreement ?? null
  const isCancelled = agreement?.status === 'CANCELLED'
  const loading = currentResult?.refreshVersion !== refreshVersion
  const error = loading ? null : currentResult?.error ?? null
  // A failed read remains a failure even when Error.message is empty.
  // Keep transaction forms mounted for receipt recovery, but block new writes.
  const readOnly = loading || error !== null

  useLayoutEffect(() => {
    // Invalidate this read at commit time when the context or version changes.
    let active = true

    async function loadAgreement() {
      try {
        const data = await fetchAgreementDetail(context.agreementId)
        if (active) {
          setResult({ context, refreshVersion, agreement: data, error: null })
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

  const walletContextLabel = connectedAccount && connectedChainId === ESCROW_CHAIN_ID
    ? 'Connected Wallet Role:'
    : 'Wallet Status:'
  const walletContextValue = !connectedAccount
    ? 'NOT CONNECTED'
    : connectedChainId === null
      ? 'UNVERIFIED'
      : connectedChainId !== ESCROW_CHAIN_ID
        ? 'WRONG NETWORK'
        : role
  const walletContextMessage = !connectedAccount
    ? 'Wallet not connected. Connect MetaMask to identify your role.'
    : connectedChainId === null
      ? 'Wallet network could not be verified. Reconnect MetaMask and verify Hardhat Local (31337).'
      : connectedChainId !== ESCROW_CHAIN_ID
        ? 'Connected wallet is on the wrong network. Switch MetaMask to Hardhat Local (31337).'
        : role === 'VISITOR'
          ? 'Connected wallet is not a participant in this agreement.'
          : 'Verified against this on-chain agreement.'

  const milestones = agreement?.milestones ?? []
  const settled = milestones.filter(({ status }) => status === 'PAID' || status === 'REFUNDED').length

  return (
    <section className="agreement-detail-page">
      <button type="button" className="button button-ghost detail-back" onClick={onBack}>
        <DashboardIcon name="arrow" />Back to Dashboard
      </button>

      {loading && (
        <div className="notice detail-read-state" role="status">
          <strong>Loading Agreement from blockchain...</strong>
          <p>Reading the latest agreement and milestone data.</p>
        </div>
      )}

      {!loading && error !== null && (
        <div className="notice notice-error detail-read-state" role="alert">
          <strong>Blockchain error: {error || 'Failed to load Agreement Detail.'}</strong>
          <p>Agreement actions are unavailable until current blockchain data can be verified.</p>
        </div>
      )}

      {!loading && error === null && !agreement && (
        <p className="notice notice-neutral detail-read-state" role="status">Agreement not found.</p>
      )}

      {agreement && (
        <>
          {readOnly && (
            <p className="notice notice-warning detail-read-state" role="status">
              Showing previously loaded agreement data in read-only mode. Transaction actions are disabled.
            </p>
          )}
          <header className="detail-hero" aria-label="Agreement summary">
            <div>
              <p className="detail-meta">Agreement #{agreement.id}</p>
              <h2>{agreement.title}</h2>
              <div className="detail-hero-meta">
                <span className={`status-badge status-${agreement.status.toLowerCase()}`}>{agreement.status}</span>
                <span>{milestones.length} {milestones.length === 1 ? 'milestone' : 'milestones'}</span>
              </div>
            </div>
            <div className="detail-wallet-role">
              <p><strong>{walletContextLabel}</strong> <span className="detail-role-value">{walletContextValue}</span></p>
              <p className="field-hint">{walletContextMessage}</p>
            </div>
          </header>

          <AgreementPaymentOverview agreement={agreement} />

          <div className="detail-main-grid">
            <section className="detail-work" aria-labelledby="detail-milestones-title">
              <header className="detail-section-header">
                <h3 id="detail-milestones-title">Milestones</h3>
                {!isCancelled && milestones.length > 0 && (
                  <div className="detail-progress">
                    <span>{settled} of {milestones.length} settled</span>
                    <progress value={settled} max={milestones.length} aria-label="Agreement milestones settled" />
                  </div>
                )}
              </header>

              {isCancelled && (
                <p className="notice notice-warning">
                  This agreement was cancelled. Its escrow was refunded to the client,
                  and milestone actions are no longer available.
                </p>
              )}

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
                    actionsDisabled={readOnly}
                  />
                )}

              {milestones.map((milestone) => (
                <AgreementMilestoneCard
                  key={milestone.id}
                  milestone={milestone}
                  isCancelled={isCancelled}
                  actionsDisabled={readOnly}
                >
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
                        />
                      )}
                    </>
                  ) : role === 'CLIENT' &&
                    milestone.status === 'SUBMITTED' ? (
                    <>
                      <MilestoneApproval
                        agreementId={agreement.id}
                        milestoneId={milestone.id}
                        amountEth={milestone.amountEth}
                      />

                      <DisputeSubmission
                        agreementId={agreement.id}
                        milestoneId={milestone.id}
                      />
                    </>

                  ) : role === 'ARBITER' &&
                    milestone.status === 'DISPUTED' ? (
                    <DisputeResolution
                      agreementId={agreement.id}
                      milestoneId={milestone.id}
                      amountEth={milestone.amountEth}
                    />
                  ) : milestone.status === 'PAID' || milestone.status === 'REFUNDED' ? null : (
                    <MilestoneActions
                      milestone={milestone}
                      role={role}
                    />
                  )}
                </AgreementMilestoneCard>
              ))}

              {milestones.length === 0 && (
                <p className="notice notice-neutral">No milestones found.</p>
              )}
            </section>

            <aside className="panel detail-participants" aria-labelledby="detail-participants-title">
              <h3 id="detail-participants-title">Participants</h3>
              <dl>
                {([
                  { label: 'Client', participant: 'CLIENT', address: agreement.client },
                  { label: 'Freelancer', participant: 'FREELANCER', address: agreement.freelancer },
                  { label: 'Arbiter', participant: 'ARBITER', address: agreement.arbiter },
                ] as const).map(({ label, participant, address }) => (
                  <div className="detail-participant" key={participant}>
                    <dt>{label} {role === participant && <span className="status-badge status-completed">You</span>}</dt>
                    <dd><CopyValue key={address} value={address} label={`${label} address`} /></dd>
                  </div>
                ))}
              </dl>
            </aside>
          </div>

          <AgreementTimeline agreementId={agreement.id} refreshVersion={refreshVersion} />
        </>
      )}

    </section>
  )
}

export default AgreementDetail
