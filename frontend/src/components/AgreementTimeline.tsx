
import { useEffect, useState } from 'react'
import CopyValue from './CopyValue'
import DashboardIcon from './DashboardIcon'
import {
  fetchEscrowTimeline,
  type EscrowTimelineEvent,
} from '../contracts/escrowEvents'

interface AgreementTimelineProps {
  agreementId: number
  refreshVersion: number
}

const eventPresentation = new Map<string, {
  title: string
  description: string
  tone: 'default' | 'success' | 'warning'
}>([
  ['EscrowCreated', { title: 'Agreement Created', description: 'The escrow agreement was recorded on-chain.', tone: 'default' }],
  ['Deposited', { title: 'ETH Deposited', description: 'The client funded the agreement escrow.', tone: 'default' }],
  ['MilestoneSubmitted', { title: 'Evidence Submitted', description: 'The freelancer recorded an evidence reference.', tone: 'default' }],
  ['MilestoneApproved', { title: 'Milestone Approved', description: 'The milestone approval was recorded on-chain.', tone: 'success' }],
  ['PaymentReleased', { title: 'Payment Released', description: 'Escrow funds were released to the freelancer.', tone: 'success' }],
  ['DisputeRaised', { title: 'Dispute Raised', description: 'A participant opened a milestone dispute.', tone: 'warning' }],
  ['DisputeResolved', { title: 'Dispute Resolved', description: 'The arbiter recorded a settlement decision.', tone: 'success' }],
  ['RefundClaimed', { title: 'ETH Refunded', description: 'Escrow funds were returned to the client.', tone: 'warning' }],
])

function AgreementTimeline({
  agreementId,
  refreshVersion,
}: AgreementTimelineProps) {
  const [events, setEvents] = useState<EscrowTimelineEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    let cancelled = false

    async function loadTimeline() {
      setLoading(true)
      setError('')

      try {
        const result = await fetchEscrowTimeline(agreementId)

        if (!cancelled) {
          setEvents(result)
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Failed to load agreement events.'
          )
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadTimeline()

    return () => {
      cancelled = true
    }
  }, [agreementId, refreshKey, refreshVersion])

  return (
    <section className="panel detail-timeline" aria-labelledby="agreement-activity-title">
      <header className="detail-timeline-header">
        <div>
          <h3 id="agreement-activity-title">Agreement Activity</h3>
          <p className="field-hint">On-chain event history from Hardhat Local.</p>
        </div>
        <button type="button" className="button button-outline" disabled={loading}
          onClick={() => setRefreshKey((value) => value + 1)}>
          <DashboardIcon name="refresh" />Refresh Timeline
        </button>
      </header>

      {loading && <p className="notice" role="status">Loading blockchain events...</p>}

      {error && (
        <p className="notice notice-error" role="alert">
          Failed to load timeline: {error}
        </p>
      )}

      {!loading && !error && events.length === 0 && (
        <p className="notice notice-neutral" role="status">No blockchain events found for this agreement.</p>
      )}

      {!loading && !error && events.length > 0 && (
        <ol className="detail-event-list" role="list">
          {events.map((event) => {
            const presentation = eventPresentation.get(event.eventName)
            const date = new Date(event.timestamp * 1000)
            return (
              <li key={`${event.transactionHash}-${event.logIndex}`} className="detail-event">
                <span className={`detail-event-dot detail-event-${presentation?.tone ?? 'default'}`} aria-hidden="true" />
                <div className="detail-event-body">
                  <h4>{presentation?.title ?? event.eventName}</h4>
                  <p className="field-hint">{presentation?.description ?? 'An escrow event was recorded on-chain.'}</p>
                  {event.milestoneId !== null && <p className="detail-meta">Milestone #{event.milestoneId + 1}</p>}
                </div>
                <div className="detail-event-meta">
                  <time dateTime={Number.isNaN(date.getTime()) ? undefined : date.toISOString()}>{date.toLocaleString('ko-KR')}</time>
                  <CopyValue value={event.transactionHash} label="transaction hash" />
                </div>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}

export default AgreementTimeline
