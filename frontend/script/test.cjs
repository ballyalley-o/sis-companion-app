const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')

const root = path.resolve(__dirname, '..')
const files = fs.readdirSync(path.join(root, 'test')).filter(file => /^test-.*\.cjs$/.test(file)).sort()
let failed = 0
for (const file of files) {
  const result = spawnSync(process.execPath, [path.join('test', file)], {
    cwd: root,
    stdio: 'inherit',
    timeout: 60000,
  })
  if (result.status !== 0) {
    failed++
    console.error(`Failed: ${file}${result.error ? ` (${result.error.message})` : ''}`)
  }
}
console.log(`${files.length - failed}/${files.length} frontend regression suites passed`)
process.exitCode = failed ? 1 : 0
