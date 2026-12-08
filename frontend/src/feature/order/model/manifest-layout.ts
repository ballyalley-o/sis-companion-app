/** A4 landscape: 8 mm margins, with a 1 mm allowance for printer rounding. */
export const MANIFEST_LAYOUT = { width: 281, height: 193, margin: 8 }

export function fitManifest(document: Document) {
  const page = document.querySelector<HTMLElement>(".manifest-page")
  if (!page) return 1
  page.style.setProperty("zoom", "1")
  const ruler = document.createElement("div")
  ruler.style.cssText = "position:absolute;visibility:hidden;height:193mm;width:1mm"
  document.body.appendChild(ruler)
  const scale = Math.min(
    1,
    ruler.getBoundingClientRect().height / Math.max(1, page.getBoundingClientRect().height),
  )
  let fitted = scale
  page.style.setProperty("zoom", String(fitted))
  // Fractional table borders can round up after zoom. Measure the result again.
  for (let pass = 0; pass < 8; pass++) {
    const height = page.getBoundingClientRect().height
    const budget = ruler.getBoundingClientRect().height - 2
    if (height <= budget) break
    fitted *= budget / height
    page.style.setProperty("zoom", String(fitted))
  }
  ruler.remove()
  return fitted
}

// Native print HTML runs in its own WebView, outside the app's JavaScript realm.
export const manifestFitScript = `<script>(function(){function fit(){var p=document.querySelector('.manifest-page');if(!p)return;p.style.zoom=1;var r=document.createElement('div');r.style.cssText='position:absolute;visibility:hidden;height:193mm;width:1mm';document.body.appendChild(r);var b=r.getBoundingClientRect().height-2,s=Math.min(1,b/Math.max(1,p.getBoundingClientRect().height));p.style.zoom=s;for(var i=0;i<8;i++){var h=p.getBoundingClientRect().height;if(h<=b)break;s*=b/h;p.style.zoom=s}r.remove()}fit();window.addEventListener('load',fit);window.addEventListener('beforeprint',fit)})();</script>`
