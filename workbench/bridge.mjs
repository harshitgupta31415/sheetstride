export function processData(api,input){
  function format(input,multi){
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
      const mode=Object.hasOwn(types,k)?['auto','text','integer','decimal'].indexOf(types[k]):0
      if(mode<0)throw TypeError('Unknown type for '+k)
      return mode
    })
    const data=rows.map((row,i)=>{
      if(!record(row)||Object.keys(row).length!==keys.length||!keys.every(k=>Object.hasOwn(row,k)))
        throw Error('Columns differ in row '+(i+1))
      return keys.map((k,j)=>{
        let text
        try{text=cell(row[k],i+1)}catch{throw TypeError('Invalid value in row '+(i+1)+', column '+k)}
        if(modes[j]>=2&&row[k]!==null&&
           (text.length>15||!/^-?(0|[1-9]\d*)(\.\d+)?$/.test(text)||(modes[j]===2&&text.includes('.'))))
          throw TypeError('Invalid '+types[k]+' in row '+(i+1)+', column '+k)
        return text
      })
    })
    return {name:input.name,text:[header,...data].map(row=>row.join('\t')).join('\n'),types:modes}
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
