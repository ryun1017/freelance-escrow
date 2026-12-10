# Frontend

The React and TypeScript app is the browser interface for the FreelanceEscrow contracts. The repository-level [README](../README.md) is the primary guide for installing and running the full local project.

## Features

- Connect MetaMask and view Client, Freelancer, and Arbiter Agreement and Milestone actions.
- Create funded Agreements, submit evidence CIDs, approve milestones, raise and resolve disputes, and cancel eligible Agreements.
- Cancellation returns the full deposited escrow and is only allowed while every Milestone is PENDING and no funds have been settled.
- Review Agreement status, balances, event timelines, and transaction feedback.
- Upload evidence files to IPFS through the optional Express server. A file upload only obtains a CID; submitting that CID on-chain is a separate transaction. Manual CID entry is also available.

Transactions show signing, confirmation, or an unverified-receipt state. If a receipt cannot be confirmed, use **Check Receipt Again** to check the existing transaction rather than resubmitting it. Terminal transaction feedback is presented globally.

## Frontend Setup

From `frontend/`, install the locked dependencies and start Vite:

```sh
npm ci
npm run dev
```

Configure the local chain in `src/contracts/escrowConfig.ts`:

- Chain ID: `31337`
- RPC URL: `http://127.0.0.1:8545`
- Contract address: must match the address deployed on the local Hardhat chain

The Upload Server also verifies the same local chain and contract address in `server/index.js`. If the deployed address differs from the checked-in default, update both configurations for local use.

## Evidence Upload Server

File uploads require the server in `server/`, a running Hardhat Local chain, and `server/.env` containing a Pinata `PINATA_JWT` with public file-upload permission. The JWT must remain server-side; never add it to frontend configuration. The server requires this value to start. Supported files are TXT, PDF, PNG, JPG, JSON, and ZIP, up to 10 MiB (10 × 1024 × 1024 bytes). Manual CID entry and on-chain submission do not require a new Pinata upload.

From `frontend/server/`:

```sh
npm ci
node index.js
```

The server listens on `http://127.0.0.1:3001`. See the [root setup guide](../README.md) for the full local-network and Pinata configuration steps.

## Checks

Run these commands from `frontend/`:

```sh
node --test tests/*.test.cjs
npm run lint
npm run build
```

The Upload Server test suite is separate. Run `npm test` from `frontend/server/`; do not use an unrestricted frontend-root `node --test` command if you want to keep suite counts distinct.

Three browser-dependent React test groups require a Chrome/Chromium-compatible headless browser. The test helper honors `CHROME_BIN` or checks known browser locations (including Microsoft Edge on Windows). If no compatible browser is found, those tests are skipped; a run with skipped browser tests is not a complete regression PASS.
