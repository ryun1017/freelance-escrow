
import { useEffect, useState } from 'react'
import {
  fetchEscrowTimeline,
  type EscrowTimelineEvent,
} from '../contracts/escrowEvents'

interface AgreementTimelineProps {
  agreementId: number
  refreshVersion: number
}

const eventLabels: Record<string, string> = {
  EscrowCreated: 'Agreement Created',
  Deposited: 'ETH Deposited',
  MilestoneSubmitted: 'Evidence Submitted',
  MilestoneApproved: 'Milestone Approved',
  PaymentReleased: 'Payment Released',
  DisputeRaised: 'Dispute Raised',
  DisputeResolved: 'Dispute Resolved',
  RefundClaimed: 'ETH Refunded',
}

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
    <section
      style={{
        marginTop: 24,
        padding: 20,
        border: '1px solid #e2e8f0',
        borderRadius: 10,
      }}
    >
      <h3>Agreement Activity</h3>

      <p style={{ fontSize: 12, color: '#64748b' }}>
        On-chain event history from Hardhat Local.
      </p>

      <button
        type="button"
        disabled={loading}
        onClick={() => setRefreshKey((value) => value + 1)}
      >
        Refresh Timeline
      </button>

      {loading && <p>Loading blockchain events...</p>}

      {error && (
        <p role="alert" style={{ color: '#dc2626' }}>
          Failed to load timeline: {error}
        </p>
      )}

      {!loading && !error && events.length === 0 && (
        <p>No blockchain events found for this agreement.</p>
      )}

      {!loading && !error && events.length > 0 && (
        <ol style={{ paddingLeft: 24 }}>
          {events.map((event) => (
            <li
              key={`${event.transactionHash}-${event.logIndex}`}
              style={{
                padding: '10px 0',
                borderBottom: '1px solid #e2e8f0',
              }}
            >
              <strong>
                {eventLabels[event.eventName] ??
                  event.eventName}
              </strong>

              {event.milestoneId !== null && (
                <p style={{ margin: '4px 0' }}>
                  Milestone #{event.milestoneId + 1}
                </p>
              )}

              <p
                style={{
                  fontSize: 12,
                  color: '#64748b',
                  margin: '4px 0',
                }}
              >
                {new Date(
                  event.timestamp * 1000
                ).toLocaleString('ko-KR')}
              </p>

              <p
                style={{
                  fontSize: 12,
                  color: '#64748b',
                  margin: '4px 0',
                  overflowWrap: 'anywhere',
                }}
              >
                Tx: {event.transactionHash}
              </p>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

export default AgreementTimeline
