const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const root = path.resolve(__dirname, '../..')
const pkg = require('../package.json')
const history = require('../src/config/release-history.json')
if (history[0]?.version !== pkg.version || !history[0]?.notes?.length || history[0].notes.some(note => typeof note !== 'string' || !note.trim())) {
  throw new Error('Add What’s new notes for the current app version before building.')
}
const base = process.argv[process.argv.indexOf('--base') + 1]
if (process.argv.includes('--base')) {
  if (!/^[a-f0-9]{40}$/.test(base || '')) throw new Error('Use a full base commit SHA')
  const files = execFileSync('git', ['diff', '--name-only', `${base}...HEAD`], { cwd: root, encoding: 'utf8' }).trim().split('\n')
  if (files.some(file => /^(frontend|backend|guide)\//.test(file)) && !files.includes('frontend/src/config/release-history.json')) {
    throw new Error('App updates must include a What’s new entry in release-history.json.')
  }
}
console.log(`Release notes verified for v${pkg.version}`)
