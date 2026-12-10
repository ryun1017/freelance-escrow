const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { createRequire } = require('node:module')
const path = require('node:path')
const { test } = require('node:test')
const ts = require('typescript')
const { BaseError, ContractFunctionRevertedError, encodeErrorResult, parseAbi } = require('viem')
const abi = require('../src/contracts/escrowAbi.json')
// Solidity built-ins are not custom errors in the project's contract ABI.
const builtinAbi = parseAbi(['error Error(string message)', 'error Panic(uint256 reason)'])

// Load the actual TypeScript decoder with the existing compiler and real ABI.
// No browser, RPC, test framework dependency, or generated files are needed.
const sourcePath = path.resolve(__dirname, '../src/utils/transactionError.ts')
const localRequire = createRequire(sourcePath)
const compiled = ts.transpileModule(readFileSync(sourcePath, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 },
}).outputText
const exportsObject = {}
new Function('require', 'exports', compiled)((specifier) =>
  specifier === '../contracts/escrowAbi' ? { escrowAbi: abi } : localRequire(specifier),
exportsObject)
const { getTransactionErrorMessage: decode } = exportsObject

const expectedCustom = {
  AgreementNotFound: 'Agreement not found. Refresh the dashboard and select an existing agreement.',
  CancellationNotAllowed: 'This agreement cannot be cancelled in its current state. Refresh its milestones and payment history.',
  DepositMismatch: 'The ETH deposit does not match the total milestone amount. Check the amounts and try again.',
  DirectETHNotAccepted: 'Direct ETH transfers are not accepted. Deposit ETH through Create Agreement.',
  DuplicateRoles: 'Client, Freelancer and Arbiter must be distinct wallet addresses.',
  EmptyText: 'A required text field is empty. Check the title, evidence CID or dispute reason.',
  InvalidAddress: 'A wallet address is invalid. Use valid, non-zero participant addresses.',
  InvalidAgreementState: 'This action is not allowed in the current agreement state. Refresh the agreement.',
  InvalidMilestoneAmount: 'A milestone amount is invalid. Enter a positive ETH amount for each milestone.',
  InvalidMilestoneCount: 'An agreement must contain between 1 and 20 milestones.',
  InvalidMilestoneState: 'This action is not allowed in the current milestone state. Refresh the agreement.',
  MilestoneNotFound: 'Milestone not found. Refresh the agreement and select an existing milestone.',
  NotArbiter: 'Only the assigned Arbiter can perform this action. Select the Arbiter wallet.',
  NotClient: 'Only the assigned Client can perform this action. Select the Client wallet.',
  NotFreelancer: 'Only the assigned Freelancer can perform this action. Select the Freelancer wallet.',
  NotParticipant: 'Only the agreement Client or Freelancer can perform this action.',
  ReentrancyGuardReentrantCall: 'The contract blocked a reentrant call. Do not repeat this transaction; review the contract interaction.',
  TextTooLong: 'A text field exceeds the contract limit. Shorten the title, evidence CID or dispute reason.',
  TransferFailed: 'The contract could not transfer ETH to the recipient. Check the recipient wallet or contract before retrying.',
}

test('message coverage matches all custom errors in the real ABI', () => {
  assert.deepEqual(Object.keys(expectedCustom).sort(),
    abi.filter((item) => item.type === 'error').map((item) => item.name).sort())
})

for (const item of abi.filter((item) => item.type === 'error')) {
  test(`decodes ${item.name} from raw data, nested RPC data, viem cause and text`, () => {
    const args = item.inputs.map((input) => input.type === 'address'
      ? '0x0000000000000000000000000000000000000001' : 1n)
    const data = encodeErrorResult({ abi, errorName: item.name, args })
    const expected = expectedCustom[item.name]
    assert.equal(decode({ data }), expected)
    assert.equal(decode({ error: { data: { originalError: { data } } } }), expected)
    const reverted = new ContractFunctionRevertedError({ abi, data, functionName: 'createAgreement' })
    assert.equal(decode(new BaseError('Outer RPC failure', { cause: reverted })), expected)
    assert.equal(decode(new Error(`${item.name}(...)`)), expected)
  })
}

const cases = [
  ['nested user rejection code', { cause: { code: 4001 } }, 'Transaction was cancelled in MetaMask.'],
  ['user rejection text', new Error('User rejected the request.'), 'Transaction was cancelled in MetaMask.'],
  ['nested wrong chain', { cause: { name: 'ChainMismatchError' } }, 'Please switch MetaMask to Hardhat Local (Chain ID: 31337).'],
  ['wrong network text', new Error('Switch to Hardhat Local (31337).'), 'Please switch MetaMask to Hardhat Local (Chain ID: 31337).'],
  ['insufficient ETH', { cause: new Error('insufficient funds for gas * price + value') }, 'Insufficient ETH balance to cover the transaction value and gas fees.'],
  ['out of gas', new Error('out of gas'), 'The transaction gas limit is too low. Review the gas estimate before retrying.'],
  ['nested network failure', { cause: new TypeError('Failed to fetch') }, 'Unable to connect to the local blockchain. Check that Hardhat is running and the RPC connection is available.'],
  ['provider disconnected', { code: 4900 }, 'Unable to connect to the local blockchain. Check that Hardhat is running and the RPC connection is available.'],
  ['timeout', { cause: { name: 'TimeoutError' } }, 'Unable to connect to the local blockchain. Check that Hardhat is running and the RPC connection is available.'],
  ['deployment unavailable', new Error('Escrow contract is not deployed.'), 'Escrow contract is unavailable. Check your local deployment.'],
  ['nonce', new Error('nonce too low'), 'Wallet transaction history is out of sync. Check MetaMask activity and nonce data for the local test network.'],
  ['permission validation', new Error('Only the assigned Freelancer can submit evidence.'), 'Only the assigned Freelancer can submit evidence.'],
  ['nested state validation', { cause: new Error('Only SUBMITTED milestones can be approved.') }, 'Only SUBMITTED milestones can be approved.'],
  ['input validation', new Error('Evidence CID must be 1 to 128 bytes.'), 'Evidence CID must be 1 to 128 bytes.'],
  ['unknown selector', { data: '0xdeadbeef' }, 'The contract returned an unrecognized error (selector 0xdeadbeef). Check the deployed contract and ABI before retrying.'],
  ['malformed data', { data: 'not hex', code: -32603 }, 'Transaction failed (wallet/RPC code -32603). Check your wallet, network, and agreement status before retrying.'],
  ['empty revert', { data: '0x', message: 'execution reverted' }, 'The contract rejected this transaction, but its revert reason could not be identified. Refresh the agreement and check its permissions and state.'],
  ['unknown sensitive payload', new Error('Unexpected failure; authorization=[test sentinel]\nstack trace'), 'Transaction failed. Check your wallet, network, and agreement status before retrying.'],
  ['null fallback', null, 'Transaction failed. Check your wallet, network, and agreement status before retrying.'],
  ['prototype name is not a custom error', { data: { errorName: 'constructor' } }, 'Transaction failed. Check your wallet, network, and agreement status before retrying.'],
]
for (const [name, input, expected] of cases) {
  test(name, () => assert.equal(decode(input), expected))
}

test('Solidity Error(string) preserves known application validation', () => {
  const data = encodeErrorResult({ abi: builtinAbi, errorName: 'Error', args: ['Insufficient escrow funds.'] })
  assert.equal(decode({ data }), 'Insufficient escrow funds.')
})

test('Solidity Error(string) does not expose an unknown reason', () => {
  const data = encodeErrorResult({ abi: builtinAbi, errorName: 'Error', args: ['authorization=[test sentinel]'] })
  assert.match(decode({ data }), /revert reason could not be identified/)
  assert.doesNotMatch(decode({ data }), /sentinel|authorization/)
})

test('Solidity panic reports an internal contract error', () => {
  const data = encodeErrorResult({ abi: builtinAbi, errorName: 'Panic', args: [0x11n] })
  assert.match(decode({ data }), /internal execution error \(Solidity panic\)/)
})

test('cyclic causes terminate safely', () => {
  const input = { code: -32603 }
  input.cause = input
  assert.equal(decode(input), 'Transaction failed (wallet/RPC code -32603). Check your wallet, network, and agreement status before retrying.')
})

test('a deep nested cause is bounded', () => {
  let input = {}
  for (let i = 0; i < 100; i++) input = { cause: input }
  assert.equal(decode(input), 'Transaction failed. Check your wallet, network, and agreement status before retrying.')
})
