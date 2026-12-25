// The page on the laptop once more, as plain controls nobody sees: for the Tab
// key, for screen readers and for tests. It never decides anything. It passes
// what happens to it on and copies what the laptop shows.
const make=(tag,props={})=>Object.assign(document.createElement(tag),props)

export function createMirror(os){
  const root=make('div',{className:'laptop-mirror'}),words=make('p'),live=make('p'),list=make('div')
  root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');live.setAttribute('role','status')
  // Out of sight, but still there for focus. Nothing in it can be hit by the mouse.
  Object.assign(root.style,{position:'fixed',left:0,top:0,width:'1px',height:'1px',overflow:'hidden',clipPath:'inset(50%)',pointerEvents:'none',whiteSpace:'nowrap'})
  root.append(words,live,list)
  const parts=new Map()
  let version=-1,spaced=-9999,shape=''
  function build(w){
    const {id,kind}=w
    let el
    if(kind==='slide')el=make('input',{type:'range',min:w.spec.min,max:w.spec.max,step:w.spec.step,oninput(){os.set(id,Number(el.value))}})
    else if(kind==='step'){
      el=make('select',{onchange(){const o=w.spec.list[el.selectedIndex];os.set(id,o[0])}})
      for(const [value,text] of w.spec.list)el.add(new Option(text,value))
    }
    else if(kind==='switch')el=make('input',{type:'checkbox',onchange(){os.set(id,el.checked)}})
    else if(kind==='code'||kind==='field'){
      el=make('input',{type:'text',autocomplete:'off',spellcheck:false,maxLength:kind==='code'?24:w.max,oninput(){os.write(el.value);sync(true)}})
      if(kind==='code')el.autocapitalize='characters'
    }
    else el=make('button',{type:'button',onclick(e){
      // Space let go on a focused button would press it a second time.
      if(e.isTrusted&&!e.detail&&performance.now()-spaced<700)return
      os.act(id)
    }})
    el.dataset.widget=id
    el.addEventListener('focus',()=>{if(os.focus!==id)os.mark(id)})
    return el
  }
  function sync(force){
    if(version===os.version&&!force)return
    version=os.version
    const sheet=os.layout(),next=sheet.live.map(w=>w.id+w.kind).join()
    root.setAttribute('aria-label',os.asking?'Question':sheet.title)
    const said=(os.asking?sheet.modal:sheet.blocks).filter(b=>b.t==='text'||b.t==='para').map(b=>b.text??b.lines?.join(' ')).join(' ')
    if(words.textContent!==said)words.textContent=said
    if(live.textContent!==os.status)live.textContent=os.status
    if(next!==shape){
      shape=next
      const old=new Map(parts);parts.clear()
      for(const w of sheet.live){
        const kept=old.get(w.id)
        parts.set(w.id,kept?.kind===w.kind?kept:{kind:w.kind,el:build(w)})
      }
      const held=document.activeElement
      list.replaceChildren(...[...parts.values()].map(p=>p.el))
      if(list.contains(held)&&held!==document.activeElement)held.focus({preventScroll:true})
    }
    for(const w of sheet.live){
      const {el}=parts.get(w.id),name=w.hint??w.label+(w.sub?', '+w.sub:'')
      if(w.kind==='button'||w.kind==='key'){
        if(el.textContent!==name)el.textContent=name
        if(w.tone==='pick')el.setAttribute('aria-pressed',String(w.on))
      }else{
        el.setAttribute('aria-label',w.label)
        if(w.kind==='switch')el.checked=w.value
        else if(el.value!==String(w.value))el.value=w.value
        if(w.kind==='slide')el.setAttribute('aria-valuetext',w.text)
      }
      // Kept focusable, so that a reader can find out why it does nothing.
      if(w.disabled)el.setAttribute('aria-disabled','true');else el.removeAttribute('aria-disabled')
    }
    const want=os.focus&&parts.get(os.focus)?.el
    if(want&&(os.outlined||want.type==='text')&&document.activeElement!==want&&!root.inert)want.focus({preventScroll:true})
    else if(!os.focus&&root.contains(document.activeElement))document.activeElement.blur()
  }
  return {root,sync,space(){spaced=performance.now()},
    show(on){root.inert=!on;root.hidden=!on;if(!on&&root.contains(document.activeElement))document.activeElement.blur()}}
}
