
import { createPublicClient, defineChain, http } from 'viem'
import {
  ESCROW_CHAIN_ID,
  ESCROW_RPC_URL,
} from './escrowConfig'

export const escrowLocalChain = defineChain({
  id: ESCROW_CHAIN_ID,
  name: 'Hardhat Local',
  nativeCurrency: {
    name: 'Ether',
    symbol: 'ETH',
    decimals: 18,
  },
  rpcUrls: {
    default: {
      http: [ESCROW_RPC_URL],
    },
  },
})

export const escrowPublicClient = createPublicClient({
  chain: escrowLocalChain,
  transport: http(ESCROW_RPC_URL),
})
