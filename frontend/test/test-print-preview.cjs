const assert = require('node:assert/strict')
const { source } = require('./support/source.cjs')
const { printReturnLink, isIosBrowser } = source('src/feature/print/service/preview.web.ts')
let focused = 0, returned, closeAllowed = true
const opener = { closed: false, location: { href: 'https://app.test/equipment/kit' }, focus() { focused++ } }
const preview = { closed: false, document: { createElement() { return {} } }, close() { this.closed = closeAllowed }, location: { replace(url) { returned = url } } }
const back = printReturnLink(preview, 'Back to equipment', opener)
back.onclick({ preventDefault() {} })
assert.equal(focused, 1)
assert.equal(preview.closed, true)
preview.closed = false;closeAllowed = false
back.onclick({ preventDefault() {} })
assert.equal(returned, opener.location.href, 'A blocked close returns within the preview')
returned = undefined;opener.closed = true
back.onclick({ preventDefault() {} })
assert.equal(returned, back.href, 'Closed original tabs retain a usable return destination')
assert.equal(isIosBrowser({ userAgent: 'iPhone', platform: '', maxTouchPoints: 1 }), true)
assert.equal(isIosBrowser({ userAgent: 'Safari', platform: 'MacIntel', maxTouchPoints: 5 }), true)
assert.equal(isIosBrowser({ userAgent: 'Chrome', platform: 'MacIntel', maxTouchPoints: 0 }), false)
console.log('Shared print return navigation covers normal, blocked-close and closed-source previews; iOS detection is consistent.')
