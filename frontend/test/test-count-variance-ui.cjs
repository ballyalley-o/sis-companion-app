const assert=require('node:assert/strict')
const React=require('react')
const {source}=require('./support/source.cjs')
let state=[],cursor=0,csvCalls=[],pdfCalls=[],requests=[]
const count={id:'count',number:'CC-1',name:'Count',warehouse_id:'QLD',type:'stocktake',status:'completed',created_by:'Counter',created_at:'now',lines:[{id:'one',sku:'ONE',name:'One',bin_code:'BIN-1',expected:5,counted:3,note:'Recount'},{id:'two',sku:'TWO',name:'Two',bin_code:'BIN-2',expected:1,counted:1,note:''},{id:'three',sku:'THREE',name:'Three',bin_code:'BIN-3',expected:9,counted:null,note:''}]}
const loaded=source('src/feature/count/component/variance-summary.tsx',{
 react:{useState(initial){const i=cursor++;if(!(i in state))state[i]=initial;return[state[i],next=>{state[i]=next}]}},
 'react-native':{View:'View',useWindowDimensions:()=>({width:1200,height:900})},
 'component/ui':new Proxy({useToast:()=>()=>{}},{get:(target,name)=>target[name]||name}),
 'feature/equipment/component/record-table':{RecordTable:'RecordTable'},
 'feature/count/service/export-variance':{exportVariance:async(...args)=>{csvCalls.push(args)}},
 'feature/count/service/print-variance':{printVariance:async(...args)=>{pdfCalls.push(args)}},
 'lib/hook':{fmtDate:value=>value||'',useApi:path=>{requests.push(path);return{data:count,isFetching:false,isError:false}}},
})
function nodes(tree){if(Array.isArray(tree))return tree.flatMap(nodes);if(!React.isValidElement(tree))return[];if(typeof tree.type==='function')return nodes(tree.type(tree.props));return[tree,...nodes(tree.props.children)]}
function render(disabled=false){cursor=0;return nodes(loaded.VarianceSummary({countId:count.id,count,disabled,onClose(){}}))}
function find(key,value,disabled=false){return render(disabled).find(node=>node.props[key]===value).props}
;(async()=>{
 assert.equal(find('label','Stocktake variance summary').rows.length,3)
 find('testIDPrefix','variance-scope').onChange('variance')
 assert.equal(find('label','Stocktake variance summary').rows.length,1)
 await find('testID','variance-download-csv').onPress()
 await new Promise(resolve=>setImmediate(resolve))
 assert.equal(csvCalls.length,1);assert.equal(csvCalls[0][1][0].id,'one')
 find('testID','variance-search').onChangeText('missing')
 assert.equal(find('label','Stocktake variance summary').rows.length,0)
 find('testID','variance-search').onChangeText('')
 await find('testID','variance-print-pdf').onPress()
 await new Promise(resolve=>setImmediate(resolve))
 assert.equal(pdfCalls.length,1)
 assert.equal(find('testID','variance-download-csv',true).disabled,true)
 await find('testID','variance-download-csv',true).onPress()
 assert.equal(csvCalls.length,1,'Unsaved count edits must block downloads')
 assert.ok(requests.every(value=>value===null),'Supplied saved count should not trigger another API read')
 console.log('Variance summary table, matching filtered downloads and unsaved-edit guards passed.')
})().catch(error=>{console.error(error);process.exitCode=1})
