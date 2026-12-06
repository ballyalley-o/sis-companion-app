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
const viewport = events({ height: 844, offsetTop: 0, scale: 1 })
const window = events({ innerHeight: 900, visualViewport: viewport })
const cleanup = helper.bindWebViewport(window, document)
assert.equal(values.get('--sis-viewport-height'), '844px')
viewport.height = 420
viewport.fire('resize')
assert.equal(values.get('--sis-viewport-height'), '420px', 'Keyboard resize must use visible height')
viewport.offsetTop = 160
viewport.fire('scroll')
assert.equal(values.get('--sis-viewport-top'), '160px', 'Follow Safari panning even when visible height stays unchanged')
assert.equal(Number.parseFloat(values.get('--sis-viewport-top')) + Number.parseFloat(values.get('--sis-viewport-height')), 580, 'Shell bottom must meet the visible keyboard boundary')
viewport.height = 390
window.fire('resize')
assert.equal(values.get('--sis-viewport-height'), '390px', 'Landscape rotation must resize the shell')
viewport.scale = 2
window.fire('resize')
assert.equal(values.get('--sis-viewport-height'), '900px', 'Pinch zoom must not squash the layout')
assert.equal(values.get('--sis-viewport-top'), '0px')
cleanup()
assert.equal(window.listeners.size + viewport.listeners.size, 0)
assert.equal(values.size, 0)
const fallback = events({ innerHeight: 780 })
helper.bindWebViewport(fallback, document)()
assert.equal(values.size, 0)
console.log('Web viewport follows visible height, keyboard and rotation, preserves pinch zoom, and cleans up listeners.')

let scrollTop=100
const form={scrollHeight:1500,clientHeight:400,parentElement:null,getBoundingClientRect:()=>({top:160,bottom:580}),get scrollTop(){return scrollTop},set scrollTop(value){scrollTop=value}}
const input={matches:()=>true,parentElement:form,getBoundingClientRect:()=>({top:560,bottom:616})}
helper.revealFocusedInput({visualViewport:{offsetTop:160,height:420},getComputedStyle:()=>({overflowY:'auto'})},{activeElement:input,body:{}})
assert.equal(scrollTop,148,'Scroll the focused field above the keyboard inside its form')
console.log('Safari vertical pan and focused-field visibility are handled without adding a second keyboard spacer.')
