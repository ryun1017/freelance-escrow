import { useEscrowTransaction } from '../../src/hooks/useEscrowTransaction'

let rpc
const fixtureHash = '0x' + 'a'.repeat(64)

export function setMockRpc(implementation) {
  rpc = implementation
}

export function fetchAgreementDetail(id) {
  return rpc.detail(id)
}

export function fetchDashboardAgreements() {
  return rpc.dashboard()
}

export function fetchEscrowTimeline(id) {
  return rpc.timeline(id)
}

export async function confirmEscrowReceipt(hash) {
  return { hash, status: 'success' }
}

export async function getEscrowReceiptStartBlock() { return 20n }

export default function ConfirmedEvidence({ agreementId, milestoneId }) {
  const { start } = useEscrowTransaction('Submit evidence', agreementId, milestoneId)
  return <button onClick={() => start(async () => fixtureHash)}>Confirm evidence (mock)</button>
}
