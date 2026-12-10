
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

After PR #4 is integrated, the repository contains the frontend, Hardhat contracts, and project documentation together:

```text
freelance-escrow/
  frontend/             React/TypeScript DApp and local upload backend
    server/             Pinata Signed URL API
  contracts/            Solidity, Hardhat, deployment, and tests
  docs/                 Contract interface, ABI, address, seed data, tests
```

Until PR #4 is merged, these paths belong to separate PR branches. Do not follow the monorepo commands below on a branch that does not yet contain `contracts/`.

## 4. Run the Local Blockchain

Open a terminal in the repository root, then switch to `contracts/`:

```powershell
cd contracts
npm ci
npx hardhat node
```

Keep this terminal running.

Open another terminal in `contracts/`:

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

For IPFS upload, create `frontend/server/.env` with a local `PINATA_JWT` (never commit or share this file). Start the backend in a separate terminal:

```powershell
cd frontend/server
npm ci
node index.js
```

Check `http://127.0.0.1:3001/health` for `{ "status": "ok" }`.

In another terminal, run the frontend from the repository root:

```powershell
cd frontend
npm ci
npm run dev
```

Open:

http://localhost:5173

## 7. Build, Tests and Security Checks

```powershell
cd frontend
npm run lint
npm run build
node --test
npm audit

cd server
node --test
npm audit

cd ../../contracts
npx hardhat test
```

The commands above run linting, TypeScript/Vite production build, frontend and upload server tests, dependency audits, and Smart Contract tests. Run commands from the repository root after PR #4 is integrated.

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
- The frontend and contracts have separate npm dependencies, but are intended to live in this repository after PR #4 is integrated.

## 10. Project Status

Frontend functionality and local smart contract integration have been implemented and tested.

Production deployment, security auditing, and public-network operation are not covered by these local tests.
