import { parseEther } from 'viem'

export type AgreementStatus =
    | 'ACTIVE'
    | 'DISPUTED'
    | 'COMPLETED'
    | 'CANCELLED'


export interface Agreement {
    id: number
    title: string
    freelancer: string
    depositedWei: bigint
    releasedWei: bigint
    refundedWei: bigint
    totalMilestones: number
    completedMilestones: number
    status: AgreementStatus
}

export const mockAgreements: Agreement[] = [
    {
        id: 1,
        title: 'Website UI Design',
        freelancer: 'Freelancer A',
        depositedWei: parseEther('0.5'),
        releasedWei: 0n,
        refundedWei: 0n,
        totalMilestones: 2,
        completedMilestones: 0,
        status: 'ACTIVE',
    },
    {
        id: 2,
        title: 'E-commerce Frontend',
        freelancer: 'Freelancer B',
        depositedWei: parseEther('1.5'),
        releasedWei: parseEther('0.5'),
        refundedWei: 0n,
        totalMilestones: 3,
        completedMilestones: 1,
        status: 'ACTIVE',
    },
    {
        id: 3,
        title: 'Mobile App Integration',
        freelancer: 'Freelancer C',
        depositedWei: parseEther('2'),
        releasedWei: parseEther('1'),
        refundedWei: 0n,
        totalMilestones: 2,
        completedMilestones: 1,
        status: 'DISPUTED',
    },
    {
        id: 4,
        title: 'Portfolio Website',
        freelancer: 'Freelancer D',
        depositedWei: parseEther('0.8'),
        releasedWei: parseEther('0.8'),
        refundedWei: 0n,
        totalMilestones: 2,
        completedMilestones: 2,
        status: 'COMPLETED',
    },
    {
        id: 5,
        title: 'Cancelled Landing Page',
        freelancer: 'Freelancer E',
        depositedWei: parseEther('0.6'),
        releasedWei: 0n,
        refundedWei: parseEther('0.6'),
        totalMilestones: 2,
        completedMilestones: 0,
        status: 'CANCELLED',
    },
]
