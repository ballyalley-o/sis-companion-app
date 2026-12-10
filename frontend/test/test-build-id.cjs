const assert=require('node:assert/strict')
const path=require('node:path')
process.env.BUILD_ID='20261210020000-test12'
process.env.BUILD_TIME='2026-12-10T02:00:00.000Z'
process.env.BUILD_COMMIT='a'.repeat(40)
const config=require(path.join(__dirname,'../app.config.js'))
const one=config({config:{extra:{}}}).extra.release
const two=config({config:{extra:{}}}).extra.release
assert.equal(one.build,process.env.BUILD_ID)
assert.equal(one.builtAt,process.env.BUILD_TIME)
assert.equal(one.version,require('../package.json').version)
assert.deepEqual(one,two)
assert(require('../src/config/release-history.json').some(row=>row.version===one.version))
console.log('Build identity, release version and history remain consistent across config reads.')
