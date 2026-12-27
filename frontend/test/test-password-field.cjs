const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const ts=require('typescript')
const React=require('react')
const exported={}
const bank={}
let active='',cursor=0,changed=false
const { density } = require('./support/source.cjs').source('src/design/theme.ts', {
 'react-native':{Platform:{OS:'ios'}},'util/storage':{}
})
const palette={muted:'#666',brandPrimary:'#999'}
const source=fs.readFileSync(path.join(__dirname,'../src/component/ui.tsx'),'utf8')
vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports:exported,require:name=>{
 if(name==='design/motion')return {}
 if(name==='component/reason-suggestion')return {ReasonSuggestion:'ReasonSuggestion'}
 if(name==='component/help-link')return {HelpLink:'HelpLink'}
 if(name==='config/warehouse')return require('./support/source.cjs').source('src/config/warehouse.ts')
 if (name === 'react/jsx-runtime')return require(name)
 if(name==='react')return {...React,default:React,useState:initial=>{
  const slot=cursor++,state=bank[active]||(bank[active]=[])
  if(!(slot in state))state[slot]=typeof initial==='function'?initial():initial
  return[state[slot],value=>{const next=typeof value==='function'?value(state[slot]):value;if(next!==state[slot]){state[slot]=next;changed=true}}]
 }}
 if(name==='react-native')return {View:'View',Text:'Text',TextInput:'TextInput',Pressable:'Pressable'}
 if(name==='@react-native-vector-icons/material-design-icons')return {MaterialDesignIcons:'Icon'}
 if(name==='expo-haptics')return {}
 if(name==='expo-router')return {}
 if(name==='react-native-safe-area-context')return {}
 if(name==='design/theme')return {fonts:{},radius:{},spacing:{sm:8},makeStyles:factory=>()=>factory(palette,density.touch),useTheme:()=>({colors:palette})}
 throw Error(name)
}})
function nodes(tree){if(Array.isArray(tree))return tree.flatMap(nodes);return React.isValidElement(tree)?[tree,...nodes(tree.props.children)]:[]}
function render(id,props){active=id;let tree;for(let n=0;n<6;n++){cursor=0;changed=false;tree=exported.Field(props);if(!changed)return tree}throw Error('Unexpected render loop')}
function input(tree){return nodes(tree).find(n=>n.type==='TextInput').props}
function toggle(tree){return nodes(tree).find(n=>n.type==='Pressable')?.props}
let updates=0,stopped=0
const current={testID:'current-input',label:'Current password',value:'sample-current',secureTextEntry:true,onChangeText:()=>updates++}
const confirm={label:'Confirm new password',value:'sample-confirm',secureTextEntry:true}
let tree=render('current',current)
assert.equal(input(tree).secureTextEntry,true)
assert.equal(toggle(tree).accessibilityLabel,'Show current password')
assert.equal(input(tree).autoCapitalize,'none')
assert.equal(input(tree).autoCorrect,false)
assert.equal(input(tree).spellCheck,false)
toggle(tree).onPress({stopPropagation:()=>stopped++})
tree=render('current',current)
assert.equal(input(tree).secureTextEntry,false)
assert.equal(input(tree).value,current.value)
assert.equal(updates,0,'Visibility must not change the input value or submit anything')
assert.equal(toggle(tree).accessibilityLabel,'Hide current password')
assert.ok(toggle(tree).style.minHeight>=44)
assert.equal(input(render('confirm',confirm)).secureTextEntry,true,'Each password field has independent visibility')
toggle(tree).onPress({stopPropagation(){}})
assert.equal(input(render('current',current)).secureTextEntry,true)
toggle(render('current',current)).onPress({stopPropagation(){}})
assert.equal(input(render('current',current)).secureTextEntry,false)
assert.equal(input(render('current',{...current,value:''})).secureTextEntry,true,'Clearing a field resets visibility')
assert.equal(input(render('current',{...current,value:'another-entry'})).secureTextEntry,true)
assert.equal(toggle(render('disabled',{...current,editable:false})).disabled,true)
assert.equal(toggle(render('normal',{label:'Email',value:'test@example.test'})),undefined)
const login=render('login',{...current,label:'Password',passwordToggleTestID:'login-toggle-password'})
assert.equal(toggle(login).testID,'login-toggle-password')
assert.equal(stopped,1)
console.log('Password fields default masked, toggle independently without changing values, reset on clear, respect disabled state and retain accessible touch targets.')
