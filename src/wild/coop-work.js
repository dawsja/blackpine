// Shared construction, harvesting and everything else that is done to the
// valley use the reliable, ordered connection.
// A guest asks to add *one* material or take *one* log. Only the host mutates
// the shared record, so two independent contributions cannot overwrite one
// another and only one player can be awarded the last log.
// `publish` sends what changed in the valley, for a receipt to follow.
export function createWork(s,session,hear,mark,publish=()=>{}){
  const host=session.role==='host',pending=new Map()
  let serial=0
  function flush(author=0){
    const harvest=s.harvest?.drain(),build=host?s.build?.changes():null
    if(harvest?.length||build?.length)session.send('site',{harvest,build,author})
  }
  function request(kind,action,id,payload){
    if(host)return false
    // If a player dropped a log and immediately picked it up again the host
    // must see the drop first.
    if(kind==='harvest')flush()
    // A pellet never incurs a personal charge or needs a receipt. Coalesce
    // damage into the normal 10 Hz site update, even for a shotgun volley.
    if(kind==='build'&&action==='hit'){
      session.send('work',[0,kind,action,id,payload])
      return true
    }
    // Noises made nearby cost nothing and nobody waits to hear about them.
    if(kind==='world'&&action==='noise'){
      session.send('work',[0,kind,action,id,payload])
      return true
    }
    const n=++serial
    pending.set(n,{kind,action,id,payload})
    if(session.send('work',[n,kind,action,id,payload])===false)finish([n,false])
    return true
  }
  function finish(data){
    if(host||!Array.isArray(data))return
    const [n,reward]=data,job=pending.get(n)
    if(!job)return
    pending.delete(n)
    const {kind,action,id,payload}=job
    if(kind==='world')s.worldResult(action,id,payload,reward)
    else if(kind==='harvest')s.harvest.result(action,id,payload,reward)
    else if(!reward)s.build.reject(action,id,payload)
    else if(typeof reward==='object')s.build.accept(action,id,payload,reward)
  }
  function perform(data,from){
    if(!host||!Array.isArray(data))return
    const [n,kind,action,id,payload]=data
    if(!Number.isSafeInteger(n)||!['build','harvest','world'].includes(kind)||typeof action!=='string'||action.length>32)return
    if(kind==='world'){settle(n,action,id,payload,from);return}
    if(!n&&kind==='build'&&action==='hit'){s.build?.action(action,id,payload,from);return}
    let reward=false
    try{
      reward=s[kind]?.action(action,id,payload,from)??false
      // Send the changed rows to everyone, including the contributor, before
      // acknowledging their particular job. This also sends any collapse.
      flush(from)
      if(reward&&kind==='build'&&payload?.paid){
        const p=s.build.pieces.get(id)
        if(p)hear('build',p,p)
      }
      if(reward&&kind==='harvest'&&action==='chop'){
        const tree=s.forest.trunks[id]
        if(tree?.felled)hear('break',tree,tree)
      }
    }finally{
      session.send('receipt',[n,reward],from)
    }
  }
  // Containers, machines, stoves, pumps and vehicles. The new state of the
  // valley goes out first, so the receipt never describes something unseen.
  function settle(n,action,id,payload,from){
    const peer=s.team?.crew?.[from],at=peer?.latest??peer
    let result=null
    try{
      if(at&&!at.down&&!(at.health<=0))
        result=s.worldAction(action,id,payload&&typeof payload==='object'?payload:{},{id:from,x:at.x,y:at.y,z:at.z})
      if(result?.note)s.shareNotes([result.note])
      publish()
    }finally{
      if(n)session.send('receipt',[n,result??false],from)
    }
  }
  function site(data,from){
    if(Array.isArray(data?.harvest)){
      // The only shared rows a guest may originate directly are logs tossed
      // from their own shoulder. The host decides pickups and depletion.
      const rows=data.harvest.filter(r=>{
        if(!Array.isArray(r))return false
        const [kind,id,pos]=r
        if(host)return kind==='l'&&id%4===from&&Array.isArray(pos)&&!s.harvest?.logs.has(id)
        // The echo of our own toss mustn't interrupt its arc mid-flight.
        return !(kind==='l'&&pos&&id%4===session.me&&s.harvest?.logs.get(id)?.launch)
      })
      if(rows.length)s.harvest?.apply(rows,host)
      if(!host)for(const [kind,id] of rows)if(kind==='t'){
        const tree=s.forest.trunks[id]
        if(tree?.felled)hear('break',tree,tree)
      }
    }
    if(host||!Array.isArray(data?.build)||!data.build.length||!s.build)return
    // Compare only changed pieces. Do not replay construction sounds on a
    // late-join snapshot, rain collection, or the builder's own hammer tap.
    const before=[]
    for(const [id] of data.build){
      const p=s.build.pieces.get(id)
      if(p)before.push({p,built:p.built,open:p.open,hp:p.hp,tier:p.tier,boards:p.door?.boards})
    }
    s.build.apply(data.build)
    let debris=0
    for(const old of before){
      const p=old.p
      if(!s.build.pieces.has(p.id)){
        if(old.built&&Math.hypot(p.x-s.x,p.z-s.z)<32&&debris++<12){
          if(debris<=2)hear('break',p,p)
          mark?.({build:p,x:p.x,y:p.y+p.h*.5,z:p.z,surface:p.tier===3?'metal':'wood'})
        }
      }else if(p.open!==old.open)hear('door',p,p)
      else if(data.author!==session.me&&(!old.built||p.hp>old.hp||p.tier>old.tier||p.door?.boards>old.boards))hear('build',p,p)
    }
  }
  return {flush,inbox:{work:perform,receipt:finish,site},
    build:(...args)=>request('build',...args),harvest:(...args)=>request('harvest',...args),
    world:(...args)=>request('world',...args)}
}

// Locks for vehicle cargo and built lockers. Unlike an advisory pose bit this
// cannot give two clients access during the first round trip. The order of
// the four requests doubles as a waiting list. One player can hold one lock.
export function createStorageLocks(s,session,crew,resolve,commit){
  const host=session.role==='host',me=session.me,requests=new Map()
  const pending={name:'A teammate'}
  let wanted=null
  const shared=id=>typeof id==='string'||id>=1000
  const snapshot=()=>[...requests]
  function receive(data){
    if(host||!Array.isArray(data))return
    requests.clear()
    for(const row of data)if(Array.isArray(row))requests.set(row[0],row[1])
  }
  function request(id,player){
    if(!host)return
    requests.delete(player)
    if(shared(id)&&resolve(id)?.stash){
      // Include any log deposited since the previous 10 Hz storage update.
      if(owner(id)==null)commit(resolve(id))
      requests.set(player,id)
    }
    session.send('locks',snapshot())
  }
  function update(b){
    const next=b?.stash&&shared(b.id)?b.id:null
    if(next===wanted)return
    // The final move must arrive before another player is granted access.
    if(wanted!=null&&owner(wanted)===me)commit(resolve(wanted))
    wanted=next
    if(host)request(next,me)
    else session.send('locker',next)
  }
  function owner(id){
    for(const [player,box] of requests)if(box===id)return player
    return null
  }
  function using(b){
    const by=owner(b.id)
    if(by===me)return null
    if(by!=null)return crew[by]??pending
    return s.packOpen&&s.storage?.()?.id===b.id?pending:null
  }
  return {using,shared,snapshot,owner,update,receive,inbox:{locker:request,locks:receive},
    leave(player){if(host&&requests.has(player))request(null,player)}}
}
