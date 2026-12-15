import * as T from 'three'
import {groomTail,rearMask,rearDetail,rearLight} from './rearCoat.js'

// All feature masks use rest-space meters, independent of the walk cycle.
const palette=/* glsl */ `
  vec3 pigment=diffuseColor.rgb;
  vec2 eyeUV=(vRest.xy-vec2(vRest.x<0.?-.075:.075,.580))/vec2(.0184,.0216);
  float eye=step(.114,vRest.z)*(1.-smoothstep(.97,1.22,length(eyeUV)))
           *(1.-smoothstep(.024,.142,pigment.r));
  float ivory=smoothstep(.39,.69,pigment.b)*(1.-smoothstep(.15,.33,pigment.r-pigment.b));
  float peach=smoothstep(.50,.73,pigment.r)*(1.-ivory)*smoothstep(.111,.24,pigment.g);
  vec2 cheekUV=(vec2(abs(vRest.x),vRest.y)-vec2(.106,.537))/vec2(.038,.027);
  vec2 bridgeUV=(vRest.xy-vec2(0.,.575))/vec2(.062,.017);
  float blush=(.77*exp(-dot(cheekUV,cheekUV))+.50*exp(-dot(bridgeUV,bridgeUV)))
             *step(.11,vRest.z)*peach;
  // Reference swatches converted to linear by Three. Preserve value variation
  // from the actual color texture at the fringe, the cuffs and along the feet.
  vec3 cream=mix(shadowTint,tipTint,smoothstep(.65,.93,pigment.r));
  vec3 color=mix(pigment,cream*clamp(pigment.r/.858,.65,1.06),.64*ivory);
  color=mix(color,skinTint*clamp(pigment.r/.91,.62,1.),.52*peach);
  color=mix(color,blushTint,blush);
  diffuseColor.rgb=color;
`

function surface(source,backReference,sideReference){
  const {map,normalMap,roughnessMap,metalnessMap,normalScale}=source
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=4
  for(const tex of [normalMap,roughnessMap,metalnessMap])tex.colorSpace=T.NoColorSpace
  const mat=new T.MeshPhysicalMaterial({map,normalMap,normalScale,roughnessMap,metalnessMap,
    roughness:1,metalness:1,clearcoat:1,clearcoatRoughness:.055,envMapIntensity:.25,toneMapped:false})
  mat.onBeforeCompile=s=>{
    Object.assign(s.uniforms,{
      backReference:{value:backReference},
      sideReference:{value:sideReference},
      shadowTint:{value:new T.Color('#EDE8DF')},tipTint:{value:new T.Color('#FFFDF8')},
      skinTint:{value:new T.Color('#F6D9C8')},blushTint:{value:new T.Color('#F08675')}
    })
    s.vertexShader='varying vec3 vRest;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvRest = position;')
    s.fragmentShader=('varying vec3 vRest;\nuniform sampler2D backReference, sideReference;\nuniform vec3 shadowTint,tipTint,skinTint,blushTint;\n'+rearMask+s.fragmentShader)
    .replace('#include <map_fragment>', '#include <map_fragment>\n'+palette+rearDetail)
    .replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=mix(roughnessFactor,.52,peach*.84);
      roughnessFactor=mix(roughnessFactor,.05,eye);
      roughnessFactor=mix(roughnessFactor,.94,region);
    `)
    .replace('#include <lights_physical_fragment>',`
      #include <lights_physical_fragment>
      material.clearcoat*=eye;
    `)
    .replace('#include <opaque_fragment>',`
      // Apply exposure only to this character, leaving the room's ACES pipeline intact.
      vec3 lit=.67*totalDiffuse+.198*diffuseColor.rgb+.32*totalSpecular;
      lit*=vec3(1.008,.99,.985);
      lit+=peach*diffuseColor.rgb*vec3(.135,.089,.066);
      ${rearLight}
      vec3 shoulder=max(lit-.79,vec3(0.));
      lit=min(lit,vec3(.79))+.21*(1.-exp(-shoulder/.21));
      vec2 pupil=eyeUV-.14*normal.xy;
      float key=1.-smoothstep(.148,.22,length(pupil-vec2(-.30,.38)));
      float fill=1.-smoothstep(.060,.116,length(pupil-vec2(.30,.19)));
      vec3 gloss=min(.16*outgoingLight,vec3(.25))+vec3(.003,.002,.002);
      gloss+=vec3(1.,.982,.93)*(key+.82*fill);
      outgoingLight=mix(lit,gloss,eye);
      #include <opaque_fragment>
    `)
  }
  return mat
}

// A single draw of tapered, subpixel fibers. No inflated copies of the surface.
// Each root uses the original vertex's bind pose, UV and four skin influences.
const vertexShader=/* glsl */ `
#include <common>
#include <skinning_pars_vertex>
uniform sampler2D albedo;
uniform float furLength, droop;
attribute vec3 rootP;
${rearMask}
varying float opacity, tip;
varying vec3 tint;
float rand(vec3 p){
  vec3 q=fract(p*vec3(451.31,373.19,417.37));
  q+=dot(q,q.yzx+19.19);
  return fract((q.x+q.y)*q.z);
}
void main(){
  vec3 base=texture2D(albedo,uv).rgb;
  float high=max(max(base.r,base.g),base.b);
  float low=min(min(base.r,base.g),base.b);
  float saturation=(high-low)/max(.001,high);
  float white=smoothstep(.53,.77,dot(base,vec3(.2126,.7152,.0722)))
           *(1.-smoothstep(.18,.30,saturation));
  float x=abs(rootP.x), y=rootP.y, z=rootP.z;
  float tail=tailZone(rootP);
  float back=backZone(rootP);
  white=max(white,tail);
  float face=length((rootP.xy-vec2(0.,.575))/vec2(.167,.137));
  // Exclude cheeks, brows, fringe over the face, horns, cuffs and soles.
  if(white<.05 || (z>.062 && face<1.04) || (y>.655 && x>.106 && z>-.025)
     || (x>.19 && y<.233) || y<.085){
    gl_Position=vec4(2.,2.,2.,1.);return;
  }
  vec3 transformed=rootP;
  vec3 objectNormal=normal;
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <skinning_vertex>
  vec3 n=normalize(normalMatrix*objectNormal);
  vec3 p=(modelViewMatrix*vec4(transformed,1.)).xyz;
  vec3 seed=rootP+vec3(float(gl_InstanceID%7)*.023);
  vec3 variation=vec3(rand(seed),rand(seed.yzx),rand(seed.zxy))-.5;
  vec3 noiseDir=normalMatrix*mat3(skinMatrix)*variation;
  vec3 scatter=noiseDir-n*dot(noiseDir,n);
  p+=scatter*.0032*tail;
  float edge=1.-smoothstep(.04,.68,abs(dot(n,normalize(-p))));
  float r=rand(rootP);
  tip=position.y;
  float len=furLength*(.27+.73*r);
  vec3 flow=n+vec3(.52*(rand(rootP.yzx)-.5),.25*(rand(rootP.zxy)-.5),0.);
  vec3 groom=vec3(rootP.x*2.6+.25*sin(77.*y+52.*rootP.x),-.86,.0);
  vec3 curl=vec3(-rootP.x*8.+.44*sin(y*104.),-.08+rootP.x*6.+.85*smoothstep(.241,.282,-z),-.52);
  vec3 strand=normalMatrix*mat3(skinMatrix)*mix(groom,curl,tail);
  flow=mix(flow,n*.78+strand+scatter*.86,back);
  len*=1.+tail*(.16+.57*variation.z);
  flow-=mat3(viewMatrix)*vec3(0.,droop*.94,0.);
  vec2 side=normalize(vec2(-flow.y,flow.x)+vec2(.0001));
  p+=tip*len*flow;
  p.xy+=side*position.x*clamp(-p.z*.00038,.00028,.001);
  float belly=1.-smoothstep(.14,.24,x);
  belly*=smoothstep(.05,.13,y)*(1.-smoothstep(.32,.40,y));
  opacity=white*mix(edge,max(edge,.19+.51*tail),back)*(.18+.33*r)*(1.-.74*belly*(1.-back));
  tint=mix(vec3(.65,.52,.39),vec3(1.,.982,.925),.65+.35*n.y);
  opacity*=1.-.58*tail;
  tint*=mix(vec3(1.),vec3(.99,.93,.85)*(.76+.34*r),tail);
  gl_Position=projectionMatrix*vec4(p,1.);
}`
const fragmentShader=/* glsl */ `
varying float opacity,tip;
varying vec3 tint;
void main(){
  gl_FragColor=vec4(tint,opacity*(1.-.62*tip));
  #include <colorspace_fragment>
}`

export function dress(model,settings,backReference,sideReference){
  const body=model.getObjectByName('SM_Char_Monster')
  if(!body?.isSkinnedMesh||!body.material.map||!body.material.normalMap||
     !body.material.roughnessMap||!body.material.metalnessMap)throw Error('缺少角色骨架或 PBR 貼圖')
  const map=body.material.map
  body.material=surface(body.material,backReference,sideReference)
  body.castShadow=true
  body.receiveShadow=true
  body.frustumCulled=false
  const g=new T.InstancedBufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute([-1,0,0,1,0,0,0,1,0],3))
  const src=body.geometry
  const tailRoots=groomTail(src)
  // Sample matching attribute rows for one layer. Never clone the 2M triangle mesh.
  const stride=Math.max(1,Math.ceil(src.attributes.position.count/220000))
  const regular=Math.ceil(src.attributes.position.count/stride)
  g.instanceCount=regular+tailRoots.length*2
  for(const name of ['position','normal','uv','skinIndex','skinWeight']){
    const a=src.getAttribute(name)
    const sampled=new a.array.constructor(g.instanceCount*a.itemSize)
    for(let i=0;i<g.instanceCount;i++){
      const row=i<regular?i*stride:tailRoots[Math.floor((i-regular)/2)]
      for(let j=0;j<a.itemSize;j++)sampled[i*a.itemSize+j]=a.array[row*a.itemSize+j]
    }
    g.setAttribute(name==='position'?'rootP':name,new T.InstancedBufferAttribute(sampled,a.itemSize,a.normalized))
  }
  const fibers=new T.SkinnedMesh(g,new T.ShaderMaterial({
    vertexShader,fragmentShader,uniforms:{albedo:{value:map},...settings},
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,toneMapped:false
  }))
  fibers.name='MicroFuzz'
  fibers.bind(body.skeleton,body.bindMatrix)
  fibers.boundingSphere=new T.Sphere(new T.Vector3(0,.4,0),.58)
  fibers.frustumCulled=false
  fibers.renderOrder=1
  body.add(fibers)
  return [fibers]
}
