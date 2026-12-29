export function processData(api,input){
  if(input?.pivot!==undefined){
    if(['sheets','sections','partition','panels','fields','groupBy'].some(key=>Object.hasOwn(input,key)))
      throw TypeError('Supply one pivot or one layout mode')
    input={groups:api.pivot(input.groups,input.pivot),types:{Group:'text'}}
  }
  // Opt-in grouped report. Preserve exact integer totals and group order.
  if(input?.groupBy!==undefined){
    const {groupBy,sum,groups,fields}=input
    if(typeof groupBy!=='string'||!groupBy||typeof sum!=='string'||!sum||sum===groupBy||
       !Array.isArray(groups)||!groups.length||groups.length>10000||
       ['panels','sections','partition','sheets'].some(key=>Object.hasOwn(input,key)))
      throw TypeError('Supply one record array, a groupBy key and a distinct sum key')
    const buckets=new Map()
    for(const [i,row] of groups.entries()){
      if(!row||typeof row!=='object'||Array.isArray(row)||!Object.hasOwn(row,groupBy)||
        !Object.hasOwn(row,sum)||typeof row[groupBy]!=='string'||!row[groupBy].trim()||
        /[\x00-\x1f]/.test(row[groupBy]))throw TypeError('Invalid group at record '+(i+1))
      const label=row[groupBy],value=row[sum]
      if(!buckets.has(label)){
        if(buckets.size>=31)throw RangeError('Too many report groups')
        buckets.set(label,{rows:[],count:0,total:0n})
      }
      const bucket=buckets.get(label)
      bucket.rows.push(row)
      if(value===null)continue
      if(!Number.isSafeInteger(value)&&!(typeof value==='string'&&/^(0|-?[1-9][0-9]{0,29})$/.test(value)))
        throw TypeError('Expected an exact integer or null at record '+(i+1))
      bucket.total+=BigInt(value)
      bucket.count++
    }
    const summary=[],details=[]
    for(const [group,{rows,count,total}] of buckets){
      const part='Group '+(details.length+1)
      summary.push({part,group,rows:rows.length,count,total:count?String(total):null})
      details.push({name:part,groups:rows,fields,types:input.types})
    }
    input={sheets:[{name:'Summary',groups:summary,types:{part:'text',group:'text',total:'text'}},...details]}
  }
  // Select before cell conversion. An omitted field never reaches the writer.
  function selectFields(source){
    if(source?.fields===undefined)return source
    const {fields,groups}=source
    if(!Array.isArray(fields)||!fields.length||fields.length>26||
       !Array.isArray(groups)||groups.length>10000)throw RangeError('Invalid report field list or row count')
    const used=new Set()
    const plan=Array.from(fields,spec=>{
      if(!spec||typeof spec!=='object'||Array.isArray(spec))throw TypeError('Expected field descriptors')
      const {key,label=key,optional=false}=spec
      if(typeof key!=='string'||!key||typeof label!=='string'||!label||label!==label.trim()||
        typeof optional!=='boolean'||used.has(label.toLowerCase())||
        /^(0|[1-9][0-9]*)$/.test(label)&&Number(label)<4294967295)
        throw TypeError('Use distinct nonnumeric output names and explicit source keys')
      used.add(label.toLowerCase())
      return {key,label,optional}
    })
    const output=Array.from(groups,(row,i)=>{
      if(!row||typeof row!=='object'||Array.isArray(row))throw TypeError('Invalid source record '+(i+1))
      return Object.fromEntries(plan.map(({key,label,optional})=>{
        if(Object.hasOwn(row,key))return [label,row[key]]
        if(optional)return [label,null]
        throw Error('Missing '+key+' at record '+(i+1))
      }))
    })
    return {...source,groups:output,columns:plan.map(x=>x.label)}
  }
  function format(original,multi){
    const input=selectFields(original)
    const rows=Array.isArray(input)?input:input?.groups
    const record=r=>r!==null&&typeof r==='object'&&!Array.isArray(r)
    const empty=multi&&Array.isArray(rows)&&!rows.length
    if(!Array.isArray(rows)||(!empty&&!record(rows[0]))||rows.length>10000)
      throw TypeError('Expected 1 to 10000 records or a grouped report')
    const keys=empty?input.columns:Object.keys(rows[0])
    if(!Array.isArray(keys)||!Array.from(keys).every(k=>typeof k==='string'))throw Error('Supply columns for empty sheets')
    if(keys.length<1||keys.length>26)throw RangeError('Expected 1 to 26 columns')
    function cell(x,row){
      if(x===null)return ''
      if(!['string','number','boolean'].includes(typeof x)||!String(x).isWellFormed()||
        (typeof x==='number'&&(!Number.isFinite(x)||(Number.isInteger(x)&&!Number.isSafeInteger(x))))||
        /[\u0000-\u001f]/.test(String(x)))throw TypeError('Invalid cell in row '+row)
      return String(x)
    }
    if(keys.some(k=>!k.trim()||k!==k.trimEnd()||k!==k.trimStart()))throw Error('Use nonempty trimmed column names')
    const header=keys.map(k=>cell(k,0))
    const types=Array.isArray(input)||input.types===undefined?{}:input.types
    if(!record(types)||Object.keys(types).some(k=>!keys.includes(k)))throw TypeError('Unknown column in types')
    const modes=Uint8Array.from(keys,k=>{
      const mode=Object.hasOwn(types,k)?['auto','text','integer','decimal','date','boolean'].indexOf(types[k]):0
      if(mode<0)throw TypeError('Unknown type for '+k)
      return mode
    })
    const data=rows.map((row,i)=>{
      if(!record(row)||Object.keys(row).length!==keys.length||!keys.every(k=>Object.hasOwn(row,k)))
        throw Error('Columns differ in row '+(i+1))
      return keys.map((k,j)=>{
        let text
        try{text=cell(row[k],i+1)}catch{throw TypeError('Invalid value in row '+(i+1)+', column '+k)}
        if(modes[j]>=4){
          if(row[k]===null)return ''
          if(modes[j]===5&&typeof row[k]==='boolean')return row[k]?'1':'0'
          if(modes[j]===4&&/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(text)&&text>='1900-01-01'){
            const epoch=Date.parse(text+'T00:00:00Z')
            if(Number.isFinite(epoch)&&new Date(epoch).toISOString().slice(0,10)===text)return text
          }
          throw TypeError('Invalid '+types[k]+' in row '+(i+1)+', column '+k)
        }
        if(modes[j]>=2&&row[k]!==null&&
           (text.length>15||!/^-?(0|[1-9]\d*)(\.\d+)?$/.test(text)||(modes[j]===2&&text.includes('.'))))
          throw TypeError('Invalid '+types[k]+' in row '+(i+1)+', column '+k)
        return text
      })
    })
    return {name:input.name,text:[header,...data].map(row=>row.join('\t')).join('\n'),types:modes}
  }

  // Generated sheet names are independent of untrusted values in the grouping column.
  if(input?.sheets!==undefined&&input.fields!==undefined)throw Error('Supply fields on each sheet')
  if(input?.partition!==undefined){
    input=selectFields(input)
    const {groups,partition,types}=input
    if(!Array.isArray(groups)||!groups.length||groups.length>100000||input.sheets!==undefined||
       !partition||typeof partition.by!=='string'||!partition.by)
      throw TypeError('Expected records and a partition field')
    const {by,rowsPerSheet=10000}=partition
    if(!Number.isInteger(rowsPerSheet)||rowsPerSheet<1||rowsPerSheet>10000)
      throw RangeError('Invalid worksheet row limit')
    const keys=Object.keys(groups[0]??{})
    const buckets=new Map()
    let required=0
    for(const [i,row] of groups.entries()){
      if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).length!==keys.length||
         !keys.every(k=>Object.hasOwn(row,k))||!Object.hasOwn(row,by)||typeof row[by]!=='string'||!row[by])
        throw TypeError('Check partition and schema at row '+(i+1))
      const key=row[by]
      if(!buckets.has(key))buckets.set(key,[])
      const batch=buckets.get(key)
      if(batch.length%rowsPerSheet===0&&++required>31)throw RangeError('Partition exceeds 31 data sheets')
      batch.push(row)
    }
    const summary=[],sheets=[]
    for(const [value,items] of buckets){
      for(let start=0;start<items.length;start+=rowsPerSheet){
        const name='Part '+(sheets.length+1),rows=items.slice(start,start+rowsPerSheet)
        summary.push({value,sheet:name,rows:rows.length})
        const ordered=rows.map(row=>Object.fromEntries(keys.map(k=>[k,row[k]])))
        sheets.push({name,groups:ordered,types})
      }
    }
    input={sheets:[{name:'Index',groups:summary,types:{value:'text',rows:'integer'}},...sheets]}
  }
  if(input?.sheets!==undefined){
    if(!Array.isArray(input.sheets)||input.sheets.length>32)throw RangeError('Expected up to 32 sheets')
    let size=0
    return api.workbook(input.sheets.map(sheet=>{
      const result=format(sheet,true)
      size+=result.text.length
      if(size>1048576)throw RangeError('Workbook input exceeds 1 MiB')
      return result
    }))
  }
  const {text,types}=format(input,false)
  return api.write(text,types)
}
