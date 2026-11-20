
import { escrowAbi } from './escrowAbi'
import { escrowPublicClient } from './escrowClient'
import { ESCROW_CONTRACT_ADDRESS } from './escrowConfig'

export interface EscrowTimelineEvent {
  eventName: string
  milestoneId: number | null
  transactionHash: string
  blockNumber: bigint
  logIndex: number
  timestamp: number
}

export async function fetchEscrowTimeline(
  agreementId: number
): Promise<EscrowTimelineEvent[]> {
  if (!ESCROW_CONTRACT_ADDRESS) {
    throw new Error('Escrow contract is not deployed yet.')
  }

  if (!Number.isSafeInteger(agreementId) || agreementId < 1) {
    throw new Error('Invalid agreement ID.')
  }

  // Fetch historical events from the escrow contract
  const logs = await escrowPublicClient.getContractEvents({
    address: ESCROW_CONTRACT_ADDRESS,
    abi: escrowAbi,
    fromBlock: 0n,
    toBlock: 'latest',
    strict: true,
  })

  const targetId = BigInt(agreementId)

  // Keep only events belonging to this agreement
  const matchingLogs = logs.flatMap((log) => {
    const args = log.args as
      | { agreementId?: bigint; milestoneId?: bigint }
      | undefined

    if (args?.agreementId !== targetId) {
      return []
    }

    return [{
      eventName: log.eventName ?? 'Unknown',
      milestoneId:
        args.milestoneId === undefined
          ? null
          : Number(args.milestoneId),
      transactionHash: log.transactionHash,
      blockNumber: log.blockNumber,
      logIndex: log.logIndex,
    }]
  })

  // Fetch timestamps for the blocks containing events
  const uniqueBlocks = [
    ...new Set(matchingLogs.map(
      (event) => event.blockNumber.toString()
    )),
  ]

  const blockTimes = new Map<string, number>()

  await Promise.all(
    uniqueBlocks.map(async (blockNumber) => {
      const block = await escrowPublicClient.getBlock({
        blockNumber: BigInt(blockNumber),
      })

      blockTimes.set(blockNumber, Number(block.timestamp))
    })
  )

  // Sort events chronologically
  return matchingLogs
    .map((event) => ({
      ...event,
      timestamp:
        blockTimes.get(event.blockNumber.toString()) ?? 0,
    }))
    .sort((a, b) => {
      if (a.blockNumber === b.blockNumber) {
        return a.logIndex - b.logIndex
      }

      return a.blockNumber < b.blockNumber ? -1 : 1
    })
}
