import { Vector3 } from 'three'
import { readFileSync } from 'node:fs'
import { navigation } from '../navigation.js'
import { collisionBoxes } from '../room.js'
import assert from 'node:assert/strict'
const layout=JSON.parse(readFileSync(new URL('../public/models/room_colliders.json',import.meta.url)))
const boxes=collisionBoxes(layout)
assert.equal(boxes.length,7)
const n=navigation(boxes)
for(const box of boxes)assert(!n.free(box.getCenter(new Vector3()).setY(0)))
const start=new Vector3()
let reached=0,blocked=0,detour=0
for(let i=-27;i<=27;i++)for(let j=-27;j<=27;j++){
 const end=new Vector3(i*.1,0,j*.1)
 const route=n.route(start,end)
 if(!n.free(end)){assert.equal(route.length,0);blocked++;continue}
 assert.ok(route.length,JSON.stringify(end))
 let prev=start
 for(const p of route){assert(n.clear(prev,p));prev=p}
 assert.equal(prev,end)
 reached++
 if(route.length>1)detour++
}
assert(reached>1500 && detour>10 && blocked>300)
console.log({reached,blocked,detour})
