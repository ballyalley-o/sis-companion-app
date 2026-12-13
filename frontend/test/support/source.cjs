const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')
const root = path.join(__dirname, '../..')

// Resolve local source modules so refactors do not require copying business logic into mocks.
function source(entry, mocks = {}, globals = {}) {
  const cache = new Map()
  function load(file) {
    if (cache.has(file)) return cache.get(file)
    const exported = {}
    cache.set(file, exported)
    const output = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText
    vm.runInNewContext(output, { exports: exported, Error, console, setTimeout, clearTimeout, URL, ...globals, require(name) {
      if (Object.hasOwn(mocks, name)) return mocks[name]
      const base = name.startsWith('.') ? path.resolve(path.dirname(file), name) : path.join(root, 'src', name)
      const local = ['', '.ts', '.tsx', '/index.ts'].map(ext => base + ext).find(candidate => fs.existsSync(candidate) && fs.statSync(candidate).isFile())
      return local ? load(local) : require(name)
    } }, { filename: file })
    return exported
  }
  return load(path.resolve(root, entry))
}
module.exports = { source }
