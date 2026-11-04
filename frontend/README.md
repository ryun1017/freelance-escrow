
# FreelanceEscrow DApp - Frontend

A decentralized freelance payment application built with React, TypeScript, Vite, viem, MetaMask, and Solidity smart contracts.

The application supports milestone-based escrow payments and dispute resolution.

## 1. Technology Stack

- React + TypeScript
- Vite
- viem
- MetaMask
- Solidity
- Hardhat Local Network (Chain ID: 31337)

## 2. Implemented Features

### Wallet Connection
- Connect and reconnect MetaMask
- Detect connected wallet and network
- Identify Client, Freelancer, and Arbiter roles

### Dashboard
- Read agreements from the blockchain
- Filter agreements by status
- Display total contracts, deposits, releases, and refunds
- Track settled milestones
- Display cancellation and refund information

### Agreement Creation
- Create an on-chain escrow agreement
- Configure Client, Freelancer, and Arbiter
- Add multiple milestones
- Validate wallet addresses, titles, and ETH amounts
- Deposit escrow ETH using MetaMask

### Milestone Management
- Submit milestone evidence CID (Freelancer)
- Approve milestones and release ETH (Client)
- Raise milestone disputes (Client or Freelancer)

### Dispute Resolution
- Resolve disputes as Arbiter
- Release escrow ETH to Freelancer
- Refund escrow ETH to Client

### Agreement Cancellation
- Cancel eligible active agreements (Client)
- Refund escrowed ETH to Client

## 3. Prerequisites

- Node.js and npm
- MetaMask browser extension
- A running Hardhat Local blockchain
- The FreelanceEscrow smart contract project

The smart contract project is maintained separately from this frontend repository.

## 4. Run the Local Blockchain

Open a terminal in the smart contract project directory:

```powershell
npx hardhat node
```

Keep this terminal running.

Open another terminal in the same directory:

```powershell
npx hardhat run scripts/deployAndSeed.ts --network localhost
```

This deploys the smart contract and creates test agreements.

Record the deployed contract address.

## 5. Configure the Frontend

Check the configuration in:

`src/contracts/escrowConfig.ts`

Ensure the following values match the deployed local contract:

- Chain ID: 31337
- RPC URL: http://127.0.0.1:8545
- Contract address: address returned by deployment

Configure MetaMask for the Hardhat Local network.

Use local Hardhat test accounts only.

## 6. Run the Frontend

Open a terminal in the frontend directory:

```powershell
npm install
npm run dev
```

Open:

http://localhost:5173

## 7. Production Build Check

```powershell
npm run build
```

This runs TypeScript compilation and the Vite production build.

## 8. Local End-to-End Testing

The following workflows have been tested on Hardhat Local:

1. Smart contract deployment and test data seeding
2. Wallet connection and agreement data loading
3. On-chain agreement creation
4. Freelancer evidence submission
5. Client milestone approval and ETH release
6. Milestone dispute submission
7. Arbiter dispute resolution and payment
8. Arbiter dispute resolution and refund
9. Client agreement cancellation and escrow refund
10. Dashboard settlement and refund tracking

Transactions were tested with local test ETH.

## 9. Important Notes

- The current integration targets Hardhat Local (31337).
- This is a development and testing environment.
- Local blockchain data resets when the Hardhat node is restarted.
- Re-deploy the contract after restarting a fresh local node.
- Verify the configured contract address after deployment.
- Do not use real funds or production wallet private keys.
- The frontend and smart contract projects must be set up separately.

## 10. Project Status

Frontend functionality and local smart contract integration have been implemented and tested.

Production deployment, security auditing, and public-network operation are not covered by these local tests.
