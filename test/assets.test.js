import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

function glb(name,sha256){
  const data=readFileSync(new URL('../public/models/'+name,import.meta.url))
  assert.equal(data.toString('ascii',0,4),'glTF',name+' is missing or is a pointer')
  assert.equal(data.readUInt32LE(8),data.length)
  assert.equal(createHash('sha256').update(data).digest('hex'),sha256,name)
  return JSON.parse(data.toString('utf8',20,20+data.readUInt32LE(12)))
}

const monster=glb('monster_ready.glb','9a94da6b89fb7b8a93ec76ab2e14156265b43dd967fc18e4b3259ef60313b893')
assert(monster.nodes.some(n=>n.name==='SM_Char_Monster'))
assert(monster.nodes.some(n=>n.name==='Tail'))
assert.deepEqual(monster.animations.map(a=>a.name).sort(),['Idle','Walk'])
const room=glb('room_baked.glb','d7878a88591335750311da52c0d278e674158fe3f6ffeedaa6a51ceae8d8afe9')
const groups=JSON.parse(readFileSync(new URL('../src/textures/parts.json',import.meta.url)))
const ids=new Set()
for(const node of room.nodes){
  if(/_(Bright|Glow|Duck)$/.test(node.name))continue
  const {runs}=groups[node.name]
  const prim=room.meshes[node.mesh].primitives[0]
  assert.equal(runs.at(-1)[0],room.accessors[prim.indices].count,node.name)
  for(const [,id] of runs)ids.add(id)
}
assert.equal(ids.size,14)
const files=['monster-back.jpeg','monster-side.jpeg','leaf-uv.bin']
for(const id of ids){
  for(const suffix of ['color.jpg','normal.jpg','rough.png'])files.push(id+'-'+suffix)
}
for(const file of files){
  const bytes=readFileSync(new URL('../public/textures/'+file,import.meta.url))
  assert(bytes.length>1024,file+' is missing or is a pointer')
}
console.log('Room and rig verified,',files.length,'texture and UV files')
