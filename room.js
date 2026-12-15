import { loadSurfaces } from './src/textures/surfaces.js'
import { furnish, glazing } from './daylight.js'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

function paint(w,h,draw){
  const canvas=document.createElement('canvas')
  canvas.width=w;canvas.height=h
  draw(canvas.getContext('2d'),w,h)
  const tex=new T.CanvasTexture(canvas)
  tex.colorSpace=T.SRGBColorSpace
  tex.anisotropy=8
  return tex
}
let soft
function contact(){return soft??=paint(128,128,c=>{
  const g=c.createRadialGradient(64,64,2,64,64,64)
  g.addColorStop(0,'#461e12c0');g.addColorStop(.55,'#51230c52');g.addColorStop(1,'#542b0e00')
  c.fillStyle=g;c.fillRect(0,0,128,128)
})}
export function shade(parent,x,y,z,w,d,opacity=.56){
  const o=new T.Mesh(new T.PlaneGeometry(w,d),new T.MeshBasicMaterial({map:contact(),transparent:true,opacity,depthWrite:false}))
  o.rotation.x=-Math.PI/2;o.position.set(x,y,z);parent.add(o);return o
}

export function collisionBoxes(layout){
  return layout.boxes.map(b=>new T.Box3(new T.Vector3().fromArray(b.min),new T.Vector3().fromArray(b.max)))
}

export async function room(scene,renderer){
  const [asset,layout,surfaces]=await Promise.all([
    new GLTFLoader().loadAsync('./models/room_baked.glb'),
    fetch('./models/room_colliders.json').then(r=>{
      if(!r.ok)throw new Error('無法載入房間碰撞資料')
      return r.json()
    }),
    loadSurfaces(renderer)
  ])
  const boxes=collisionBoxes(layout)
  const floor=asset.scene.getObjectByName('Room_Floor_Oak')
  if(!floor)throw new Error('房間缺少橡木地板')
  const groups=new Map()
  asset.scene.traverse(o=>{
    if(!o.isMesh)return
    const [,key]=o.name.split('_')
    if(!groups.has(key))groups.set(key,[])
    groups.get(key).push(o)
    furnish(o,key,surfaces)
  })
  glazing(asset.scene,groups)
  scene.add(asset.scene)
  const ray=new T.Ray(),hit=new T.Vector3()
  const walls={North:p=>-p.z,South:p=>p.z,West:p=>-p.x,East:p=>p.x,Garden:p=>-p.z}
  const props=layout.boxes.map(({name},i)=>({meshes:groups.get(name),bounds:boxes[i].clone().expandByScalar(.065)}))
  function reveal(cam,target){
    const p=cam.position
    for(const [name,dist] of Object.entries(walls)){
      for(const mesh of groups.get(name))mesh.visible=dist(p)<2.65
    }
    ray.origin.copy(p)
    ray.direction.subVectors(target,p).normalize()
    const depth=p.distanceTo(target)-.23
    for(const {meshes,bounds} of props){
      const show=!bounds.containsPoint(p)&&(!ray.intersectBox(bounds,hit)||hit.distanceTo(p)>depth)
      for(const mesh of meshes)mesh.visible=show
    }
  }
  return {boxes,floor,reveal,layout}
}
