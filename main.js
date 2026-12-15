import { daylight,captureRoom } from './daylight.js'
import { cinema } from './cinema.js'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { room,shade } from './room.js'
import { navigation } from './navigation.js'
import { dress } from './fur.js'

const $=id=>document.getElementById(id)
const canvas=$('stage')
const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})
renderer.toneMapping=T.ACESFilmicToneMapping
renderer.toneMappingExposure=.96
renderer.outputColorSpace=T.SRGBColorSpace
renderer.shadowMap.enabled=true
renderer.shadowMap.type=T.PCFSoftShadowMap
const scene=new T.Scene()
const interior=new T.Scene()
interior.background=new T.Color(0xffe6bc)
const sun=daylight(interior)
let film
const env=new RoomEnvironment()
const pmrem=new T.PMREMGenerator(renderer)
scene.environment=pmrem.fromScene(env,.04).texture
scene.environmentIntensity=.32
interior.environment=scene.environment
interior.environmentIntensity=.31
pmrem.dispose();env.dispose()
const camera=new T.PerspectiveCamera(37,1,.025,32)
const orbit=new OrbitControls(camera,canvas)
orbit.enableDamping=true
orbit.enablePan=false
orbit.minDistance=1.21;orbit.maxDistance=5.5
orbit.minPolarAngle=.32;orbit.maxPolarAngle=1.476
const vector=(...xyz)=>new T.Vector3(...xyz)
function resize(){
  const w=canvas.clientWidth,h=canvas.clientHeight
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.6,Math.sqrt(2900000/(w*h))))
  renderer.setSize(w,h,false)
  camera.aspect=w/h
  camera.fov=w<h?45:37
  camera.updateProjectionMatrix()
  film?.resize()
}
resize()
window.addEventListener('resize',resize)
if(innerWidth<720)document.querySelector('details').open=false
let world,nav
function light(color,intensity,p){
  const l=new T.DirectionalLight(color,intensity);l.position.copy(p);scene.add(l);return l
}
const key=light(0xffecd5,2.04,vector(-2.6,4,2))
key.castShadow=true
key.shadow.mapSize.set(2048,2048)
Object.assign(key.shadow.camera,{left:-4.25,right:4.25,top:4.25,bottom:-4.25,near:.1,far:12})
key.shadow.camera.updateProjectionMatrix()
key.shadow.bias=-.00025;key.shadow.normalBias=.008
light(0xfff7ee,.65,vector(3,2.2,2.4))
light(0xffddaa,1.45,vector(-1,2,-3))
scene.add(new T.HemisphereLight(0xffedd8,0xe5a475,.43))
const lamp=new T.PointLight(0xffbb62,.66,1.55)
lamp.position.set(-1.723,1.164,-2.32);scene.add(lamp)

let shells=[]
const settings={furLength:{value:.012},droop:{value:.38}}
for(const id of ['length','drop']){
  const input=$(id)
  input.oninput=()=>{
    const n=Number(input.value)
    if(id==='length')settings.furLength.value=n/1000
    else settings.droop.value=n/100
    for(const layer of shells)layer.visible=settings.furLength.value>0
    $(id+'Text').value=id==='length'?(n/10).toFixed(1)+' cm':n+'%'
    input.style.setProperty('--pct',100*n/input.max+'%')
  }
  input.oninput()
}
const actor=new T.Group()
scene.add(actor)
shade(actor,0,.004,0,.85,.55,.87)
shade(actor,0,.0045,0,.51,.32,.85)
const marker=new T.Mesh(new T.RingGeometry(.079,.094,48),new T.MeshBasicMaterial({color:0xfff2b3,side:T.DoubleSide}))
marker.rotation.x=-Math.PI/2;marker.visible=false
scene.add(marker)
const keys=new Set()
let path=[],auto=true,pause=4.8,mode='Idle',mixer,clips,heading=.06
function toggleAuto(v){
  auto=v;path=[];marker.visible=false;pause=.2
  $('wander').setAttribute('aria-pressed',String(v))
}
$('wander').onclick=()=>toggleAuto(!auto)
function reset(){
  actor.position.set(0,.012,0)
  actor.rotation.y=heading=.06
  orbit.target.set(0,.615,0)
  camera.position.set(.085,1.204,3.395)
  orbit.update()
  toggleAuto(true);pause=4.8
}
$('reset').onclick=reset
reset()
window.addEventListener('keydown',e=>{
  if(!['KeyA','KeyS','KeyD','KeyW'].includes(e.code)||e.metaKey||e.ctrlKey||e.altKey)return
  keys.add(e.code)
  toggleAuto(false)
})
window.addEventListener('keyup',e=>keys.delete(e.code))
window.addEventListener('blur',()=>keys.clear())
const ray=new T.Raycaster()
let down
canvas.addEventListener('pointerdown',e=>{down=[e.clientX,e.clientY]})
canvas.addEventListener('pointerup',e=>{
  if(!world||!down||e.button!==0||Math.hypot(e.clientX-down[0],e.clientY-down[1])>5)return
  ray.setFromCamera(new T.Vector2(e.clientX/canvas.clientWidth*2-1,1-e.clientY/canvas.clientHeight*2),camera)
  const hit=ray.intersectObject(world.floor)[0]
  if(!hit)return
  const goal=hit.point.setY(0)
  const route=nav.route(actor.position.clone().setY(0),goal)
  if(route.length){
    toggleAuto(false);path=route
    marker.position.copy(goal).setY(goal.length()<world.layout.rugRadius?world.layout.rugHeight+.006:.006)
    marker.visible=true
  }
})
function change(next){
  if(next===mode)return
  clips[next].reset().setEffectiveWeight(1).play()
  clips[mode].crossFadeTo(clips[next],.25,false)
  mode=next
}
function move(dt){
  const pos=actor.position.clone().setY(0)
  const dir=vector()
  if(keys.size){
    const forward=camera.getWorldDirection(vector()).setY(0).normalize()
    dir.addScaledVector(forward,Number(keys.has('KeyW'))-Number(keys.has('KeyS')))
    dir.addScaledVector(forward.cross(camera.up),Number(keys.has('KeyD'))-Number(keys.has('KeyA')))
    dir.normalize()
  }else if(path.length){
    dir.subVectors(path[0],pos)
    if(dir.length()<.018){
      path.shift();dir.set(0,0,0)
      if(!path.length){marker.visible=false;pause=2.4+Math.random()*3}
    }else dir.normalize()
  }else if(auto){
    const offset=camera.position.clone().sub(orbit.target)
    heading=Math.atan2(offset.x,offset.z)
    if((pause-=dt)<=0){
      const goal=vector(Math.random()*2.36-1.18,0,Math.random()*1.54-.54)
      if(goal.distanceTo(pos)>.64)path=nav.route(pos,goal)
    }
  }
  if(dir.lengthSq()>.01)heading=Math.atan2(dir.x,dir.z)
  const diff=heading-actor.rotation.y
  const angle=Math.atan2(Math.sin(diff),Math.cos(diff))
  actor.rotation.y+=angle*(1-Math.exp(-6*dt))
  const next=pos.clone().addScaledVector(dir,.34*dt*Math.max(0,Math.cos(angle)))
  const moving=dir.lengthSq()>.01&&nav.clear(pos,next)
  if(moving){
    actor.position.copy(next)
    actor.position.y=world.layout.rugHeight*T.MathUtils.smoothstep(world.layout.rugRadius+.05-next.length(),0,.145)
  }else if(path.length&&dir.lengthSq()>.01){
    path=nav.route(pos,path.at(-1))
    if(!path.length)marker.visible=false
  }
  change(moving?'Walk':'Idle')
  mixer.update(dt)
  const delta=actor.position.clone().setY(.615).sub(orbit.target).multiplyScalar(1-Math.exp(-4.5*dt))
  camera.position.add(delta);orbit.target.add(delta)
}
async function start(){
  const [gltf,loadedRoom,backReference,sideReference]=await Promise.all([
    new GLTFLoader().loadAsync('./models/monster_ready.glb'),room(interior,renderer),
    new T.TextureLoader().loadAsync('./textures/monster-back.jpeg'),
    new T.TextureLoader().loadAsync('./textures/monster-side.jpeg')
  ])
  for(const texture of [backReference,sideReference]){
    texture.colorSpace=T.SRGBColorSpace
    texture.anisotropy=renderer.capabilities.getMaxAnisotropy()
  }
  world=loadedRoom
  interior.environment=captureRoom(renderer,interior)
  interior.environmentIntensity=.31
  nav=navigation(world.boxes)
  shells=dress(gltf.scene,settings,backReference,sideReference)
  $('length').oninput()
  actor.add(gltf.scene)
  film=cinema(renderer,interior,scene,camera,sun,actor)
  mixer=new T.AnimationMixer(gltf.scene)
  clips=Object.fromEntries(gltf.animations.map(a=>[a.name,mixer.clipAction(a)]))
  clips.Idle.play()
  const clock=new T.Clock()
  renderer.setAnimationLoop(()=>{
    const dt=Math.min(clock.getDelta(),.065)
    move(dt)
    orbit.update()
    world.reveal(camera,orbit.target)
    film.render(dt)
  })
  $('loading').hidden=true
  if(import.meta.env.DEV){
    // Read-only diagnostics for the local room smoke test.
    window.roomStatus=()=>({x:actor.position.x,z:actor.position.z,mode,auto,
      ...film.stats(),calls:renderer.info.render.calls,memory:{...renderer.info.memory},room:world.layout.boxes.length,withinBounds:nav.free(actor.position),shells:shells.filter(o=>o.visible).length,
      clips:gltf.animations.map(c=>[c.name,c.duration]),triangles:renderer.info.render.triangles,
      length:settings.furLength.value,droop:settings.droop.value})
  }
}
start().catch(e=>{$('loading').textContent='載入失敗，請重開房間。'+e.message;console.error(e)})
