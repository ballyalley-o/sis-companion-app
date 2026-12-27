// Give every export one stable ID across Expo's configuration subprocesses.
const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
require('./check-release.cjs')
const builtAt = new Date().toISOString()
const build = `${builtAt.replace(/\D/g, '').slice(0,14)}-${crypto.randomBytes(3).toString('hex')}`
const metadata = { version: require('../package.json').version, build, builtAt }
const target = path.join(__dirname, '../public/release.json')
fs.writeFileSync(target, JSON.stringify(metadata))
const result = spawnSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['expo','export','--platform','web','--output-dir','dist'], { stdio:'inherit', env: {
  ...process.env,
  BUILD_ID: build,
  BUILD_TIME: builtAt,
  EXPO_PUBLIC_RELEASE_VERSION: metadata.version,
  EXPO_PUBLIC_RELEASE_BUILD: build,
  EXPO_PUBLIC_RELEASE_TIME: builtAt,
} })
process.exit(result.status ?? 1)
