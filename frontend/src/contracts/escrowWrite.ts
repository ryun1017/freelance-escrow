
import {
  createWalletClient,
  custom,
  isAddress,
  parseEther,
  type Hash,
} from 'viem'
import 'viem/window'
import { escrowAbi } from './escrowAbi'
import { escrowLocalChain, escrowPublicClient } from './escrowClient'
import {
  ESCROW_CHAIN_ID,
  ESCROW_CONTRACT_ADDRESS,
} from './escrowConfig'

interface CreateEscrowParams {
  clientAddress: string | null
  projectTitle: string
  freelancer: string
  arbiter: string
  milestones: {
    title: string
    amount: string
  }[]
}

export async function createEscrowAgreement(
  params: CreateEscrowParams
): Promise<Hash> {
  const provider = window.ethereum

  if (!provider) {
    throw new Error('MetaMask is not installed.')
  }

  if (!ESCROW_CONTRACT_ADDRESS) {
    throw new Error('Escrow contract address is not configured.')
  }

  if (
    !params.clientAddress ||
    !isAddress(params.clientAddress) ||
    !isAddress(params.freelancer) ||
    !isAddress(params.arbiter)
  ) {
    throw new Error('Invalid wallet address.')
  }

  const addresses = [
    params.clientAddress.toLowerCase(),
    params.freelancer.toLowerCase(),
    params.arbiter.toLowerCase(),
  ]

  if (
    addresses.includes('0x0000000000000000000000000000000000000000') ||
    new Set(addresses).size !== 3
  ) {
    throw new Error('Client, Freelancer and Arbiter must be distinct non-zero addresses.')
  }

  if (
    !params.projectTitle.trim() ||
    new TextEncoder().encode(params.projectTitle).length > 120
  ) {
    throw new Error('Invalid project title.')
  }

  if (params.milestones.length < 1 || params.milestones.length > 20) {
    throw new Error('Agreement must have 1 to 20 milestones.')
  }

  const amounts = params.milestones.map((milestone) => {
    if (
      !milestone.title.trim() ||
      new TextEncoder().encode(milestone.title).length > 100 ||
      !/^\d+(\.\d{1,18})?$/.test(milestone.amount)
    ) {
      throw new Error('Invalid milestone title or ETH amount.')
    }

    const wei = parseEther(milestone.amount)

    if (wei <= 0n) {
      throw new Error('Milestone ETH amount must be positive.')
    }

    return wei
  })

  const totalWei = amounts.reduce(
    (sum, amount) => sum + amount,
    0n
  )

  const walletClient = createWalletClient({
    chain: escrowLocalChain,
    transport: custom(provider),
  })

  const [account] = await walletClient.requestAddresses()

  if (
    !account ||
    account.toLowerCase() !== params.clientAddress.toLowerCase()
  ) {
    throw new Error('Connected MetaMask account has changed.')
  }

  const walletChainId = await walletClient.getChainId()
  const rpcChainId = await escrowPublicClient.getChainId()

  if (
    walletChainId !== ESCROW_CHAIN_ID ||
    rpcChainId !== ESCROW_CHAIN_ID
  ) {
    throw new Error('Switch to Hardhat Local (31337).')
  }

  const bytecode = await escrowPublicClient.getCode({
    address: ESCROW_CONTRACT_ADDRESS,
  })

  if (!bytecode || bytecode === '0x') {
    throw new Error('Escrow contract is not deployed on this network.')
  }

  const { request } = await escrowPublicClient.simulateContract({
    address: ESCROW_CONTRACT_ADDRESS,
    abi: escrowAbi,
    functionName: 'createAgreement',
    args: [
      params.projectTitle,
      params.freelancer,
      params.arbiter,
      params.milestones.map((item) => item.title),
      amounts,
    ],
    account,
    value: totalWei,
  })

  const hash = await walletClient.writeContract(request)

  const receipt = await escrowPublicClient.waitForTransactionReceipt({
    hash,
  })

  if (receipt.status !== 'success') {
    throw new Error('Agreement transaction reverted.')
  }

  return hash
}
