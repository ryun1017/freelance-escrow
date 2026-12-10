const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { createRequire } = require('node:module')
const path = require('node:path')
const { test } = require('node:test')
const { createElement } = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
const ts = require('typescript')
const { base16, base16upper } = require('multiformats/bases/base16')
const { base32, base32upper } = require('multiformats/bases/base32')
const { base36, base36upper } = require('multiformats/bases/base36')
const { base58btc } = require('multiformats/bases/base58')

// Render the same component used by AgreementDetail, with its real gateway helper.
function loadSource(relativePath, imports = {}) {
  const sourcePath = path.resolve(__dirname, relativePath)
  const localRequire = createRequire(sourcePath)
  const { outputText } = ts.transpileModule(readFileSync(sourcePath, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2023,
      jsx: ts.JsxEmit.ReactJSX,
    },
  })
  const exports = {}
  new Function('require', 'exports', outputText)(
    (specifier) => imports[specifier] ?? localRequire(specifier),
    exports,
  )
  return exports
}

const gateway = loadSource('../src/utils/ipfsGateway.ts')
const { getIpfsGatewayUrl } = gateway
const { default: MilestoneEvidence } = loadSource('../src/components/MilestoneEvidence.tsx', {
  '../utils/ipfsGateway': gateway,
})
const renderEvidence = (evidenceCID) => renderToStaticMarkup(createElement(MilestoneEvidence, { evidenceCID }))

const cidV0 = 'QmdfTbBqBPQ7VNxZEYEj14VmRuZBkqFbiwReogJgS1zR1n'
const cidV1 = 'bafybeihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku'

for (const [version, cid] of [['CIDv0', cidV0], ['CIDv1', cidV1]]) {
  test(`${version} produces a secure Pinata gateway link`, () => {
    const url = new URL(getIpfsGatewayUrl(cid))
    assert.equal(url.origin, 'https://gateway.pinata.cloud')
    assert.equal(url.pathname, `/ipfs/${cid}`)
    assert.equal(url.search, '')
    assert.equal(url.hash, '')
    const html = renderEvidence(cid)
    assert.ok(html.includes(`<a href="${url.href}" target="_blank" rel="noopener noreferrer">`))
    assert.ok(html.includes(cid))
  })
}

test('CIDv1 base32upper, base36 and base58btc are normalized to base32', () => {
  const bytes = base32.decode(cidV1)
  for (const base of [base32upper, base36, base58btc]) {
    assert.equal(getIpfsGatewayUrl(base.encode(bytes)), `https://gateway.pinata.cloud/ipfs/${cidV1}`)
  }
})

test('both canonical base16 CIDv1 variants normalize to the existing HTTPS gateway path', () => {
  for (const base of [base16, base16upper]) {
    const cid = base.encode(base32.decode(cidV1))
    const url = `https://gateway.pinata.cloud/ipfs/${cidV1}`
    assert.equal(getIpfsGatewayUrl(cid), url)
    assert.ok(renderEvidence(cid).includes(`href="${url}"`))
  }
  assert.equal(getIpfsGatewayUrl(base36upper.encode(base32.decode(cidV1))),
    `https://gateway.pinata.cloud/ipfs/${cidV1}`)
})

const cidV1Bytes = base32.decode(cidV1)
const invalidEvidence = {
  'base16 malformed or noncanonical CID': [
    base16.encode(cidV1Bytes.slice(0, -1)),
    base16upper.encode(Uint8Array.of(...cidV1Bytes, 0)),
    base16.encode(cidV1Bytes).slice(0, -1),
    'F' + base16.encode(cidV1Bytes).slice(1),
  ],
  'CID-like prefix with invalid structure': [`Qm${'1'.repeat(44)}`, `b${'a'.repeat(58)}`],
  'incorrect digest length or trailing bytes': [
    base32.encode(cidV1Bytes.slice(0, -1)),
    base32.encode(Uint8Array.of(...cidV1Bytes, 0)),
  ],
  'non-canonical CID varint': [base32.encode(Uint8Array.of(0x81, 0, ...cidV1Bytes.slice(1)))],
  'demo evidence CID': ['demo-evidence-001'],
  'unexpected characters or surrounding whitespace': [`${cidV1}\u0000`, ` ${cidV1}`, `\t${cidV0}`, `${cidV1}é`],
  'plain HTTPS URL': ['https://example.com/evidence', `https://gateway.pinata.cloud/ipfs/${cidV1}`],
  'javascript and data protocols': ['javascript:void(0)', 'data:text/plain,evidence'],
  'path traversal, query or fragment': [`${cidV1}/../proof`, `${cidV1}%2f..`, `${cidV1}?file=proof`, `${cidV1}#proof`],
}

for (const [description, values] of Object.entries(invalidEvidence)) {
  test(`${description} stays visible as text without a link`, () => {
    for (const value of values) {
      assert.equal(getIpfsGatewayUrl(value), null, JSON.stringify(value))
      const html = renderEvidence(value)
      assert.ok(html.includes('Evidence CID:'), JSON.stringify(value))
      assert.ok(html.includes(value), JSON.stringify(value))
      assert.doesNotMatch(html, /<a\b/i)
    }
  })
}

test('empty or whitespace-only evidence does not render', () => {
  for (const value of ['', ' \t\n']) {
    assert.equal(getIpfsGatewayUrl(value), null)
    assert.equal(renderEvidence(value), '')
  }
})
