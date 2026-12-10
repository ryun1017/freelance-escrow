# FreelanceEscrow

FreelanceEscrow is an academic Ethereum-compatible DApp for milestone-based ETH escrow. A Client funds an Agreement, a Freelancer completes milestones and submits evidence, and an Arbiter resolves disputes.

## Main Features

- Create Agreements and fund milestone escrow with ETH.
- Submit evidence as an IPFS CID, either by uploading a file or entering a CID manually.
- Approve milestones to release payment to the Freelancer.
- Raise disputes and let the Arbiter release funds to the Freelancer or refund the Client.
- Cancel an eligible Agreement and return its full deposited escrow to the Client.
- View Agreements, balances, milestones, event timelines, and transaction feedback.
- Authorize evidence uploads against the connected Freelancer, Agreement, and Milestone.

## Technology Stack

- Solidity 0.8.34, Hardhat 3, Ethers 6, and OpenZeppelin Contracts
- React, TypeScript, Vite, viem, and MetaMask
- Express and the Pinata SDK for the optional evidence-upload server

## Repository Structure

```text
contracts/                 Solidity contract, Hardhat configuration, scripts, and tests
frontend/                  React application and frontend tests
frontend/server/            Express Upload Server and its tests
docs/                       ABI, deployment/seed data, and technical documentation
```

## Prerequisites

- Node.js 22.13+ in the 22.x release line, or 24+, and npm 10+. These versions satisfy the locked Hardhat, Vite, and ESLint runtime requirements.
- MetaMask for wallet interaction.
- A Pinata account and server-only JWT with public file-upload permission if you want to upload evidence files. Manual CID entry does not require a Pinata upload.

On Windows, run Hardhat operations and Smart Contract tests in WSL2 if native Windows Hardhat dependencies are blocked. The frontend and Upload Server can run natively on Windows. For a split setup, keep the WSL2 and Windows clones at the same repository revision, install dependencies separately in each environment, and never share `node_modules` between operating systems. Keep the WSL2 clone in the Linux filesystem. Verify that the Windows browser and Upload Server can reach the WSL2 blockchain at the configured RPC URL, `http://127.0.0.1:8545`. Running the entire stack inside WSL2 is an alternative, but that complete configuration has not been verified. Do not disable Windows security protections. Hardhat is installed locally, so a global installation is not needed.

## Install and Run Locally

Clone the repository for the contract work and enter it. On Windows, keep this clone in the WSL2 filesystem; if running the frontend and Upload Server natively, also clone the same revision into a Windows workspace.

```sh
git clone https://github.com/ryun1017/freelance-escrow.git
cd freelance-escrow
```

For a split Windows/WSL2 setup, run Terminals 1 and 2 in the WSL2 clone and Terminals 3 and 4 in the Windows clone; use the same repository revision in both. Install each package's dependencies separately in its respective environment. Confirm the Windows browser and Upload Server can connect to the WSL2 node at `http://127.0.0.1:8545`. For each terminal below, open a fresh terminal at the matching clone's repository root (`freelance-escrow/`); the first `cd` command selects that terminal's package directory. The entire stack can instead be run in WSL2, but that complete setup has not been verified.

### Terminal 1 — local blockchain

Package working directory: `contracts/`

```sh
cd contracts
npm ci
npx hardhat node --chain-id 31337
```

Keep the node running. It serves the local chain on RPC `http://127.0.0.1:8545`, Chain ID `31337`.

### Terminal 2 — deploy and seed the contract

Package working directory: `contracts/`

```sh
cd contracts
npx hardhat run scripts/deployAndSeed.ts --network localhost
```

The script deploys the contract and creates three demo Agreements in completed, active, and disputed states. It writes the deployment address and seed data to `docs/contractAddress.json` and `docs/seed-data.json`. Check the printed contract address against `ESCROW_CONTRACT_ADDRESS` in `frontend/src/contracts/escrowConfig.ts` and `CONTRACT_ADDRESS` in `frontend/server/index.js`; also confirm the frontend RPC URL and chain ID are `http://127.0.0.1:8545` and `31337`. Update the local configuration values if your deployed address differs.

### Terminal 3 — optional evidence Upload Server

Package working directory: `frontend/server/`

For file uploads, create `frontend/server/.env` with your own Pinata JWT:

```dotenv
PINATA_JWT=replace_with_your_Pinata_JWT
```

The JWT belongs only in this server-side file, which is ignored by Git. Never put it in frontend configuration or commit it. The Upload Server requires this variable to start; if you do not need file uploads, skip the server and enter an evidence CID manually in the frontend.

```sh
cd frontend/server
npm ci
node index.js
```

The server listens on `http://127.0.0.1:3001`; its health endpoint is `http://127.0.0.1:3001/health`.

### Terminal 4 — frontend

Package working directory: `frontend/`

```sh
cd frontend
npm ci
npm run dev
```

Open the URL Vite prints (normally `http://localhost:5173`).

### Connect MetaMask

Add a custom network in MetaMask:

| Setting | Value |
| --- | --- |
| Network name | Hardhat Local |
| RPC URL | `http://127.0.0.1:8545` |
| Chain ID | `31337` |
| Currency symbol | `ETH` |

Use only the local test accounts provided by your own Hardhat node. They hold test ETH; never use real funds or publish private keys. Restarting the local blockchain clears its state: redeploy and reseed, then verify the contract address and local settings again.

## Pinata Evidence Uploads

The Upload Server issues a short-lived upload URL after checking the connected wallet's signature and its on-chain Freelancer, Agreement, and Milestone authorization. Pinata's JWT must allow public file uploads. The frontend accepts TXT, PDF, PNG, JPG, JSON, or ZIP files up to 10 MiB (10 × 1024 × 1024 bytes). Uploading a file only obtains and fills in its CID; the Freelancer must submit that CID in a separate on-chain transaction. A CID can also be entered manually without starting the Upload Server or performing a new Pinata upload.

## Demo Workflow

1. Connect the Client account and create an Agreement with funded milestones.
2. Connect as the Freelancer, upload evidence or enter a CID, then submit it for the relevant milestone.
3. As the Client, approve the submitted milestone to release its payment.
4. To demonstrate dispute handling, have a Client or Freelancer raise a dispute on submitted evidence; connect the Arbiter account to resolve it by payment or refund.
5. To demonstrate cancellation, have the Client cancel an eligible Agreement while all milestones remain PENDING and no funds have been settled; the full deposited escrow is returned to the Client. Partially settled Agreements cannot be cancelled.

The deployment script seeds example completed, active, and disputed Agreements. Use the local Client, Freelancer, and Arbiter accounts shown by the deployment output and your Hardhat node; do not use production accounts.

## Testing

Run each command from its package directory:

| Suite | Working directory | Command |
| --- | --- | --- |
| Smart Contract tests (final Solidity test profile) | `contracts/` | `npx hardhat test --test-profile final` |
| Frontend tests only | `frontend/` | `node --test tests/*.test.cjs` |
| Upload Server tests | `frontend/server/` | `npm test` |
| Frontend lint | `frontend/` | `npm run lint` |
| Frontend production build | `frontend/` | `npm run build` |

The frontend test command deliberately selects only `frontend/tests`; run the nested Upload Server suite separately so it is not double-counted.

Three browser-dependent React test groups require a Chrome/Chromium-compatible headless browser. The test helper honors `CHROME_BIN` or checks known browser locations (including Microsoft Edge on Windows). If no compatible browser is found, those tests are skipped; a run with skipped browser tests is not a complete regression PASS.

Previously recorded results—not rerun for this README update—are 50 project-specific Smart Contract test cases (historically verified under WSL2), 232 Frontend tests, and 57 Upload Server tests: 339 project-specific tests total. The integrated Frontend and Upload Server suites account for 289 tests. Counter sample tests are excluded. Final clean-clone verification and representative live end-to-end testing are still pending. See the [Smart Contract test report](docs/contract-test-report.md) for historical test details.

## Scope and Documentation

This is a local educational MVP using test ETH. It has no production deployment and has not received an independent security audit. For implementation details, see the [Smart Contract interface](docs/contract-interface.md), [ABI](docs/escrowAbi.json), and [Frontend guide](frontend/README.md).
