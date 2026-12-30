const assert = require('node:assert/strict')
const { source } = require('./support/source.cjs')
const { assetLayout, assetLabelsHtml } = source('src/feature/label/model/asset.ts')
const asset = { code: 'LGN157', name: 'Vehicle', serial: 'VIN123', home: 'QLD', rego: 'ABC123', data_uri: 'data:image/png;base64,AA==' }
for (const size of ['38x19', '50x32']) {
  for (const home of ['QLD', 'NSW', 'TOWNSVILLE']) {
    const label = assetLayout({ ...asset, home }, size)
    assert.ok(label.lines.some(line => line.text === 'Legion Drilling ' + (home === 'TOWNSVILLE' ? 'TSV' : home)))
  }
  const result = assetLayout(asset, size)
  assert.match(result.lines.at(-1).text, /VIN123/)
  assert.ok(result.lines.at(-1).y >= result.height - 2.5 && result.lines.at(-1).y <= result.height - 2)
  assert.ok(result.lines[0].size > result.lines[1].size)
  assert.ok(result.lines.every(line => line.y < result.height))
  assert.ok(result.lines.every(line => line.x < result.qrX))
  const html = assetLabelsHtml([asset], size)
  assert.ok(html.includes(`content="${size}"`))
  for (const value of ['LGN157', 'Vehicle', 'VIN123', 'QLD', 'ABC123']) assert.ok(html.includes(value))
  assert.ok(!html.includes('text-overflow:ellipsis'))
}
assert.throws(() => assetLayout({ ...asset, code: 'LONG'.repeat(25), name: 'Long name '.repeat(20) }, '38x19'), /larger/)
assert.ok(!assetLabelsHtml([{ ...asset, rego: undefined }], '50x32').includes('Rego:'))
assert.ok(assetLabelsHtml([{ ...asset, name: '<script> & unsafe' }], '50x32').includes('&lt;script&gt;'))
console.log('Asset labels retain all fields, fit both physical sizes, avoid the QR region and reject content that needs a larger label.')
for (const repeat of [true,false]) {
  const batch = ['A','B','C'].map(code=>({...asset,code}))
  const html = assetLabelsHtml(batch,'38x19',{gapMm:2,repeat})
  assert.match(html,/@page\{size:78mm 19mm/)
  assert.equal(html.match(/<section/g).length,2)
  assert.equal(html.match(/class="asset"/g).length,repeat?4:3)
  assert.equal(html.match(/>C<\/div>/g).length,repeat?2:1)
  assert.equal(batch.length,3)
}

const testRow = assetLabelsHtml(['LEFT','RIGHT'].map(code => ({code, calibration:true})), '38x19',{gapMm:3, repeat:false})
assert.match(testRow,/size:79mm 19mm/)
assert.equal(testRow.match(/inset:2mm/g).length,2)
