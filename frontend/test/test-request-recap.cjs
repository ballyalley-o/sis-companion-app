const assert = require('node:assert/strict')
const React = require('react')
const { source } = require('./support/source.cjs')
const { requestTotal } = source('src/feature/request/model/total.ts')
assert.equal(requestTotal([{qty:2,unit:'ea'},{qty:3,unit:'m'},{qty:4,unit:'ea'}]),'6 ea · 3 m')
let states=[],cursor=0,selected=''
const { RigPicker }=source('src/feature/request/component/rig-picker.tsx',{
  react:{useState(initial){const i=cursor++;if(!(i in states))states[i]=initial;return [states[i],value=>states[i]=value]}},
  'react-native':{View:'View',Pressable:'Pressable',ScrollView:'ScrollView'},
  'component/ui':{Body:'Body',Button:'Button',Field:'Field',Icon:'Icon'},
  'design/theme':{spacing:{},useTheme:()=>({colors:{}})},
})
const rigs=[{id:'r1',number:'LGN021',nicknames:['Blue rig']},{id:'r2',number:'LGN022'}]
function nodes(node){return Array.isArray(node)?node.flatMap(nodes):React.isValidElement(node)?[node,...nodes(node.props.children)]:[]}
function render(){cursor=0;return nodes(RigPicker({rigs,value:selected,onChange:value=>selected=value}))}
let tree=render()
tree.find(n=>n.props.testID==='request-rig-search').props.onChangeText('blue')
tree=render()
assert(tree.some(n=>n.props.testID==='request-rig-r1'))
assert(!tree.some(n=>n.props.testID==='request-rig-r2'))
tree.find(n=>n.props.testID==='request-rig-r1').props.onPress()
tree=render()
assert(tree.some(n=>n.props.children==='Rig no.: 21'),'The selected rig must show its readable number')
assert(!tree.some(n=>n.props.testID==='request-rig-search'),'Selecting a rig collapses the options')
tree.find(n=>n.props.title==='Change rig').props.onPress()
assert(render().some(n=>n.props.testID==='request-rig-r2'),'The selection can be changed again')
console.log('Request totals preserve separate units; rig nickname search, collapse and change-selection behaviour passed.')
