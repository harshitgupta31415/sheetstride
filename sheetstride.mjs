// Typed-array adapter for the same Blood exports used by native callers.
export async function createSheetstride(source = new URL('./sheetstride.wasm', import.meta.url)) {
  if (source instanceof URL || typeof source === 'string') {
    const response = await fetch(source)
    if (!response.ok) throw Error('Failed to load Sheetstride: ' + response.status)
    source = await response.arrayBuffer()
  }
  const wasm = await WebAssembly.instantiate(source)
  const e = (wasm.instance ?? wasm).exports
  e.__wasm_call_ctors?.()

  // Keep field selection and presentation here. Blood computes both margins.
  function pivot(records,{row,column,value,mode='sum'}={}){
    const keys=[row,column,value]
    if(!Array.isArray(records)||!records.length||records.length>100000||
       !keys.every(k=>typeof k==='string'&&k.trim())||new Set(keys).size!==3||
       !['sum','count'].includes(mode))throw TypeError('Invalid pivot options')
    const n=records.length, rows=new Map(), cols=new Map()
    const codes=new Uint32Array(2*n),values=new Int32Array(n),valid=new Uint8Array(n)
    function code(map,label,limit){
      if(typeof label!=='string'||!label||label.length>128||label.trim()!==label||
         !label.isWellFormed()||/[\x00-\x1f]/.test(label)||label.toLowerCase()==='total')
        throw TypeError('Invalid or reserved pivot label')
      if(!map.has(label)){
        if(map.size===limit)throw RangeError('Too many distinct pivot labels')
        map.set(label,map.size)
      }
      return map.get(label)
    }
    for(const [i,item] of records.entries()){
      if(!item||!keys.every(k=>Object.hasOwn(item,k)))throw TypeError('Missing pivot field at row '+(i+1))
      codes[2*i]=code(rows,item[row],500)
      codes[2*i+1]=code(cols,item[column],14)
      const amount=item[value]
      if(amount===null)continue
      if(!Number.isInteger(amount)||amount< -2147483648||amount>2147483647)
        throw RangeError('Expected a signed int32 or null at row '+(i+1))
      values[i]=amount
      valid[i]=1
    }
    const header=['Group',...cols.keys(),'Total']
    if(new Set(header.map(k=>k.toLowerCase())).size!==header.length||
       header.some(k=>/^(0|[1-9]\d*)$/.test(k)))throw RangeError('Use distinct nonnumeric column labels')
    const cells=2*(rows.size+1)*(cols.size+1)
    const offset=Math.ceil(13*n/8)*8,size=offset+8*cells
    const p=e.blood_alloc(size,16)
    if(!p)throw RangeError('Cannot allocate pivot')
    try{
      new Uint32Array(e.memory.buffer,p,2*n).set(codes)
      new Int32Array(e.memory.buffer,p+8*n,n).set(values)
      new Uint8Array(e.memory.buffer,p+12*n,n).set(valid)
      if(e.ss_pivot(p,2*n,p+8*n,n,p+12*n,n,rows.size,cols.size,p+offset,cells)!==1)
        throw Error('Pivot failed')
      const result=new BigInt64Array(e.memory.buffer,p+offset,cells)
      return [...rows.keys(),'Total'].map((label,y)=>Object.fromEntries(header.map((key,x)=>{
        if(x===0)return [key,label]
        const i=2*(y*(cols.size+1)+x-1)
        const count=Number(result[i+1])
        return [key,mode==='count'?count:count?Number(result[i]):null]
      })))
    }finally{e.blood_free(p,size)}
  }

  function write(text,types=new Uint8Array()) {
    if(!(types instanceof Uint8Array)||types.length>26)throw TypeError('Expected up to 26 type codes')
    if (typeof text !== 'string') throw TypeError('Expected a string')
    if (text.length === 0 || text.length > 1048576 || !text.isWellFormed()) throw RangeError('Expected 1–1,048,576 valid UTF-8 bytes')
    const bytes = new TextEncoder().encode(text)
    if (bytes.length > 1048576) throw RangeError('Input exceeds 1 MiB')
    const size = bytes.length+types.length
    const ptr = e.blood_alloc(size,16)
    if (!ptr) throw RangeError('Insufficient memory')
    try {
      new Uint8Array(e.memory.buffer,ptr,bytes.length).set(bytes)
      const modes=ptr+bytes.length
      new Uint8Array(e.memory.buffer,modes,types.length).set(types)
      const encode=(p,n)=>e.ss_typed(ptr,bytes.length,modes,types.length,p,n)
      const length = encode(ptr,0)
      if (length <= 0) throw RangeError('Use 1–26 distinct headers and at least one data row with the same number of tab-separated cells.')
      const output = e.blood_alloc(length,16)
      if (!output) throw RangeError('Insufficient output memory')
      try {
        if (encode(output,length) !== length) throw Error('Could not encode file')
        return new Uint8Array(e.memory.buffer,output,length).slice()
      } finally { e.blood_free(output,length) }
    } finally { e.blood_free(ptr,size) }
  }

  function workbook(sheets){
    if(!Array.isArray(sheets)||!sheets.length||sheets.length>32)throw RangeError('Expected 1 to 32 worksheets')
    const bytes=new Uint8Array(1048576),encoder=new TextEncoder()
    let size=0
    function put(block){
      if(size+block.length>bytes.length)throw RangeError('Workbook input exceeds 1 MiB')
      bytes.set(block,size)
      size+=block.length
    }
    for(const {name,text,types=new Uint8Array()} of sheets){
      if(typeof name!=='string'||!name.length||name.length>31||!/^[ -~]+$/.test(name)||
         typeof text!=='string'||text.length>1048576||!text.isWellFormed()||text.includes('\0')||
         !(types instanceof Uint8Array)||types.length>26)throw TypeError('Invalid worksheet')
      put([name.length]);put(encoder.encode(name));put([types.length]);put(types)
      put(encoder.encode(text));put([0])
    }
    const p=e.blood_alloc(size,16)
    if(!p)throw RangeError('Insufficient memory')
    try{
      new Uint8Array(e.memory.buffer,p,size).set(bytes.subarray(0,size))
      const length=e.ss_book(p,size,p,0)
      if(length<=0)throw RangeError('Check sheet names, column types and table dimensions')
      const out=e.blood_alloc(length,16)
      if(!out)throw RangeError('Insufficient memory')
      try{
        if(e.ss_book(p,size,out,length)!==length)throw Error('Workbook encoding failed')
        return new Uint8Array(e.memory.buffer,out,length).slice()
      }finally{e.blood_free(out,length)}
    }finally{e.blood_free(p,size)}
  }
  return {pivot,write,workbook}
}
