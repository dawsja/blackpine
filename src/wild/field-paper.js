// The map, plans and crafting guide use the same hands. Keep the old
// print on the folds until they have dropped below the camera.
export const planDepth=aspect=>Math.max(.497,.764/aspect)
export function fieldPaper(s){
  // A null page is the survey map. Only the other two sheets take a cursor.
  let page=null,next
  function close(){
    page?.cancel?.()
    next=undefined
    s.mapOpen=false
    if(!s.mapProgress)page=null
    s.emit('paper')
  }
  function raise(target){
    page=target
    next=undefined
    if(page){
      const b=s.build
      if(b){b.active=false;b.ghost=b.feeding=b.confirm=null}
      s.keys.clear();s.tending=null;s.glance=0
      page.centre()
    }else s.keys.delete('Tab')
    s.trigger=s.tap=s.stab=s.ads=s.strike=false;s.reload=-1
    s.aim=s.inspect=0
    s.mapOpen=true;s.emit('paper')
  }
  function toggle(target){
    if(next===target||s.mapOpen&&target===page){close();return}
    if(target!==page&&(s.mapOpen||s.mapProgress)){
      close();next=target
    }else raise(target)
  }
  function step(dt){
    if((page||next!==undefined)&&(s.phase!=='ground'||s.down||s.swimming||s.vehicle||s.ladder)){
      if(s.mapOpen||next!==undefined)close()
    }
    if(next!==undefined&&s.mapProgress<=.12)raise(next)
    if(s.mapOpen)page?.step(dt)
    else if(!s.mapProgress)page=null
  }
  function reset(){
    page?.cancel?.()
    page=null;next=undefined;s.mapOpen=false
  }
  return {toggle,close,step,reset,get page(){return page},get active(){return s.mapOpen?page:null},
    get switching(){return next!==undefined}}
}

// Hit testing and mouse travel are in pixels on the unfolded 2304 × 1536 sheet.
export function paperCursor(s){
  return {
    x:0,y:0,
    get visible(){return s.paper.page===this},
    get open(){return s.paper.active===this},
    hover(){return this.areas.find(a=>this.x>=a.x&&this.x<a.x+a.w&&this.y>=a.y&&this.y<a.y+a.h)},
    point(x,y){
      this.x=Math.max(16,Math.min(2276,x))
      this.y=Math.max(16,Math.min(1492,y))
      this.onPoint?.(this.hover())
    },
    move(dx,dy,width,height){
      const scale=3200*2*Math.tan(29*Math.PI/180)*planDepth(width/height)/height
      this.point(this.x+dx*scale,this.y+dy*scale)
    }
  }
}
