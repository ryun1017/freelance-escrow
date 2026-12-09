import type { TransactionScope } from '../contracts/escrowTransactions'

export interface CreateAgreementDraftIdentity {
  revision: number
  account: string
  chainId: number
}

export interface WalletContextIdentity {
  account: string | null
  chainId: number | null
}

export function shouldClearConfirmedCreateAgreementDraft(
  submission: CreateAgreementDraftIdentity | null,
  currentDraft: CreateAgreementDraftIdentity | null,
  currentWallet: WalletContextIdentity,
  scope: Pick<TransactionScope, 'operation' | 'account' | 'chainId'>,
): boolean {
  if (!submission || !currentDraft || scope.operation !== 'Create agreement') return false

  const submittedAccount = submission.account.toLowerCase()
  return submission.revision === currentDraft.revision &&
    submittedAccount === currentDraft.account.toLowerCase() &&
    submission.chainId === currentDraft.chainId &&
    submittedAccount === scope.account.toLowerCase() &&
    submission.chainId === scope.chainId &&
    submittedAccount === currentWallet.account?.toLowerCase() &&
    submission.chainId === currentWallet.chainId
}
