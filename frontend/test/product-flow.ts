// Executed by test-product-flow.cjs against the real hook and service with isolated React state.
type Existing = {
  id: string
  sku: string
  name: string
  unit: string
  reorder_level: number
  locations: unknown[]
  variant_group_id?: string
  variant_group_name?: string
  variant_option?: string
  variant_value?: string
}
declare const assert: {
  equal(actual: unknown, expected: unknown, message?: string): void
  deepEqual(actual: unknown, expected: unknown, message?: string): void
}
declare function render(): any
declare function reset(product?: Existing, addVariant?: boolean): void
declare function getCalls(): { url: string; body: any }[]
declare function setReview(value: unknown): void
declare function setRace(): void
declare function setFail(value: boolean): void

const parent: Existing = {
  id: "parent",
  sku: "ORIGINAL",
  name: "Pipe",
  unit: "ea",
  reorder_level: 0,
  locations: [],
}
const conflict = { id: "old", sku: "USED", name: "Old pipe", unit: "ea" }
async function run() {
  reset(parent)
  render().change("sku", "renamed")
  await render().saveProduct()
  assert.equal(render().skuConfirm, true)
  assert.equal(getCalls().length, 0)
  render().setSkuConfirm(false)
  await render().saveProduct(true)
  assert.deepEqual(JSON.parse(JSON.stringify(getCalls()[0].body)), {
    name: "Pipe",
    description: "",
    terms: [],
    unit: "ea",
    reorder_level: 0,
    sku: "RENAMED",
    expected_sku: "ORIGINAL",
    confirm_sku_change: true,
  })

  reset(parent)
  render().setWithVariant(true)
  render().setVariants([
    { key: "new", value: "3m", sku: "PIPE3", quantity: "4", bin_id: "row-bin" },
  ])
  await render().saveProduct()
  assert.equal(getCalls().length, 0, "Converting a single product requires its own option value")
  render().setBaseValue("1m")
  await render().saveProduct()
  assert.equal(getCalls()[0].url, "/product-variant")
  assert.equal(getCalls()[0].body.parent_product_id, "parent")
  assert.equal(getCalls()[0].body.base_value, "1m")
  assert.deepEqual(JSON.parse(JSON.stringify(getCalls()[0].body.variants)), [
    { value: "3m", sku: "PIPE3", quantity: 4, bin_id: "row-bin" },
  ])
  assert.equal(getCalls().length, 1, "No parent stock correction or SKU rename")

  const firstBatchReference = getCalls()[0].body.client_ref
  render().setWithVariant(true)
  render().setBaseValue("1m")
  render().setVariants([{ key: "next", value: "6m", sku: "PIPE6", quantity: "0" }])
  await render().saveProduct()
  assert.equal(getCalls()[1].url, "/product-variant")
  assert.equal(
    getCalls()[1].body.client_ref === firstBatchReference,
    false,
    "A successful batch starts a fresh retry identity for the next batch",
  )

  reset({
    ...parent,
    name: "Pipes — 1m",
    variant_group_id: "group",
    variant_group_name: "Pipes",
    variant_option: "Size",
    variant_value: "1m",
  }, true)
  render().setWithVariant(true)
  render().setBaseValue("stale value")
  render().setVariants([{ key: "grouped", value: "9m", sku: "PIPE9", quantity: "0" }])
  await render().saveProduct()
  assert.equal(render().option, "Size", "Direct family entry uses the existing Size option rather than the default Length")
  assert.equal(getCalls()[0].body.name, "Pipes")
  assert.equal(
    getCalls()[0].body.base_value,
    "1m",
    "Existing group uses current product metadata instead of a stale draft",
  )

  reset(parent)
  render().setWithVariant(true)
  render().setBaseValue("1m")
  render().setVariants([{ key: "retry", value: "12m", sku: "PIPE12", quantity: "0" }])
  setFail(true)
  await render().saveProduct()
  setFail(false)
  await render().saveProduct()
  assert.equal(
    getCalls()[0].body.client_ref,
    getCalls()[1].body.client_ref,
    "Failed batches retain their reference",
  )

  for (const editing of [false, true]) {
    reset(editing ? parent : undefined)
    render().change("sku", "USED")
    render().setOption("Diameter")
    if (!editing) render().change("name", "Draft")
    setReview({ conflict: { ...conflict, variant_option: "Length", variant_group_name: "Pipes", variant_group_id: "existing-group", variant_value: "1m" }, can_archive: false, archive_blocker: "Stock remains" })
    await render().saveProduct(true)
    render().setCollision(null)
    assert.equal(getCalls().length, 0, "Cancelling either collision makes no mutation")
    assert.equal(
      render().option,
      "Diameter",
      "Collision review does not change the product option draft",
    )
    await render().saveProduct(true)
    render().setArchiveReason("Replacement")
    await render().resolveCollision("archive")
    assert.equal(getCalls().length, 0, "Ineligible archive is blocked")
    setReview({ conflict, can_archive: true, archive_blocker: null })
    render().setCollision(null)
    await render().saveProduct(true)
    render().setArchiveReason("")
    await render().resolveCollision("archive")
    assert.equal(getCalls().length, 0, "Archive requires an explicit reason")
  }

  reset()
  render().change("sku", "USED")
  render().change("name", "Replacement")
  render().setStarting("2")
  render().chooseLocation({ id: "opening-bin", code: "OPENING" })
  setReview({ conflict, can_archive: true, archive_blocker: null })
  await render().saveProduct()
  render().setArchiveReason("Replace obsolete identity")
  setReview({ conflict: null, can_archive: false, archive_blocker: null })
  await render().resolveCollision("archive")
  assert.equal(getCalls()[0].url, "/products/old/archive-for-replacement")
  assert.equal(getCalls()[1].url, "/products")
  assert.equal(getCalls()[1].body.opening_stock.quantity, 2)
  assert.equal(getCalls()[1].body.opening_stock.bin_id, "opening-bin")

  reset(parent)
  render().change("sku", "USED")
  setReview({ conflict, can_archive: true, archive_blocker: null })
  await render().saveProduct(true)
  assert.equal(render().collision.conflict.id, "old")
  assert.equal(getCalls().length, 0)
  render().setArchiveReason("Duplicate catalogue identity")
  setReview({ conflict: null, can_archive: false, archive_blocker: null })
  await render().resolveCollision("archive")
  await new Promise((done) => setTimeout(done, 0))
  assert.equal(getCalls()[0].url, "/products/old/archive-for-replacement")
  assert.equal(getCalls()[0].body.confirm, true)
  assert.equal(getCalls()[0].body.expected_sku, "USED")
  assert.equal(getCalls()[1].url, "/products/parent")

  reset(parent)
  render().change("sku", "USED")
  setReview({ conflict, can_archive: false, archive_blocker: "Stock remains" })
  await render().saveProduct(true)
  render().setGroupName("Pipes")
  render().setNewValue("3m")
  render().setOtherValue("1m")
  await render().resolveCollision("link")
  assert.equal(getCalls()[0].url, "/products/parent/variant-link")
  assert.equal(getCalls()[0].body.other_product_id, "old")
  assert.equal(getCalls().length, 1, "Linking does not apply the conflicting rename")
  assert.equal(render().field.sku, "ORIGINAL")

  reset()
  render().change("sku", "USED")
  render().change("name", "New pipe")
  render().setStarting("5")
  render().chooseLocation({ id: "new-bin", code: "NEW-BIN" })
  setRace()
  await render().saveProduct()
  assert.equal(render().collision.conflict.id, "old", "Save-time conflicts open the same sheet")
  render().setGroupName("Pipes")
  render().setOtherValue("1m")
  render().setNewValue("3m")
  await render().resolveCollision("link")
  assert.equal(getCalls().length, 1, "New variant requires a new SKU")
  render().setNewSku("USED")
  setReview({ conflict, can_archive: false, archive_blocker: null })
  await render().resolveCollision("link")
  assert.equal(getCalls().length, 1, "New SKU must be unique")
  setReview({ conflict: null, can_archive: false, archive_blocker: null })
  render().setNewSku("PIPE3")
  await render().resolveCollision("link")
  assert.equal(getCalls()[1].url, "/product-variant")
  assert.equal(getCalls()[1].body.parent_product_id, "old")
  assert.equal(getCalls()[1].body.variants[0].sku, "PIPE3")
  assert.equal(getCalls()[1].body.variants[0].quantity, 5)
  assert.equal(getCalls()[1].body.variants[0].bin_id, "new-bin")
  assert.equal(
    getCalls()[1].body.client_ref,
    getCalls()[0].body.client_ref,
    "Stable reference survives collision resolution",
  )
  console.log(
    "Product flow: confirmed rename, parent variants, archive retry, keep both and race handling passed.",
  )
}
run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
