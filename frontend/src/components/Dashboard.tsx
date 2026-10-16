
import { useState } from 'react'
import {
  mockAgreements,
  type AgreementStatus,
} from '../data/mockAgreements'

type Filter = 'ALL' | AgreementStatus

const filters: Filter[] = [
  'ALL',
  'ACTIVE',
  'DISPUTED',
  'COMPLETED',
]

function Dashboard() {
  const [filter, setFilter] = useState<Filter>('ALL')

  const agreements = mockAgreements.filter(
    (item) => filter === 'ALL' || item.status === filter
  )

  const totalEth = mockAgreements.reduce(
    (sum, item) => sum + item.totalEth, 0
  )

  const releasedEth = mockAgreements.reduce(
    (sum, item) => sum + item.releasedEth, 0
  )

  return (
    <section style={{ marginTop: 40, textAlign: 'left' }}>
      <h2>Dashboard</h2>

      <div>
        <p>Total Contracts: {mockAgreements.length}</p>
        <p>Total Escrow: {totalEth.toFixed(2)} ETH</p>
        <p>Released: {releasedEth.toFixed(2)} ETH</p>
      </div>

      <h2>My Agreements</h2>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {filters.map((status) => (
          <button
            key={status}
            onClick={() => setFilter(status)}
            style={{
              fontWeight: filter === status ? 'bold' : 'normal',
            }}
          >
            {status}
          </button>
        ))}
      </div>

      <div style={{ marginTop: 20 }}>
        {agreements.map((agreement) => (
          <article
            key={agreement.id}
            style={{
              border: '1px solid #ccc',
              borderRadius: 8,
              padding: 16,
              marginBottom: 12,
            }}
          >
            <h3>{agreement.title}</h3>
            <p>Status: {agreement.status}</p>
            <p>Freelancer: {agreement.freelancer}</p>
            <p>Escrow: {agreement.totalEth} ETH</p>
            <p>Released: {agreement.releasedEth} ETH</p>
            <p>
              Milestones: {agreement.completedMilestones}
              /{agreement.totalMilestones}
            </p>
            <progress
              value={agreement.completedMilestones}
              max={agreement.totalMilestones}
              style={{ width: '100%' }}
            />
          </article>
        ))}
      </div>
    </section>
  )
}

export default Dashboard
