
import { formatEther } from 'viem'
import type { Agreement, AgreementStatus } from '../data/mockAgreements'
import { getAllEscrowAgreements } from './escrowRead'

type ChainAgreement = {
  agreement: {
    id: bigint
    projectTitle: string
    freelancer: string
    totalDeposited: bigint
    totalReleased: bigint
    totalRefunded: bigint
    state: number | bigint
  }
  milestones: {
    state: number | bigint
  }[]
}

const agreementStates: AgreementStatus[] = [
  'ACTIVE',
  'DISPUTED',
  'COMPLETED',
  'CANCELLED',
]

export async function fetchDashboardAgreements(): Promise<Agreement[]> {
  const result = await getAllEscrowAgreements()

  if (!Array.isArray(result)) {
    throw new Error('Invalid agreement data from blockchain.')
  }

  const chainAgreements = result as ChainAgreement[]

  return chainAgreements.map(({ agreement, milestones }) => {
    const status = agreementStates[Number(agreement.state)]

    if (!status) {
      throw new Error(`Unknown agreement state: ${agreement.state}`)
    }

    const id = Number(agreement.id)

    if (!Number.isSafeInteger(id)) {
      throw new Error('Agreement ID exceeds safe integer range.')
    }

    return {
      id,
      title: agreement.projectTitle,
      freelancer: `${agreement.freelancer.slice(0, 6)}...${agreement.freelancer.slice(-4)}`,
      totalEth: Number(formatEther(agreement.totalDeposited)),
      releasedEth: Number(formatEther(agreement.totalReleased)),
      refundedEth: Number(formatEther(agreement.totalRefunded)),
      totalMilestones: milestones.length,
      completedMilestones: milestones.filter(
        (milestone) =>
          Number(milestone.state) === 2 ||
          Number(milestone.state) === 4
      ).length,
      status,
    }
  })
}
