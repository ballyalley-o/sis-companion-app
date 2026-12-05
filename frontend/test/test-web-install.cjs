// Exercise Expo's actual single-page template loader: +html alone is ignored here.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const project = path.resolve(__dirname, '..')
const expo = path.dirname(require.resolve('expo/package.json'))
const {createTemplateHtmlFromExpoConfigAsync} = require(path.join(expo,'node_modules/@expo/cli/build/src/start/server/webTemplate.js'))
async function main() {
  const html = await createTemplateHtmlFromExpoConfigAsync(project,{scripts:[],cssLinks:[],exp:{name:'SIS Companion',web:{lang:'en-AU',themeColor:'#1C2228'}}})
  const viewport = html.match(/<meta[^>]*name="viewport"[^>]*>/g) || []
  assert.equal(viewport.length,1)
  assert.match(viewport[0],/viewport-fit=cover/)
  assert.match(html,/<meta name="apple-mobile-web-app-capable" content="yes"/)
  assert.match(html,/<link rel="manifest" href="\/manifest.json" crossorigin="use-credentials"/)
  assert.match(html,/display-mode: standalone/)
  assert.match(html,/height: 100dvh/)
  assert.match(html,/<div id="root"><\/div>/)
  const manifest=JSON.parse(fs.readFileSync(path.join(project,'public/manifest.json'),'utf8'))
  assert.equal(manifest.display,'standalone')
  assert.equal(manifest.scope,'/')
  for(const icon of manifest.icons) assert.ok(fs.existsSync(path.join(project,'public',icon.src)))
  console.log('Expo single-page template uses install metadata, credentialed manifest, adaptive full-height document and valid icon files.')
}
main().catch(e=>{console.error(e);process.exitCode=1})
