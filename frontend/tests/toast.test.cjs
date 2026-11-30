const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const { existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { test } = require('node:test')

const browser = [
  process.env.CHROME_BIN,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].find((candidate) => candidate && existsSync(candidate))

test('Toast effects in a real headless browser with a controlled clock', {
  skip: browser ? false : 'Install Chrome/Chromium or set CHROME_BIN to run React effect tests.',
  timeout: 60000,
}, async (t) => {
  const { build } = await import('vite')
  const { default: react } = await import('@vitejs/plugin-react')
  const built = await build({
    root: path.resolve(__dirname, '..'),
    configFile: false,
    logLevel: 'silent',
    plugins: [react()],
    define: { 'process.env.NODE_ENV': JSON.stringify('development') },
    build: {
      write: false,
      minify: false,
      lib: {
        entry: path.join(__dirname, 'fixtures/toast-timers.jsx'),
        formats: ['iife'],
        name: 'ToastTimerTests',
      },
    },
  })
  const outputs = (Array.isArray(built) ? built : [built]).flatMap((bundle) => bundle.output)
  const script = outputs.find((item) => item.type === 'chunk').code
  const tempParent = realpathSync(tmpdir())
  const tempDirectory = mkdtempSync(path.join(tempParent, 'freelance-toast-test-'))
  try {
    const htmlPath = path.join(tempDirectory, 'index.html')
    writeFileSync(htmlPath, `<html><body><pre id="toast-test-results"></pre><script>${script.replaceAll('</script', '<\\/script')}</script></body></html>`)
    const result = spawnSync(browser, [
      '--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
      '--disable-background-networking', '--disable-extensions',
      `--user-data-dir=${path.join(tempDirectory, 'profile')}`,
      '--dump-dom', pathToFileURL(htmlPath).href,
    ], { encoding: 'utf8', windowsHide: true, timeout: 45000, maxBuffer: 5 * 1024 * 1024 })
    assert.ifError(result.error)
    assert.equal(result.status, 0, 'Headless browser did not exit successfully')
    const encoded = result.stdout.match(/<pre id="toast-test-results">([A-Za-z0-9+/=]+)<\/pre>/)?.[1]
    assert.ok(encoded, 'Browser did not return fixture results')
    const cases = JSON.parse(Buffer.from(encoded, 'base64').toString('utf8'))
    assert.equal(cases.length, 11)
    for (const item of cases) {
      await t.test(item.name, () => assert.equal(item.pass, true, item.error))
    }
  } finally {
    // Delete only the unique temporary test directory created above.
    assert.equal(path.dirname(path.resolve(tempDirectory)), tempParent)
    assert.ok(path.basename(tempDirectory).startsWith('freelance-toast-test-'))
    rmSync(tempDirectory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  }
})
