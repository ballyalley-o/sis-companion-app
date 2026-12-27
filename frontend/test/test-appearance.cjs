const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')
const source = fs.readFileSync(path.join(__dirname,'../src/design/theme.ts'),'utf8')
const compiled = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText
function load({saved='dark',getItem,os='web',media={matches:false}}={}) {
  let system='dark'
  const writes=[],native=[]
  const theme={}
  vm.runInNewContext(compiled,{exports:theme,window:{matchMedia:()=>media},require:name=> {
    if(name==='react') return {useMemo:fn=>fn(),useSyncExternalStore:(_,get)=>get()}
    if(name==='react-native') return {Platform:{OS:os},Appearance:{setColorScheme:value=>native.push(value)},StyleSheet:{create:value=>value},useColorScheme:()=>system}
    if(name==='util/storage') return {storage:{getItem:getItem||(async()=>saved),setItem:async(key,value)=>{writes.push({key,value});return true}}}
    throw Error(name)
  }})
  return {theme,writes,native,system:value=>system=value}
}
const settle=()=>new Promise(resolve=>setTimeout(resolve,0))
function luminance(hex) {
  const rgb=hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4)
  return rgb[0]*0.2126+rgb[1]*0.7152+rgb[2]*0.0722
}
function contrast(a,b) {const l=[luminance(a),luminance(b)].sort((a,b)=>b-a);return(l[0]+0.05)/(l[1]+0.05)}
async function main() {
  const media = {matches:true}
  const {theme} = load({media})
  const useStyle = theme.makeStyles((colors,scale)=>({field:{height:scale.field,fontSize:scale.input,color:colors.onSurface}}))
  const desktop = useStyle()
  assert.equal(desktop.field.height,34)
  assert.equal(useStyle(),desktop)
  media.matches=false
  assert.ok(useStyle().field.height>=44 && useStyle().field.fontSize>=16)
  media.matches=true
  assert.equal(useStyle(),desktop)
  assert.equal(load({os:'ios',media}).theme.useDensity().action,44)
  theme.setColorScheme('light')
  assert.notEqual(useStyle().field.color,desktop.field.color)
  const h=load({saved:'light'})
  await h.theme.loadColorScheme()
  assert.equal(h.theme.useTheme().scheme,'light')
  assert.notEqual(h.theme.themes.light.surface,h.theme.themes.dark.surface)
  h.theme.setColorScheme('dark')
  h.theme.setColorScheme('light')
  h.theme.setColorScheme('system')
  await settle()
  assert.deepEqual(h.writes.map(r=>r.value),['dark','light','system'])
  h.system('light');assert.equal(h.theme.useTheme().scheme,'light')
  h.system('dark');assert.equal(h.theme.useTheme().scheme,'dark')
  const fresh=load({saved:h.writes.at(-1).value})
  fresh.system('light');await fresh.theme.loadColorScheme()
  assert.equal(fresh.theme.useTheme().preference,'system')
  assert.equal(fresh.theme.useTheme().scheme,'light')
  let resolve
  const race=load({getItem:()=>new Promise(r=>resolve=r)})
  const loading=race.theme.loadColorScheme()
  race.theme.setColorScheme('light')
  resolve('dark');await loading
  assert.equal(race.theme.useTheme().scheme,'light','Late hydration cannot override a user choice')
  const native=load({saved:'light',os:'ios'})
  await native.theme.loadColorScheme()
  native.theme.setColorScheme('system')
  assert.deepEqual(native.native,['light','unspecified'])
  for(const [name,c] of Object.entries(h.theme.themes)) {
    for(const [fg,bg] of [['onSurface','surface'],['onSurfaceSecondary','surfaceSecondary'],['muted','surfaceSecondary'],['muted','surfaceTertiary'],['onAction','action'],['onSelection','selection'],['brandPrimary','surfaceSecondary']]) {
      assert.ok(contrast(c[fg],c[bg])>=4.5,`${name} ${fg}/${bg} must meet AA text contrast`)
    }
    assert.notEqual(c.action,c.brand,'Primary buttons should not use full brand-yellow fills')
  }
  const appearance = {}
  const appearanceSource = fs.readFileSync(path.join(__dirname,'../src/component/appearance-setting.tsx'),'utf8')
  vm.runInNewContext(ts.transpileModule(appearanceSource,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports:appearance,require:name=>{
    if(name==='config/warehouse')return require('./support/source.cjs').source('src/config/warehouse.ts')
    if (name === 'react/jsx-runtime')return require(name)
    if(name==='react-native')return {View:'View'}
    if(name==='component/ui')return new Proxy({}, {get:(_,key)=>key})
    if(name==='design/theme')return h.theme
    throw Error(name)
  }})
  const findPicker = node => Array.isArray(node) ? node.map(findPicker).find(Boolean) : node?.type === 'ChipRow' ? node.props : findPicker(node?.props?.children || [])
  h.theme.setColorScheme('dark')
  let picker = findPicker(appearance.AppearanceSetting())
  assert.equal(picker.value,'dark')
  picker.onChange('light')
  assert.equal(h.theme.useTheme().scheme,'light')
  picker = findPicker(appearance.AppearanceSetting())
  picker.onChange('system')
  assert.equal(h.theme.useTheme().preference,'system')
  console.log('Saved theme preferences, Settings appearance controls, hydration race, native appearance and AA text contrast passed.')
}
main().catch(e=>{console.error(e);process.exitCode=1})
