
import { useState } from 'react'
import { formatEther } from 'viem'
import {
    mockAgreements,
    type Agreement,
    type AgreementStatus,
} from '../data/mockAgreements'

import './Dashboard.css'
import BalanceBar from './BalanceBar'

type Filter = 'ALL' | AgreementStatus


const filters: Filter[] = [
    'ALL',
    'ACTIVE',
    'DISPUTED',
    'COMPLETED',
    'CANCELLED',
]

interface DashboardProps {
    onViewDetails: (agreementId: number) => void
    agreementData?: Agreement[]
}


function Dashboard({
    onViewDetails,
    agreementData = mockAgreements,
}: DashboardProps) {
    const [filter, setFilter] = useState<Filter>('ALL')


    const agreements = agreementData.filter(
        (item) => filter === 'ALL' || item.status === filter
    )

    const depositedWei = agreementData.reduce(
        (sum, item) => sum + item.depositedWei, 0n
    )

    const releasedWei = agreementData.reduce(
        (sum, item) => sum + item.releasedWei, 0n
    )

    const refundedWei = agreementData.reduce(
        (sum, item) => sum + item.refundedWei, 0n
    )

    return (
        <section className="dashboard" aria-label="Escrow overview">
            <div className="stats-grid">
                <div className="card stat-card">
                    <p>Total Contracts</p>

                    <h3>{agreementData.length}</h3>

                </div>

                <div className="card stat-card">
                    <p>Total Deposited</p>
                    <h3>{formatEther(depositedWei)} ETH</h3>
                </div>

                <div className="card stat-card">
                    <p>Total Released</p>
                    <h3>{formatEther(releasedWei)} ETH</h3>
                </div>
                
                <div className="card stat-card">
                    <p>Total Refunded</p>
                    <h3>{formatEther(refundedWei)} ETH</h3>
                </div>
            </div>

            <div className="agreements-section">
                <div className="agreements-header">
                    <h2>My Agreements</h2>
                    <span>{agreements.length} contracts</span>
                </div>

                <div className="filter-bar">
                    {filters.map((status) => (
                        <button
                            type="button"
                            key={status}
                            className={`button ${filter === status ? 'button-primary' : 'button-outline'}`}
                            aria-pressed={filter === status}
                            onClick={() => setFilter(status)}
                        >
                            {status}
                        </button>
                    ))}
                </div>

                {agreements.length === 0 && (
                    <p className="notice notice-neutral" role="status">
                        {filter === 'ALL' ? 'No agreements yet.' : 'No agreements match this status.'}
                    </p>
                )}

                <div className="agreement-grid">
                    {agreements.map((agreement) => (
                        <article className="card agreement-card" key={agreement.id}>
                            <div className="agreement-title">
                                <h3>{agreement.title}</h3>
                                <span
                                    className={`status-badge status-${agreement.status.toLowerCase()}`}
                                >
                                    {agreement.status}
                                </span>
                            </div>

                            <p className="freelancer">
                                {agreement.freelancer}
                            </p>

                            <div className="agreement-detail">
                                <span>Deposited</span>
                                <strong>{formatEther(agreement.depositedWei)} ETH</strong>
                            </div>

                            <div className="agreement-detail">
                                <span>Released</span>
                                <strong>{formatEther(agreement.releasedWei)} ETH</strong>
                            </div>

                            {(agreement.status === 'CANCELLED' ||
                                agreement.refundedWei > 0n) && (
                                <div className="agreement-detail">
                                    <span>Refunded</span>
                                    <strong>
                                        {formatEther(agreement.refundedWei)} ETH
                                    </strong>
                                </div>
                            )}

                            <BalanceBar agreement={agreement} />
                            
                            {agreement.status === 'CANCELLED' ? (
                                <div className="milestone-header">
                                    <span>Settlement Status</span>
                                    <strong>Cancelled</strong>
                                </div>
                            ) : (
                                <>
                                    <div className="milestone-header">
                                        <span>Milestones Settled</span>
                                        <strong>
                                            {agreement.completedMilestones}/{agreement.totalMilestones}
                                        </strong>
                                    </div>

                                    <progress
                                        value={agreement.completedMilestones}
                                        max={agreement.totalMilestones}
                                        aria-label={`${agreement.title} milestones settled`}
                                    />
                                </>
                            )}

                            <button
                                type="button"
                                className="button button-secondary view-details-button"
                                onClick={() => onViewDetails(agreement.id)}
                            >
                                View Details
                            </button>


                        </article>
                    ))}
                </div>
            </div>
        </section>
    )
}

export default Dashboard
