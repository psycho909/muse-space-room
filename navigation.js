import {Vector3} from 'three'

export function navigation(boxes){
  const side=2.64
  const solids=boxes.map(b=>b.clone().expandByScalar(.354))
  // Close narrow residual pockets between furniture and the room boundary.
  for(const b of solids)for(const axis of ['x','z']){
    if(b.min[axis]<-side+.12)b.min[axis]=-3
    if(b.max[axis]>side-.12)b.max[axis]=3
  }
  function free(p){
    return Math.abs(p.x)<=side && Math.abs(p.z)<=side && !solids.some(b=>b.containsPoint(p))
  }
  function clear(a,b){
    if(!free(b))return false
    return !solids.some(box=>{
      let lo=0,hi=1
      for(const k of ['x','z']){
        const d=b[k]-a[k]
        if(Math.abs(d)<1e-7){
          if(a[k]<box.min[k]||a[k]>box.max[k])return false
        }else{
          const t=(box.min[k]-a[k])/d, u=(box.max[k]-a[k])/d
          lo=Math.max(lo,Math.min(t,u));hi=Math.min(hi,Math.max(t,u))
        }
      }
      return lo<=hi
    })
  }
  // Shortest visible route around the inflated furniture corners.
  const corners=[]
  for(const box of solids){
    for(const x of [box.min.x-.035,box.max.x+.035])for(const z of [box.min.z-.035,box.max.z+.035]){
      const p=new Vector3(x,0,z)
      if(free(p))corners.push(p)
    }
  }
  function route(start,end){
    if(!free(end))return []
    if(clear(start,end))return [end]
    const nodes=[start,end,...corners], visited=new Set()
    const dist=nodes.map(()=>Infinity),prev=[]
    dist[0]=0
    while(true){
      let best=-1
      nodes.forEach((p,i)=>{if(!visited.has(i)&&dist[i]<(dist[best]??Infinity))best=i})
      if(best<0)return []
      if(best===1)break
      visited.add(best)
      nodes.forEach((p,i)=>{
        const len=dist[best]+nodes[best].distanceTo(p)
        if(len<dist[i]&&clear(nodes[best],p)){prev[i]=best;dist[i]=len}
      })
    }
    const path=[]
    for(let i=1;i!==0;i=prev[i])path.unshift(nodes[i])
    return path
  }
  return {route,clear,free}
}
