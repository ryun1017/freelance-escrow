
import { formatEther } from 'viem'
import type { AgreementStatus } from '../data/mockAgreements'
import type { MilestoneStatus } from '../data/mockMilestones'
import { getEscrowAgreement } from './escrowRead'

type ChainAgreement = {
  id: bigint
  projectTitle: string
  client: string
  freelancer: string
  arbiter: string
  totalDeposited: bigint
  totalReleased: bigint
  totalRefunded: bigint
  state: number | bigint
}

type ChainMilestone = {
  title: string
  amount: bigint
  state: number | bigint
  evidenceCID: string
  disputeReason: string
}

export type OnChainMilestone = {
  id: number
  agreementId: number
  title: string
  amountEth: string
  status: MilestoneStatus
  evidenceCID: string
  disputeReason: string
}

export type OnChainAgreementDetail = {
  id: number
  title: string
  client: string
  freelancer: string
  arbiter: string
  depositedWei: bigint
  releasedWei: bigint
  refundedWei: bigint
  totalDepositedEth: string
  totalReleasedEth: string
  totalRefundedEth: string
  status: AgreementStatus
  milestones: OnChainMilestone[]
}

const agreementStates: AgreementStatus[] = [
  'ACTIVE',
  'DISPUTED',
  'COMPLETED',
  'CANCELLED',
]

const milestoneStates: MilestoneStatus[] = [
  'PENDING',
  'SUBMITTED',
  'PAID',
  'DISPUTED',
  'REFUNDED',
]

export async function fetchAgreementDetail(
  agreementId: number
): Promise<OnChainAgreementDetail> {
  if (!Number.isSafeInteger(agreementId) || agreementId < 1) {
    throw new Error('Invalid Agreement ID.')
  }

  const result = await getEscrowAgreement(BigInt(agreementId))

  if (!Array.isArray(result) || result.length !== 2) {
    throw new Error('Invalid Agreement Detail response.')
  }

  const [agreement, milestones] = result as unknown as [
    ChainAgreement,
    ChainMilestone[]
  ]

  if (!agreement || !Array.isArray(milestones)) {
    throw new Error('Invalid Agreement data.')
  }

  const id = Number(agreement.id)

  if (!Number.isSafeInteger(id) || id !== agreementId) {
    throw new Error('Agreement ID mismatch.')
  }

  const status = agreementStates[Number(agreement.state)]

  if (!status) {
    throw new Error('Unknown Agreement status.')
  }

  return {
    id,
    title: agreement.projectTitle,
    client: agreement.client,
    freelancer: agreement.freelancer,
    arbiter: agreement.arbiter,
    depositedWei: agreement.totalDeposited,
    releasedWei: agreement.totalReleased,
    refundedWei: agreement.totalRefunded,
    totalDepositedEth: formatEther(agreement.totalDeposited),
    totalReleasedEth: formatEther(agreement.totalReleased),
    totalRefundedEth: formatEther(agreement.totalRefunded),
    status,

    milestones: milestones.map((milestone, index) => {
      const milestoneStatus =
        milestoneStates[Number(milestone.state)]

      if (!milestoneStatus) {
        throw new Error(
          `Unknown Milestone status at index ${index}.`
        )
      }

      return {
        id: index,
        agreementId: id,
        title: milestone.title,
        amountEth: formatEther(milestone.amount),
        status: milestoneStatus,
        evidenceCID: milestone.evidenceCID,
        disputeReason: milestone.disputeReason,
      }
    }),
  }
}
