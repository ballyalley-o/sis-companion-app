const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
const helper = {}
new Function('exports', ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/lib/tool/web-viewport.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(helper)
function events(object) {
 const listeners = new Map()
 return Object.assign(object, { addEventListener: (name, callback) => listeners.set(name, callback), removeEventListener: name => listeners.delete(name), fire: name => listeners.get(name)?.(), listeners })
}
const values = new Map()
const document = { documentElement: { style: { setProperty: (key, value) => values.set(key, value), removeProperty: key => values.delete(key) } } }
const viewport = events({ height: 844, scale: 1 })
const window = events({ innerHeight: 900, visualViewport: viewport })
const cleanup = helper.bindWebViewport(window, document)
assert.equal(values.get('--sis-viewport-height'), '844px')
viewport.height = 420
viewport.fire('resize')
assert.equal(values.get('--sis-viewport-height'), '420px', 'Keyboard resize must use visible height')
viewport.height = 390
window.fire('resize')
assert.equal(values.get('--sis-viewport-height'), '390px', 'Landscape rotation must resize the shell')
viewport.scale = 2
window.fire('resize')
assert.equal(values.get('--sis-viewport-height'), '900px', 'Pinch zoom must not squash the layout')
cleanup()
assert.equal(window.listeners.size + viewport.listeners.size, 0)
assert.equal(values.size, 0)
const fallback = events({ innerHeight: 780 })
helper.bindWebViewport(fallback, document)()
assert.equal(values.size, 0)
console.log('Web viewport follows visible height, keyboard and rotation, preserves pinch zoom, and cleans up listeners.')
