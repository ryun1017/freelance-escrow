
import { escrowAbi } from './escrowAbi'
import { escrowPublicClient } from './escrowClient'
import { ESCROW_CONTRACT_ADDRESS } from './escrowConfig'

export async function getAllEscrowAgreements() {
  if (!ESCROW_CONTRACT_ADDRESS) {
    throw new Error('Escrow contract is not deployed yet.')
  }

  return escrowPublicClient.readContract({
    address: ESCROW_CONTRACT_ADDRESS,
    abi: escrowAbi,
    functionName: 'getAllAgreements',
  })
}

export async function getEscrowAgreement(
  agreementId: bigint
) {
  if (!ESCROW_CONTRACT_ADDRESS) {
    throw new Error('Escrow contract is not deployed yet.')
  }

  return escrowPublicClient.readContract({
    address: ESCROW_CONTRACT_ADDRESS,
    abi: escrowAbi,
    functionName: 'getAgreement',
    args: [agreementId],
  })
}
