import {createSheetstride} from '../sheetstride.mjs'
import {processData} from './bridge.mjs'
async function load(url){
  const response=await fetch(url)
  if(!response.ok)throw Error('Cannot load the library')
  return response.arrayBuffer()
}

export async function execute(input,read=load){
  const bytes=await read(new URL('../sheetstride.wasm',import.meta.url))
  const api=await createSheetstride(bytes)
  const data=JSON.parse(input.doc)
  const source=Array.isArray(data)?data:data?.groups
  if(!Array.isArray(source)||!source.length||source.length>10000)throw Error('Use 1 to 10,000 records.')
  const cols=input.columns.split(/\r?\n/).filter(Boolean)
  if(!cols.length||cols.length>26||new Set(cols).size!==cols.length)throw Error('Check the column count and duplicate names.')
  if(input.sort&&!cols.includes(input.sort))throw Error('Select the sort field as an export column.')
  const cells=source.map((record,i)=>{
    if(!record||typeof record!=='object'||Array.isArray(record)||cols.some(k=>!Object.hasOwn(record,k)))
      throw Error('Missing fields on row '+(i+1))
    return cols.map(k=>record[k])
  })
  const key=cols.indexOf(input.sort)
  if(key>=0){
    const numeric=cells.every(row=>row[key]===null||typeof row[key]==='number')
    cells.sort((a,b)=>{
      const x=a[key],y=b[key]
      if(x===null||y===null)return Number(x===null)-Number(y===null)
      const cmp=numeric?x-y:String(x).localeCompare(String(y),'en')
      return input.order==='up'?cmp:-cmp
    })
  }
  const rows=cells.map(row=>Object.fromEntries(cols.map((k,i)=>[k,row[i]])))
  if(Object.keys(rows[0]).some((k,i)=>k!==cols[i]))throw Error('Put integer-like field names first in numeric order.')
  const output=processData(api,{groups:rows,title:input.title})
  return {rows,report:rows,stats:{Rows:rows.length,Columns:cols.length,'File size':output.length+' B'},
    file:{ext:'xlsx',bytes:output},message:'Null values become blank cells. Sort order is stable, with nulls last.'}
}
