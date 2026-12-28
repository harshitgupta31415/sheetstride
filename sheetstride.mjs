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
  return {write,workbook}
}
