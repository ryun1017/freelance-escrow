const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const { existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const browser = [
  process.env.CHROME_BIN,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].find((candidate) => candidate && existsSync(candidate))

async function runBrowserFixture(fixture, { plugins = [], browserFlags = [] } = {}) {
  const { build } = await import('vite')
  const { default: react } = await import('@vitejs/plugin-react')
  const built = await build({
    root: path.resolve(__dirname, '..', '..'),
    configFile: false,
    logLevel: 'silent',
    plugins: [...plugins, react()],
    define: { 'process.env.NODE_ENV': JSON.stringify('development') },
    build: {
      write: false,
      minify: false,
      lib: {
        entry: path.resolve(__dirname, '..', 'fixtures', fixture),
        formats: ['iife'],
        name: 'BrowserFixture',
      },
    },
  })
  const outputs = (Array.isArray(built) ? built : [built]).flatMap((bundle) => bundle.output)
  const script = outputs.find((item) => item.type === 'chunk').code
  const styles = outputs.filter((item) => item.type === 'asset' && item.fileName.endsWith('.css'))
    .map((item) => Buffer.from(item.source).toString()).join('\n')
  const tempParent = realpathSync(tmpdir())
  const tempDirectory = mkdtempSync(path.join(tempParent, 'freelance-browser-test-'))
  try {
    const htmlPath = path.join(tempDirectory, 'index.html')
    writeFileSync(htmlPath, `<!doctype html><html><head><style data-fixture-styles>${styles.replaceAll(/<\/style/gi, '<\\/style')}</style></head><body><pre id="browser-test-results"></pre><script>${script.replaceAll('</script', '<\\/script')}</script></body></html>`)
    const result = spawnSync(browser, [
      '--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
      '--disable-background-networking', '--disable-extensions',
      `--user-data-dir=${path.join(tempDirectory, 'profile')}`,
      ...browserFlags,
      '--dump-dom', pathToFileURL(htmlPath).href,
    ], { encoding: 'utf8', windowsHide: true, timeout: 45000, maxBuffer: 5 * 1024 * 1024 })
    assert.ifError(result.error)
    assert.equal(result.status, 0, 'Headless browser did not exit successfully')
    const encoded = result.stdout.match(/<pre id="browser-test-results">([A-Za-z0-9+/=]+)<\/pre>/)?.[1]
    assert.ok(encoded, 'Browser did not return fixture results')
    const cases = JSON.parse(Buffer.from(encoded, 'base64').toString('utf8'))
    return cases
  } finally {
    // Delete only the unique temporary test directory created above.
    assert.equal(path.dirname(path.resolve(tempDirectory)), tempParent)
    assert.ok(path.basename(tempDirectory).startsWith('freelance-browser-test-'))
    rmSync(tempDirectory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  }
}

module.exports = { browser, runBrowserFixture }
