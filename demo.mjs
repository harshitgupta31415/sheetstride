import {createSheetstride} from './sheetstride.mjs'
const get=id=>document.getElementById(id)
const input=get('input'), preview=get('preview'), status=get('status')
const initial=input.value
let lib
function render(download=false) {
  preview.replaceChildren()
  try {
    const file=lib.write(input.value)
    const lines=input.value.trimEnd().split(/\r?\n/)
    const table=document.createElement('table')
    for(const line of lines.slice(0,8)){
      const row=table.insertRow()
      for(const field of line.split('\t')) row.insertCell().textContent=field.slice(0,100)
    }
    preview.append(table)
    status.textContent='Source preview · '+lines.length+' lines · '+file.length.toLocaleString()+' output bytes'
    if(download){
      const link=document.createElement('a')
      link.href=URL.createObjectURL(new Blob([file],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}))
      link.download='sheetstride.xlsx'
      link.click()
      setTimeout(()=>URL.revokeObjectURL(link.href),30000)
    }
  }catch(error){status.textContent=error.message}
}
get('tab').onclick=()=>{
  input.setRangeText('\t',input.selectionStart,input.selectionEnd,'end')
  input.focus()
  input.dispatchEvent(new Event('input'))
}
try {
  lib=await createSheetstride()
  get('run').disabled=false
  get('run').onclick=()=>render(true)
  get('reset').onclick=()=>{input.value=initial;render()}
  let timer
  input.oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>render(),240)}
  render()
}catch{status.textContent='The module could not load. Serve the web folder over HTTP and reload.'}
