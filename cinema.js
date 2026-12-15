import * as T from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { slope } from './daylight.js'

// Integrate the three window bays along the view ray, clipped by the room depth
// and the very same sun shadow map used by the furniture.
const finish=`
#include <common>
#include <packing>
varying vec2 uv0;
uniform sampler2D beauty,roomZ,sunDepth;
uniform mat4 invProjection,eyeToWorld,sunMatrix;
uniform vec3 sunDir,heroCenter;
uniform mat4 heroView;
uniform sampler2D heroMask;
float castShadowAt(vec3 p){
  vec2 q=(heroView*vec4(p,1.)).xy*.5+.5;
  if(p.y>.05||any(greaterThan(abs(q-.5),vec2(.5))))return 0.;
  vec3 st=(sunMatrix*vec4(p+vec3(0.,.0042,0.),1.)).xyz;
  float lit=0.;
  vec2 rd=vec2(.989,.148);
  float width=mix(1.7,4.7,smoothstep(-2.85,-.3,p.z));
  // Use the same PCF disk as the room, so crossing shadows don't leave a bright seam.
  for(int i=0;i<16;i++){
    vec2 delta=rd*sqrt((float(i)+.5)/16.)*width/2048.;
    float opaque=unpackRGBAToDepth(textureLod(sunDepth,st.xy+delta,0.));
    lit+=step(st.z-.00015,opaque)/16.;
    rd=mat2(-.73737,.67549,-.67549,-.73737)*rd;
  }
  float lod=1.95+2.05*smoothstep(.03,1.17,length(p.xz-heroCenter.xz));
  float silhouette=textureLod(heroMask,q,lod).r;
  return silhouette*(.085+.915*lit)*(1.-smoothstep(.032,.05,p.y));
}
float density(vec3 p){
  float dz=p.z+3.055;
  vec2 w=p.xy-dz*sunDir.xy;
  vec2 q=abs(w-vec2(-1.405,1.735));
  float pane=1.-smoothstep(.065,.265,abs(q.x-.705));
  float center=1.-smoothstep(.065,.28,q.x);
  return (.84*pane+center)*(1.-smoothstep(.61,.82,q.y))*
         smoothstep(.0,.28,dz)*(1.-smoothstep(1.1,4.1,dz));
}
float beams(vec3 origin,vec3 endP){
  vec3 dir=endP-origin;
  float inv=1./(dir.z+.00001);
  vec2 limits=clamp((vec2(-3.03,1.05)-origin.z)*inv,0.,1.);
  float start=min(limits.x,limits.y), range=abs(limits.x-limits.y);
  if(range<.001)return 0.;
  float j=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float amount=0.;
  for(int i=0;i<24;i++){
    vec3 p=origin+dir*(start+range*((float(i)+j)/24.));
    float fog=density(p);
    if(fog>.001){
      vec3 st=(sunMatrix*vec4(p,1.)).xyz;
      float depth=unpackRGBAToDepth(textureLod(sunDepth,st.xy,0.));
      amount+=fog*smoothstep(-.002,.001,depth-st.z);
    }
  }
  return amount*length(dir)*range/24.;
}
void main(){
  float depth=texture2D(roomZ,uv0).x;
  vec4 v=invProjection*vec4(2.*vec3(uv0,depth)-1.,1.);
  vec3 p=(eyeToWorld*vec4(v.xyz/v.w,1.)).xyz;
  vec3 color=texture2D(beauty,uv0).rgb;
  color*=1.-castShadowAt(p)*vec3(.481,.527,.577);
  float haze=beams(eyeToWorld[3].xyz,p);
  color+=vec3(1.,.73,.37)*haze*.086;
  float radius=length((uv0-.5)*vec2(1.,.91));
  color*=1.-.155*smoothstep(.25,.69,radius);
  gl_FragColor=vec4(max(color,vec3(0.)),1.);
  gl_FragDepth=depth;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

function driftingDust(stage,sun){
  const count=72,points=new Float32Array(count*3)
  let state=73
  const rand=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296)
  for(let i=0;i<count;i++){
    const t=.25+2.68*rand()
    points.set([-1.405+(i%3-1)*.57+.36*(rand()-.5)+t*slope.x,
      1.22+1.22*rand()+t*slope.y,-3.055+t],i*3)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.BufferAttribute(points,3))
  const mat=new T.ShaderMaterial({
    uniforms:{time:{value:0},sunDepth:{value:sun.shadow.map.texture},sunMatrix:{value:sun.shadow.matrix}},
    vertexShader:`
      #include <common>
      #include <packing>
      uniform float time;
      uniform mat4 sunMatrix;
      uniform sampler2D sunDepth;
      varying float glint;
      void main(){
        float a=position.x*61.+position.z*34.;
        vec3 p=position+.054*vec3(sin(a+.45*time),sin(3.*a+.54*time),cos(a+.32*time));
        vec3 st=(sunMatrix*vec4(p,1.)).xyz;
        float d=unpackRGBAToDepth(textureLod(sunDepth,st.xy,0.));
        vec4 v=modelViewMatrix*vec4(p,1.);
        glint=smoothstep(-.002,.004,d-st.z)*smoothstep(.08,.5,p.y)*
          (.36+.21*sin(2.*a+time))*smoothstep(.5,1.5,-v.z);
        gl_Position=projectionMatrix*v;
        gl_PointSize=clamp((10.+3.*sin(a))/max(.1,-v.z),1.,4.8);
      }`,
    fragmentShader:`
      varying float glint;
      void main(){
        float r=length(gl_PointCoord-.5);
        gl_FragColor=vec4(1.,.84,.53,glint*(1.-smoothstep(.05,.5,r)));
      }`,
    transparent:true,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending
  })
  stage.add(new T.Points(g,mat))
  return mat.uniforms.time
}

// Render an orthographic silhouette from the sun, with mip filtering to soften
// shadows according to distance from the feet. It never shades the fur itself.
function castSilhouette(renderer,stage,actor){
  const map=new T.WebGLRenderTarget(256,256,{
    minFilter:T.LinearMipmapLinearFilter,generateMipmaps:true
  })
  const cam=new T.OrthographicCamera(-.67,.67,.67,-.67,.1,5)
  const matte=new T.MeshBasicMaterial({color:0xffffff})
  const matrix=new T.Matrix4()
  const center=new T.Vector3()
  cam.layers.set(4)
  const body=actor.getObjectByName('SM_Char_Monster')
  body.layers.enable(4)
  function update(){
    center.copy(actor.position)
    center.y+=.39
    cam.position.copy(center).addScaledVector(slope,-2.)
    cam.lookAt(center)
    renderer.setRenderTarget(map)
    renderer.setClearColor(0,0)
    renderer.clear()
    renderer.shadowMap.autoUpdate=false
    stage.overrideMaterial=matte
    renderer.render(stage,cam)
    stage.overrideMaterial=null
    renderer.shadowMap.autoUpdate=true
    matrix.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
    renderer.setRenderTarget(null)
  }
  return {map,matrix,center,update}
}

export function cinema(renderer,room,stage,camera,sun,actor){
  const silhouette=castSilhouette(renderer,stage,actor)
  const target=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType})
  const chain=new EffectComposer(renderer,target)
  chain.renderToScreen=false
  const hdr=chain.renderTarget2
  hdr.samples=4
  hdr.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType)
  chain.addPass(new RenderPass(room,camera))
  const bloom=new UnrealBloomPass(new T.Vector2(1,1),.22,.6,.92)
  // The opaque window exterior and bulb write zero alpha as a light-source mask.
  const filter=bloom.materialHighPassFilter
  filter.fragmentShader=filter.fragmentShader.replace('luminance( texel.xyz )','luminance( texel.xyz ) * (1. - texel.a)')
  chain.addPass(bloom)
  const ao=new GTAOPass(room,camera,1,1,undefined,
    {radius:.235,thickness:.15,distanceExponent:1.7,distanceFallOff:.82,scale:1.5,samples:15},
    {radius:6,rings:2,samples:12,depthPhi:.16,normalPhi:3,lumaPhi:6})
  // This pass uses only the first poisson noise channel. Resolve it statically
  // to avoid undefined dynamic vector indexing in ANGLE's D3D11 backend.
  ao.pdMaterial.fragmentShader=ao.pdMaterial.fragmentShader.replaceAll('noiseTexel[index % 4]','noiseTexel.r')
  ao.blendIntensity=.82
  chain.addPass(ao)
  const dust=driftingDust(stage,sun)
  const uniforms={
    heroView:{value:silhouette.matrix},heroMask:{value:silhouette.map.texture},heroCenter:{value:silhouette.center},
    beauty:{value:target.texture},roomZ:{value:hdr.depthTexture},
    invProjection:{value:camera.projectionMatrixInverse},eyeToWorld:{value:camera.matrixWorld},
    sunMatrix:{value:sun.shadow.matrix},sunDir:{value:slope},sunDepth:{value:sun.shadow.map.texture}
  }
  const resolve=new FullScreenQuad(new T.ShaderMaterial({
    uniforms,depthTest:true,depthFunc:T.AlwaysDepth,depthWrite:true,
    vertexShader:`varying vec2 uv0;void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:finish
  }))
  const previous=new T.Matrix4(),size=new T.Vector2()
  let invalidate=true,roomPasses=0
  function resize(){
    renderer.getDrawingBufferSize(size)
    const w=size.x,h=size.y
    chain.setPixelRatio(1)
    chain.setSize(w,h)
    ao.setSize(Math.round(w*.72),Math.round(h*.72))
    bloom.setSize(Math.round(w*.72),Math.round(h*.72))
    invalidate=true
  }
  resize()
  renderer.info.autoReset=false
  function render(dt){
    camera.updateMatrixWorld()
    renderer.info.reset()
    if(invalidate||!camera.matrixWorld.equals(previous)){
      chain.readBuffer=hdr
      chain.writeBuffer=target
      chain.render(dt)
      previous.copy(camera.matrixWorld)
      invalidate=false
      roomPasses++
    }
    dust.value+=dt
    silhouette.update()
    // Reconstruct the room depth on the multisampled canvas, then composite the
    // original skinned hero with its own studio lighting, without AO or bloom.
    renderer.setRenderTarget(null)
    renderer.autoClear=true
    resolve.render(renderer)
    renderer.autoClear=false
    renderer.render(stage,camera)
    renderer.autoClear=true
  }
  return {render,resize,stats:()=>({roomPasses,ao:[ao.width,ao.height]})}
}
