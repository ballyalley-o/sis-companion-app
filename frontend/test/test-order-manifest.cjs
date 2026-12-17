const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')
const compile = file => ts.transpileModule(fs.readFileSync(path.join(__dirname, file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText
const types = {}
vm.runInNewContext(compile('../src/lib/type/order.ts'), { exports: types })
const packageModel = {}
vm.runInNewContext(compile("../src/feature/order/model/package-dimension.ts"), {exports:packageModel})
const exportsObject = {}
const presentation = {}
vm.runInNewContext(compile('../src/feature/order/model/manifest.ts'), {exports:presentation,require:name=>{assert.equal(name,'lib/type/order');return types}})
const platform = { OS: 'web' }
let opened = 0
let printed = 0
let output = ''
vm.runInNewContext(compile('../src/lib/tool/order-manifest.ts'), {
  exports: exportsObject,
  require: name => {
    if (name === 'feature/order/model/package-dimension') return packageModel
    if (name === 'feature/order/model/manifest') return presentation
    if (name === 'feature/order/service/print-manifest') return { printManifest: async (_, html) => { output=html;printed++;if(platform.OS==='web')opened++ } }
    if (name === 'lib/type/order') return types
    if (name === 'expo-print') return { printAsync: async ({ html }) => { output = html; printed++ } }
    throw new Error('Unexpected dependency: ' + name)
  },
  window: { open: () => { opened++; return { document: { open() {}, write: html => { output = html }, close() {} }, focus() {}, print: () => printed++ } } },
})
const order = {
  id: 'o', manifest_id: '0014', recipient_type: 'customer', warehouse_id: 'QLD', order_number: '<script>bad()</script>', representative_name: 'Collector', dispatch_type: 'delivery', freight_handler: 'Carrier', rig_number: '', customer_name: 'Customer & Co', delivery_address: '<img src=x onerror=bad()>', status: 'waiting_for_stock', pallet_count: 2, stillage_count: 1, total_item: 10, item_line_count: 1, total_pallet_stillage: 3, notes: 'Handle <carefully>', items: [{ product_id: 'p', sku: 'SKU', name: 'Item', unit: 'ea', qty: 10, available_qty: 6, short_qty: 4, allocated_qty: 0, remaining_qty: 10, needs_po: true }], allocations: [], created_at: '2026-12-03T00:00:00Z', created_by: 'Warehouse', history: [],
}
async function main() {
  order.package_dimensions = [{kind:"pallet", package_number:1, length_mm:1200, width_mm:1000, height_mm:900}]
  order.supplier_items = [{ name: 'SUPPLIER-ONLY-GATICS', supplier: 'PRIVATE-SUPPLIER', qty: null, note: 'SUPPLIER-NOTE-NOT-FOR-MANIFEST' }]
  order.manual_items = [{name:'EXTERNAL-TOOL',sku:'EXT-1',qty:2.5,unit:'m',note:'<Manual note>',include_manifest:true},{name:'ORDER-ONLY-MANUAL',sku:'',qty:1,unit:'ea',note:'',include_manifest:false}]
  const before = JSON.stringify(order)
  const html = exportsObject.manifestHtml(order)
  assert.ok(html.includes('0014'))
  for (const dispatch of ['freight', 'collection', 'delivery']) {
    const printed = exportsObject.manifestHtml({ ...order, dispatch_type: dispatch })
    assert(printed.includes('EXTERNAL-TOOL'))
    assert(printed.includes('EXT-1'))
    assert(printed.includes('2.5 m'))
    assert(printed.includes('&lt;Manual note&gt;'))
    assert(!printed.includes('ORDER-ONLY-MANUAL'))
    for (const hidden of ['SUPPLIER-ONLY-GATICS', 'PRIVATE-SUPPLIER', 'SUPPLIER-NOTE-NOT-FOR-MANIFEST']) assert(!printed.includes(hidden))
  }
  assert.ok(html.includes('Pallet 1: 1200 x 1000 x 900 mm (1.08 m3)'))
  assert.ok(html.includes('NOT READY'))
  assert.ok(html.includes('NEEDS PO: 4'))
  assert.ok(html.includes('&lt;script&gt;'))
  assert.ok(html.includes('&lt;img'))
  assert.ok(!html.includes('<script>'))
  assert.ok(!html.includes('<img src=x'))
  for (const [dispatch_type, title, signature] of [
    ['freight', 'Pickup &amp; delivery manifest', 'carrier / driver'],
    ['collection', 'Customer collection manifest', 'Collected by — customer'],
    ['delivery', 'Customer delivery manifest', 'Received by — customer'],
  ]) {
    const template = exportsObject.manifestHtml({ ...order, dispatch_type, box_count: 3, other_package_count: 1, other_package_description: 'Crate', connote_number: 'CN-42', vehicle_registration: 'ABC-123' })
    assert.ok(template.includes(title), dispatch_type + ' title')
    assert.ok(template.includes(signature), dispatch_type + ' signature')
    assert.ok(template.includes('ABC-123'))
    assert.ok(template.includes('Total packages:</b> 7'))
    if (dispatch_type === 'freight') {
      assert.ok(template.includes('CN-42'))
      const header=template.match(/<thead>([\s\S]*?)<\/thead>/)[1]
      assert.ok(!header.includes('Delivery address'),'Destination is not a repeated goods column')
      assert.ok(template.includes('<b>Delivery address</b>'),'Keep the destination in delivery details')
    }
  }
  const job = exportsObject.printOrderManifest(order)
  assert.equal(opened, 1, 'print window must open immediately from the click')
  await job
  assert.equal(printed, 1)
  assert.equal(JSON.stringify(order), before, 'printing must not mutate or allocate stock')
  platform.OS = 'ios'
  await exportsObject.printOrderManifest(order)
  assert.equal(printed, 2)
  assert.ok(output.includes('0014'))
  assert.ok(exportsObject.manifestHtml({ ...order, status: 'cancelled' }).includes('CANCELLED — NOT FOR DISPATCH'))
  assert.ok(exportsObject.manifestHtml({...order,manifest_id:undefined,status:'ready'}).includes('NOT READY'),'Unnumbered manifests stay draft')
  console.log('Manifest escaping, shortage watermark, totals, web popup timing and native print passed; printing does not change stock.')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
