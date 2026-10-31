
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

export async function submitEscrowMilestoneEvidence(
  agreementId: number,
  milestoneId: number,
  cid: string
): Promise<Hash> {
  // 1. Validate Agreement and Milestone IDs
  if (!Number.isSafeInteger(agreementId) || agreementId < 1) {
    throw new Error('Invalid Agreement ID.')
  }

  if (!Number.isSafeInteger(milestoneId) || milestoneId < 0) {
    throw new Error('Invalid Milestone ID.')
  }

  // 2. Validate CID (UTF-8 bytes)
  const cidLength = new TextEncoder().encode(cid).length

  if (!cid.trim() || cidLength > 128) {
    throw new Error('Evidence CID must be 1 to 128 bytes.')
  }

  // 3. Check wallet and contract configuration
  const provider = window.ethereum

  if (!provider) {
    throw new Error('MetaMask is not installed.')
  }

  if (!ESCROW_CONTRACT_ADDRESS) {
    throw new Error('Escrow contract address is not configured.')
  }

  const walletClient = createWalletClient({
    chain: escrowLocalChain,
    transport: custom(provider),
  })

  const [account] = await walletClient.requestAddresses()

  if (!account) {
    throw new Error('Please connect your MetaMask wallet.')
  }

  // 4. Verify network
  const walletChainId = await walletClient.getChainId()
  const rpcChainId = await escrowPublicClient.getChainId()

  if (
    walletChainId !== ESCROW_CHAIN_ID ||
    rpcChainId !== ESCROW_CHAIN_ID
  ) {
    throw new Error('Switch to Hardhat Local (31337).')
  }

  // 5. Verify deployed contract
  const bytecode = await escrowPublicClient.getCode({
    address: ESCROW_CONTRACT_ADDRESS,
  })

  if (!bytecode || bytecode === '0x') {
    throw new Error('Escrow contract is not deployed.')
  }

  // 6. Read current Agreement and Milestone
  const result = await escrowPublicClient.readContract({
    address: ESCROW_CONTRACT_ADDRESS,
    abi: escrowAbi,
    functionName: 'getAgreement',
    args: [BigInt(agreementId)],
  })

  const [agreement, milestones] = result as unknown as [
    {
      freelancer: string
      state: number | bigint
    },
    {
      state: number | bigint
    }[]
  ]

  if (!agreement || !Array.isArray(milestones)) {
    throw new Error('Agreement data could not be loaded.')
  }

  // 7. Verify Freelancer role
  if (
    account.toLowerCase() !==
    agreement.freelancer.toLowerCase()
  ) {
    throw new Error(
      'Only the assigned Freelancer can submit evidence.'
    )
  }

  // Agreement: 0 = ACTIVE, 1 = DISPUTED
  const agreementState = Number(agreement.state)

  if (agreementState !== 0 && agreementState !== 1) {
    throw new Error('Agreement is not active or disputed.')
  }

  const milestone = milestones[milestoneId]

  if (!milestone) {
    throw new Error('Milestone not found.')
  }

  // Milestone: 0 = PENDING, 1 = SUBMITTED
  const milestoneState = Number(milestone.state)

  if (milestoneState !== 0 && milestoneState !== 1) {
    throw new Error(
      'Only PENDING or SUBMITTED milestones accept evidence.'
    )
  }

  // 8. Simulate contract transaction
  const { request } = await escrowPublicClient.simulateContract({
    address: ESCROW_CONTRACT_ADDRESS,
    abi: escrowAbi,
    functionName: 'submitMilestoneEvidence',
    args: [
      BigInt(agreementId),
      BigInt(milestoneId),
      cid,
    ],
    account,
  })

  // 9. Request MetaMask transaction signature
  const hash = await walletClient.writeContract(request)

  // 10. Wait for transaction confirmation
  const receipt =
    await escrowPublicClient.waitForTransactionReceipt({
      hash,
    })

  if (receipt.status !== 'success') {
    throw new Error('Evidence submission transaction reverted.')
  }

  return hash
}


export async function approveEscrowMilestone(
  agreementId: number,
  milestoneId: number
): Promise<Hash> {
  // 1. Validate IDs
  if (!Number.isSafeInteger(agreementId) || agreementId < 1) {
    throw new Error('Invalid Agreement ID.')
  }

  if (!Number.isSafeInteger(milestoneId) || milestoneId < 0) {
    throw new Error('Invalid Milestone ID.')
  }

  // 2. Check MetaMask
  const provider = window.ethereum

  if (!provider) {
    throw new Error('MetaMask is not installed.')
  }

  if (!ESCROW_CONTRACT_ADDRESS) {
    throw new Error('Escrow contract address is not configured.')
  }

  const walletClient = createWalletClient({
    chain: escrowLocalChain,
    transport: custom(provider),
  })

  const [account] = await walletClient.requestAddresses()

  if (!account) {
    throw new Error('Please connect your MetaMask wallet.')
  }

  // 3. Verify network
  const walletChainId = await walletClient.getChainId()
  const rpcChainId = await escrowPublicClient.getChainId()

  if (
    walletChainId !== ESCROW_CHAIN_ID ||
    rpcChainId !== ESCROW_CHAIN_ID
  ) {
    throw new Error('Switch to Hardhat Local (31337).')
  }

  // 4. Verify deployed contract
  const bytecode = await escrowPublicClient.getCode({
    address: ESCROW_CONTRACT_ADDRESS,
  })

  if (!bytecode || bytecode === '0x') {
    throw new Error('Escrow contract is not deployed.')
  }

  // 5. Read Agreement and Milestones
  const result = await escrowPublicClient.readContract({
    address: ESCROW_CONTRACT_ADDRESS,
    abi: escrowAbi,
    functionName: 'getAgreement',
    args: [BigInt(agreementId)],
  })

  const [agreement, milestones] = result as unknown as [
    {
      client: string
      state: number | bigint
      totalDeposited: bigint
      totalReleased: bigint
      totalRefunded: bigint
    },
    {
      state: number | bigint
      amount: bigint
    }[]
  ]

  if (!agreement || !Array.isArray(milestones)) {
    throw new Error('Agreement data could not be loaded.')
  }

  // 6. Verify Client role
  if (
    account.toLowerCase() !== agreement.client.toLowerCase()
  ) {
    throw new Error(
      'Only the assigned Client can approve a milestone.'
    )
  }

  // Agreement: 0 = ACTIVE, 1 = DISPUTED
  const agreementState = Number(agreement.state)

  if (agreementState !== 0 && agreementState !== 1) {
    throw new Error('Agreement is not active or disputed.')
  }

  // 7. Verify Milestone
  const milestone = milestones[milestoneId]

  if (!milestone) {
    throw new Error('Milestone not found.')
  }

  // Milestone: 1 = SUBMITTED
  if (Number(milestone.state) !== 1) {
    throw new Error(
      'Only SUBMITTED milestones can be approved.'
    )
  }

  // 8. Check remaining escrow funds
  const settled =
    agreement.totalReleased + agreement.totalRefunded

  const remaining = agreement.totalDeposited - settled

  if (remaining < milestone.amount) {
    throw new Error('Insufficient escrow funds.')
  }

  // 9. Simulate approval and payment
  const { request } = await escrowPublicClient.simulateContract({
    address: ESCROW_CONTRACT_ADDRESS,
    abi: escrowAbi,
    functionName: 'approveMilestone',
    args: [
      BigInt(agreementId),
      BigInt(milestoneId),
    ],
    account,
  })

  // 10. Request MetaMask confirmation
  const hash = await walletClient.writeContract(request)

  // 11. Wait for transaction receipt
  const receipt =
    await escrowPublicClient.waitForTransactionReceipt({
      hash,
    })

  if (receipt.status !== 'success') {
    throw new Error('Milestone approval transaction reverted.')
  }

  return hash
}

export async function raiseEscrowDispute(
  agreementId: number,
  milestoneId: number,
  reason: string
): Promise<Hash> {
  // 1. Validate Agreement and Milestone IDs
  if (!Number.isSafeInteger(agreementId) || agreementId < 1) {
    throw new Error('Invalid Agreement ID.')
  }

  if (!Number.isSafeInteger(milestoneId) || milestoneId < 0) {
    throw new Error('Invalid Milestone ID.')
  }

  // 2. Validate dispute reason (UTF-8 bytes)
  const trimmedReason = reason.trim()
  const reasonLength = new TextEncoder().encode(trimmedReason).length

  if (reasonLength === 0 || reasonLength > 500) {
    throw new Error('Dispute reason must be 1 to 500 UTF-8 bytes.')
  }

  // 3. Check MetaMask and contract configuration
  const provider = window.ethereum

  if (!provider) {
    throw new Error('MetaMask is not installed.')
  }

  if (!ESCROW_CONTRACT_ADDRESS) {
    throw new Error('Escrow contract address is not configured.')
  }

  const walletClient = createWalletClient({
    chain: escrowLocalChain,
    transport: custom(provider),
  })

  const [account] = await walletClient.requestAddresses()

  if (!account) {
    throw new Error('Please connect your MetaMask wallet.')
  }

  // 4. Verify network
  const walletChainId = await walletClient.getChainId()
  const rpcChainId = await escrowPublicClient.getChainId()

  if (
    walletChainId !== ESCROW_CHAIN_ID ||
    rpcChainId !== ESCROW_CHAIN_ID
  ) {
    throw new Error('Switch to Hardhat Local (31337).')
  }

  // 5. Verify contract deployment
  const bytecode = await escrowPublicClient.getCode({
    address: ESCROW_CONTRACT_ADDRESS,
  })

  if (!bytecode || bytecode === '0x') {
    throw new Error('Escrow contract is not deployed.')
  }

  // 6. Read Agreement and Milestone data
  const result = await escrowPublicClient.readContract({
    address: ESCROW_CONTRACT_ADDRESS,
    abi: escrowAbi,
    functionName: 'getAgreement',
    args: [BigInt(agreementId)],
  })

  const [agreement, milestones] = result as unknown as [
    {
      client: string
      freelancer: string
      state: number | bigint
    },
    {
      state: number | bigint
    }[]
  ]

  if (!agreement || !Array.isArray(milestones)) {
    throw new Error('Agreement data could not be loaded.')
  }

  // 7. Only Client or Freelancer may raise a dispute
  const walletAddress = account.toLowerCase()

  const isClient =
    walletAddress === agreement.client.toLowerCase()

  const isFreelancer =
    walletAddress === agreement.freelancer.toLowerCase()

  if (!isClient && !isFreelancer) {
    throw new Error(
      'Only the Client or Freelancer can raise a dispute.'
    )
  }

  // 8. Agreement must be ACTIVE (0) or DISPUTED (1)
  const agreementState = Number(agreement.state)

  if (agreementState !== 0 && agreementState !== 1) {
    throw new Error('Agreement is not active or disputed.')
  }

  // 9. Milestone must be SUBMITTED (1)
  const milestone = milestones[milestoneId]

  if (!milestone) {
    throw new Error('Milestone not found.')
  }

  if (Number(milestone.state) !== 1) {
    throw new Error(
      'Only SUBMITTED milestones can be disputed.'
    )
  }

  // 10. Simulate the smart contract transaction
  const { request } = await escrowPublicClient.simulateContract({
    address: ESCROW_CONTRACT_ADDRESS,
    abi: escrowAbi,
    functionName: 'raiseDispute',
    args: [
      BigInt(agreementId),
      BigInt(milestoneId),
      trimmedReason,
    ],
    account,
  })

  // 11. Request MetaMask confirmation
  const hash = await walletClient.writeContract(request)

  // 12. Wait for transaction confirmation
  const receipt =
    await escrowPublicClient.waitForTransactionReceipt({
      hash,
    })

  if (receipt.status !== 'success') {
    throw new Error('Dispute transaction reverted.')
  }

  return hash
}

export async function resolveEscrowDispute(
  agreementId: number,
  milestoneId: number,
  releaseToFreelancer: boolean
): Promise<Hash> {
  // 1. Validate IDs
  if (!Number.isSafeInteger(agreementId) || agreementId < 1) {
    throw new Error('Invalid Agreement ID.')
  }

  if (!Number.isSafeInteger(milestoneId) || milestoneId < 0) {
    throw new Error('Invalid Milestone ID.')
  }

  // 2. Check MetaMask and contract configuration
  const provider = window.ethereum

  if (!provider) {
    throw new Error('MetaMask is not installed.')
  }

  if (!ESCROW_CONTRACT_ADDRESS) {
    throw new Error('Escrow contract address is not configured.')
  }

  const walletClient = createWalletClient({
    chain: escrowLocalChain,
    transport: custom(provider),
  })

  const [account] = await walletClient.requestAddresses()

  if (!account) {
    throw new Error('Please connect your MetaMask wallet.')
  }

  // 3. Verify network
  const walletChainId = await walletClient.getChainId()
  const rpcChainId = await escrowPublicClient.getChainId()

  if (
    walletChainId !== ESCROW_CHAIN_ID ||
    rpcChainId !== ESCROW_CHAIN_ID
  ) {
    throw new Error('Switch to Hardhat Local (31337).')
  }

  // 4. Verify contract deployment
  const bytecode = await escrowPublicClient.getCode({
    address: ESCROW_CONTRACT_ADDRESS,
  })

  if (!bytecode || bytecode === '0x') {
    throw new Error('Escrow contract is not deployed.')
  }

  // 5. Read the Agreement and verify Arbiter
  const result = await escrowPublicClient.readContract({
    address: ESCROW_CONTRACT_ADDRESS,
    abi: escrowAbi,
    functionName: 'getAgreement',
    args: [BigInt(agreementId)],
  })

  const [agreement] = result as unknown as [
    {
      arbiter: string
    },
    unknown[]
  ]

  if (!agreement) {
    throw new Error('Agreement not found.')
  }

  if (
    account.toLowerCase() !==
    agreement.arbiter.toLowerCase()
  ) {
    throw new Error(
      'Only the Agreement Arbiter can resolve a dispute.'
    )
  }

  // 6. Simulate the transaction
  // Smart contract checks dispute status,
  // milestone status, and remaining escrow funds.
  const { request } =
    await escrowPublicClient.simulateContract({
      address: ESCROW_CONTRACT_ADDRESS,
      abi: escrowAbi,
      functionName: 'resolveDispute',
      args: [
        BigInt(agreementId),
        BigInt(milestoneId),
        releaseToFreelancer,
      ],
      account,
    })

  // 7. Request MetaMask confirmation
  const hash = await walletClient.writeContract(request)

  // 8. Wait for transaction confirmation
  const receipt =
    await escrowPublicClient.waitForTransactionReceipt({
      hash,
    })

  if (receipt.status !== 'success') {
    throw new Error('Dispute resolution transaction reverted.')
  }

  return hash
}

export async function cancelEscrowAgreement(
  agreementId: number
): Promise<Hash> {
  // 1. Validate Agreement ID
  if (!Number.isSafeInteger(agreementId) || agreementId < 1) {
    throw new Error('Invalid Agreement ID.')
  }

  // 2. Check MetaMask and contract configuration
  const provider = window.ethereum

  if (!provider) {
    throw new Error('MetaMask is not installed.')
  }

  if (!ESCROW_CONTRACT_ADDRESS) {
    throw new Error('Escrow contract address is not configured.')
  }

  const walletClient = createWalletClient({
    chain: escrowLocalChain,
    transport: custom(provider),
  })

  const [account] = await walletClient.requestAddresses()

  if (!account) {
    throw new Error('Please connect your MetaMask wallet.')
  }

  // 3. Verify network
  const walletChainId = await walletClient.getChainId()
  const rpcChainId = await escrowPublicClient.getChainId()

  if (
    walletChainId !== ESCROW_CHAIN_ID ||
    rpcChainId !== ESCROW_CHAIN_ID
  ) {
    throw new Error('Switch to Hardhat Local (31337).')
  }

  // 4. Verify contract deployment
  const bytecode = await escrowPublicClient.getCode({
    address: ESCROW_CONTRACT_ADDRESS,
  })

  if (!bytecode || bytecode === '0x') {
    throw new Error('Escrow contract is not deployed.')
  }

  // 5. Read Agreement and verify Client
  const result = await escrowPublicClient.readContract({
    address: ESCROW_CONTRACT_ADDRESS,
    abi: escrowAbi,
    functionName: 'getAgreement',
    args: [BigInt(agreementId)],
  })

  const [agreement] = result as unknown as [
    {
      client: string
    },
    unknown[]
  ]

  if (!agreement) {
    throw new Error('Agreement not found.')
  }

  if (
    account.toLowerCase() !==
    agreement.client.toLowerCase()
  ) {
    throw new Error(
      'Only the Agreement Client can cancel this agreement.'
    )
  }

  // 6. Simulate the cancellation transaction
  // The contract checks ACTIVE status, no prior
  // payouts/refunds, no disputes, and PENDING milestones.
  const { request } =
    await escrowPublicClient.simulateContract({
      address: ESCROW_CONTRACT_ADDRESS,
      abi: escrowAbi,
      functionName: 'cancelAndRefund',
      args: [BigInt(agreementId)],
      account,
    })

  // 7. Request MetaMask confirmation
  const hash = await walletClient.writeContract(request)

  // 8. Wait for transaction confirmation
  const receipt =
    await escrowPublicClient.waitForTransactionReceipt({
      hash,
    })

  if (receipt.status !== 'success') {
    throw new Error(
      'Agreement cancellation transaction reverted.'
    )
  }

  return hash
}


