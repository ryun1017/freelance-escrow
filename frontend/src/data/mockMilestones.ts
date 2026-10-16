
export type MilestoneStatus =
  | 'PENDING'
  | 'SUBMITTED'
  | 'DISPUTED'
  | 'PAID'
  | 'REFUNDED'

export interface Milestone {
  id: number
  agreementId: number
  title: string
  amountEth: string
  status: MilestoneStatus
  disputeReason?: string
}

export const mockMilestones: Milestone[] = [
  {
    id: 1,
    agreementId: 1,
    title: 'UI Wireframe',
    amountEth: '0.2',
    status: 'PENDING',
  },
  {
    id: 2,
    agreementId: 1,
    title: 'Final UI Design',
    amountEth: '0.3',
    status: 'PENDING',
  },
  {
    id: 3,
    agreementId: 2,
    title: 'Frontend Setup',
    amountEth: '0.5',
    status: 'PAID',
  },
  {
    id: 4,
    agreementId: 2,
    title: 'Component Development',
    amountEth: '0.5',
    status: 'SUBMITTED',
  },
  {
    id: 5,
    agreementId: 2,
    title: 'Final Integration',
    amountEth: '0.5',
    status: 'PENDING',
  },
  {
    id: 6,
    agreementId: 3,
    title: 'Backend API',
    amountEth: '1.0',
    status: 'PAID',
  },
  {
    id: 7,
    agreementId: 3,
    title: 'Mobile Integration',
    amountEth: '1.0',
    status: 'DISPUTED',
    disputeReason: 'Client requested revisions.',
  },
  {
    id: 8,
    agreementId: 4,
    title: 'Portfolio UI',
    amountEth: '0.4',
    status: 'PAID',
  },
  {
    id: 9,
    agreementId: 4,
    title: 'Final Delivery',
    amountEth: '0.4',
    status: 'PAID',
  },
]
