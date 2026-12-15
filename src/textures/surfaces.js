import * as T from 'three'
import parts from './parts.json' with {type:'json'}

// Physical tile size (metres), F0 specular multiplier, normal strength, mean tint (sRGB).
// Leaves instead span exactly one tile per blade. Default colour comes from the GLB's vertex pigment.
const finishes={
  plank:   [2.88,.68,1,.829],
  beech:   [1.08,.39,.94,.829],
  trim:    [.86,.29,.87,.832],
  satin:   [.69,.39,.9,.856],
  lime:    [.67,.15,.85,.836],
  linen:   [.53,.10,1,.83],
  flannel: [.46,.12,.97,.838],
  loops:   [.68,.09,1,.836],
  binding: [.33,.09,1,.842],
  paper:   [.29,.15,.9,.87],
  bisque:  [.31,.15,.94,.868],
  leaf:    [1,.25,1,.857],
  enamel:  [.275,.66,.95,.877],
  brushed: [.19,.85,.89,.865]
}

export async function loadSurfaces(renderer){
  const loader=new T.TextureLoader()
  const max=renderer.capabilities.getMaxAnisotropy()
  const maps={}
  async function tile(id,channel,size){
    const path='./textures/'+id+'-'+channel+(channel==='rough'?'.png':'.jpg')
    const t=await loader.loadAsync(path)
    t.name=id+'-'+channel
    t.colorSpace=channel==='color'?T.SRGBColorSpace:T.NoColorSpace
    t.wrapS=t.wrapT=T.RepeatWrapping
    t.anisotropy=max
    t.repeat.setScalar(1/size)
    return t
  }
  const [leaf]=await Promise.all([
    fetch('./textures/leaf-uv.bin').then(r=>{
      if(!r.ok)throw Error('缺少葉脈座標')
      return r.arrayBuffer()
    }),
    ...Object.entries(finishes).map(async ([id,[size]])=>{
      const [map,normalMap,roughnessMap]=await Promise.all(['color','normal','rough'].map(k=>tile(id,k,size)))
      maps[id]={map,normalMap,roughnessMap}
    })
  ])
  return {maps,leafUV:new Uint16Array(leaf),max}
}

export function setSurface(m,id,kind,library){
  const {maps,max}=library
  m.metalnessMap=null
  m.metalness=0
  if(id==='duck'){
    m.map.anisotropy=max
    m.map.colorSpace=T.SRGBColorSpace
    m.roughness=.76
    m.specularIntensity=.23
    return
  }
  const [,specularIntensity,strength,tint]=finishes[id]
  Object.assign(m,maps[id],{roughness:1,specularIntensity})
  m.normalScale.setScalar(strength)
  // Previously untextured objects had full albedo. Tinted GLB maps averaged 0.82 sRGB.
  const mean=kind==='Paint'?1:.823
  m.color.multiplyScalar(((mean+.055)/(tint+.055))**2.4)
  if(id==='plank') Object.assign(m,{clearcoat:.047,clearcoatRoughness:.51,envMapIntensity:1.3})
  if(id==='enamel')m.metalness=.25
  if(id==='brushed')m.metalness=.75
  if(['linen','flannel','loops','binding'].includes(id)){
    m.sheen=id==='linen'?.65:id==='flannel'?.55:.47
    m.sheenRoughness=id==='linen'?.85:.91
    m.sheenColor.setHex(id==='linen'?0xff955a:id==='flannel'?0xf8d9c7:0xffdea6)
  }
}

// Batches have no usable UV on the paint, paper and metal faces. Project by triangle,
// splitting UV seams only, preserving every original position, colour and smooth normal.
// All three maps share the resulting metric UVs, including on vertical surfaces.
export function surfaceGroups(mesh,library){
  const {geometry:g,name}=mesh
  const def=parts[name]
  if(!def){
    if(name.endsWith('_Duck'))return ['duck']
    if(/_(Glow|Bright)$/.test(name))return [null]
    throw Error('缺少材質分組 '+name)
  }
  const {runs,leaf}=def
  if(runs.at(-1)[0]!==g.index.count)throw Error('材質索引與模型不符 '+name)
  const {position:p,normal,color}=g.attributes
  const indices=g.index.array
  const bundles=new Map(),vertices=new Map(),uv=[],source=[]
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3()
  let offset=0
  for(const [end,id] of runs){
    if(!bundles.has(id))bundles.set(id,[])
    const bucket=bundles.get(id)
    const materialIndex=[...bundles.keys()].indexOf(id)
    for(;offset<end;offset+=3){
      a.fromBufferAttribute(p,indices[offset])
      b.fromBufferAttribute(p,indices[offset+1]).sub(a)
      c.fromBufferAttribute(p,indices[offset+2]).sub(a)
      b.cross(c)
      const nx=Math.abs(b.x),ny=Math.abs(b.y),nz=Math.abs(b.z)
      const plane=ny>=nx&&ny>=nz?1:nx>nz?0:2
      const vertical=id==='trim'||(id==='beech'&&plane!==1&&
        ((name.includes('_Desk_')&&a.y<.706)||(name.includes('_Stool_')&&a.y<.62)))
      const seam=id==='binding'&&a.x<0&&a.z<0
      const mode=plane+(vertical?3:0)+(seam?6:0)
      for(let k=offset;k<offset+3;k++){
        const i=indices[k],key=(i*12+mode)*runs.length+materialIndex
        let j=vertices.get(key)
        if(j===undefined){
          const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
          let u=plane===0?z:x,v=plane===1?-z:y
          if(vertical&&plane!==1)[u,v]=[v,-u]
          if(id==='binding'){
            // Exactly 26 repeats around the hem. Unwrap triangles crossing the -X seam.
            let angle=Math.atan2(z,x)
            if(x<0&&seam&&angle>0)angle-=2*Math.PI
            if(x<0&&!seam&&angle<0)angle+=2*Math.PI
            u=angle*26*finishes.binding[0]/(2*Math.PI)
            v=Math.hypot(x,z)
          }
          if(id==='leaf'){
            u=library.leafUV[leaf+2*i]/65535
            v=library.leafUV[leaf+2*i+1]/65535
          }
          j=source.length
          vertices.set(key,j)
          source.push(i)
          uv.push(u,v)
        }
        bucket.push(j)
      }
    }
  }
  // Let Three derive the tangent frame from the new UV instead of using stale GLB tangents.
  for(const attr of Object.keys(g.attributes))g.deleteAttribute(attr)
  for(const [key,attr] of Object.entries({position:p,normal,color})){
    const {array,itemSize,normalized}=attr
    const copy=new array.constructor(source.length*itemSize)
    source.forEach((i,j)=>{
      for(let k=0;k<itemSize;k++)copy[j*itemSize+k]=array[i*itemSize+k]
    })
    g.setAttribute(key,new T.BufferAttribute(copy,itemSize,normalized))
  }
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.clearGroups()
  let start=0,index=0
  const order=new indices.constructor(indices.length)
  for(const bucket of bundles.values()){
    order.set(bucket,start)
    g.addGroup(start,bucket.length,index++)
    start+=bucket.length
  }
  g.setIndex(new T.BufferAttribute(order,1))
  return [...bundles.keys()]
}
