
export type AgreementStatus =
    | 'ACTIVE'
    | 'DISPUTED'
    | 'COMPLETED'
    | 'CANCELLED'


export interface Agreement {
    id: number
    title: string
    freelancer: string
    totalEth: number
    releasedEth: number
    refundedEth?: number
    totalMilestones: number
    completedMilestones: number
    status: AgreementStatus
}

export const mockAgreements: Agreement[] = [
    {
        id: 1,
        title: 'Website UI Design',
        freelancer: 'Freelancer A',
        totalEth: 0.5,
        releasedEth: 0,
        totalMilestones: 2,
        completedMilestones: 0,
        status: 'ACTIVE',
    },
    {
        id: 2,
        title: 'E-commerce Frontend',
        freelancer: 'Freelancer B',
        totalEth: 1.5,
        releasedEth: 0.5,
        totalMilestones: 3,
        completedMilestones: 1,
        status: 'ACTIVE',
    },
    {
        id: 3,
        title: 'Mobile App Integration',
        freelancer: 'Freelancer C',
        totalEth: 2.0,
        releasedEth: 1.0,
        totalMilestones: 2,
        completedMilestones: 1,
        status: 'DISPUTED',
    },
    {
        id: 4,
        title: 'Portfolio Website',
        freelancer: 'Freelancer D',
        totalEth: 0.8,
        releasedEth: 0.8,
        totalMilestones: 2,
        completedMilestones: 2,
        status: 'COMPLETED',
    },
    {
        id: 5,
        title: 'Cancelled Landing Page',
        freelancer: 'Freelancer E',
        totalEth: 0.6,
        releasedEth: 0,
        totalMilestones: 2,
        completedMilestones: 0,
        status: 'CANCELLED',
    },
]
