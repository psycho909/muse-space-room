import { surfaceGroups, setSurface } from './src/textures/surfaces.js'
import * as T from 'three'

// All dimensions are in metres, in the Y-up coordinates of room_baked.glb.
export const slope=new T.Vector3(.6,-.574,1)

export function daylight(scene){
  const sun=new T.DirectionalLight(0xffe3b3,3.18)
  sun.target.position.set(.215,0,-.02)
  sun.position.copy(sun.target.position).addScaledVector(slope,-6.4)
  sun.castShadow=true
  const shadow=sun.shadow
  Object.assign(shadow.camera,{left:-4.25,right:4.25,bottom:-3.2,top:4.25,near:.1,far:14})
  shadow.mapSize.set(2048,2048)
  shadow.bias=-.00015
  shadow.normalBias=.0042
  shadow.camera.updateProjectionMatrix()
  // Cache the full room before camera cutaways. Hiding a wall must not remove its shadow.
  shadow.autoUpdate=false
  shadow.needsUpdate=true
  scene.add(sun,sun.target,new T.HemisphereLight(0xe8f1ff,0xd9b693,.385))

  const lamp=new T.SpotLight(0xffba66,1.72,1.68,1.19,.79,2)
  lamp.position.set(-1.723,1.182,-2.32)
  lamp.target.position.set(-1.532,.765,-1.93)
  lamp.castShadow=true
  lamp.shadow.mapSize.set(512,512)
  Object.assign(lamp.shadow.camera,{near:.025,far:1.55})
  lamp.shadow.bias=-.00032
  lamp.shadow.normalBias=.002
  lamp.shadow.autoUpdate=false
  lamp.shadow.needsUpdate=true
  scene.add(lamp,lamp.target)
  const spill=new T.PointLight(0xffba66,.165,1.25,2)
  spill.position.copy(lamp.position)
  scene.add(spill)
  // Cool diffuse window fill, wood bounce and one large soft frontal fill.
  const sky=new T.PointLight(0xfff2d8,1.83,5.4,2)
  sky.position.set(-1.26,1.97,-2.55)
  const fill=new T.DirectionalLight(0xfff1e6,.38)
  fill.position.set(2,3.1,2.9)
  scene.add(sky,fill)
  return sun
}

// A single parallax-corrected room probe. Capture when all walls are still visible,
// before applying reflective glazing or hiding objects between the eye and hero.
export function captureRoom(renderer,scene){
  const target=new T.WebGLCubeRenderTarget(256,{type:T.HalfFloatType})
  const cam=new T.CubeCamera(.03,18,target)
  cam.position.set(0,1.025,0)
  cam.update(renderer,scene)
  const pmrem=new T.PMREMGenerator(renderer)
  const probe=pmrem.fromCubemap(target.texture)
  target.dispose()
  pmrem.dispose()
  return probe.texture
}

const projectedProbe=T.ShaderChunk.envmap_physical_pars_fragment.replace(
  'reflectVec = inverseTransformDirection( reflectVec, viewMatrix );',`
    reflectVec = inverseTransformDirection( reflectVec, viewMatrix );
    vec3 wall=mix(vec3(-2.98,0.,-2.98),vec3(2.98,3.4,2.98),step(vec3(0.),reflectVec));
    vec3 dist=(wall-clamp(vRoom,vec3(-2.97,.01,-2.97),vec3(2.97,3.39,2.97))) /
              (reflectVec+vec3(.00001));
    float t=max(.0,min(dist.x,min(dist.y,dist.z)));
    reflectVec=normalize(vRoom+reflectVec*t-vec3(0.,1.025,0.));
`)

// Wider, rotated disc for the sun. The lamp keeps Three's smaller PCFSoft kernel.
const softSun=T.ShaderChunk.shadowmap_pars_fragment.replace(
  '#elif defined( SHADOWMAP_TYPE_PCF_SOFT )',`
  #elif defined( SHADOWMAP_TYPE_PCF_SOFT )
    if(shadowMapSize.x>1500.){
      float vis=0.;
      vec2 rd=vec2(.989,.148);
      float width=mix(1.7,4.7,smoothstep(-2.85,-.3,vRoom.z));
      for(int j=0;j<16;j++){
        vec2 delta=rd*sqrt((float(j)+.5)/16.)*width/shadowMapSize;
        vis+=texture2DCompare(shadowMap,shadowCoord.xy+delta,shadowCoord.z);
        rd=mat2(-.73737,.67549,-.67549,-.73737)*rd;
      }
      return mix(1.,vis/16.,shadowIntensity);
    }`)

const contact=`
  float softFoot(vec2 p, vec2 r){
    vec2 d=p/r;
    return exp(-dot(d,d));
  }
  float occlusion(vec2 p){
    vec2 edge=3.-abs(p);
    float seam=exp(-max(0.,min(edge.x,edge.y))*8.);
    float corner=exp(-length(edge)*1.85);
    float ao=.34*seam+.48*corner;
    ao+=.43*softFoot(p-vec2(-1.405,-2.316),vec2(1.01,.57));
    ao+=.44*softFoot(p-vec2(-1.392,-1.576),vec2(.365,.316));
    ao+=.57*softFoot(p-vec2(1.371,-2.58),vec2(.76,.39));
    ao+=.49*softFoot(p-vec2(2.22,-1.37),vec2(.63,.53));
    ao+=.62*softFoot(p-vec2(2.442,-2.434),vec2(.34));
    ao+=.60*softFoot(p-vec2(-1.738,2.37),vec2(1.12,.56));
    ao+=.54*softFoot(p-vec2(1.72,2.51),vec2(.80,.42));
    ao+=.49*exp(-abs(length(p)-1.399)*29.);
    vec2 leg=abs(p-vec2(-1.405,-2.316))-vec2(.798,.279);
    ao+=.7*softFoot(leg,vec2(.085,.068));
    vec2 stool=abs(mat2(.974,-.228,.228,.974)*(p-vec2(-1.392,-1.576)))-vec2(.187,.17);
    ao+=.77*softFoot(stool,vec2(.058,.046));
    return clamp(ao,0.,.88);
  }
`

function pbr(src,params){
  const m=new T.MeshPhysicalMaterial()
  T.MeshStandardMaterial.prototype.copy.call(m,src)
  m.defines.PHYSICAL=''
  m.setValues(params)
  m.shadowSide=T.DoubleSide
  m.metalness=0
  return m
}

export function furnish(mesh,key,library){
  const src=mesh.material
  const type=src.name.slice('Surface_'.length)
  const floor=type==='Oak'
  const curtain=type==='Cloth'&&key==='North'
  const daylight=type==='Bright', bulb=type==='Glow'
  mesh.castShadow=mesh.receiveShadow=!(daylight||bulb)
  function surface(id){
    const m=pbr(src,{roughness:.48})
    if(bulb)Object.assign(m,{emissive:new T.Color(0xffba66),emissiveIntensity:5.8})
    if(id){
      setSurface(m,id,type,library)
      m.name='Surface_'+id
    }
    m.customProgramCacheKey=()=>['surface-v2',floor,key==='Rug',curtain,daylight,bulb,id==='leaf'].join('-')
    m.onBeforeCompile=s=>{
      s.vertexShader='varying vec3 vRoom;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
        vRoom=(modelMatrix*vec4(position,1.)).xyz;
      `)
      s.fragmentShader='varying vec3 vRoom;\n'+(floor?contact:'')+s.fragmentShader
      s.fragmentShader=s.fragmentShader.replace('#include <shadowmap_pars_fragment>',softSun)
      .replace('#include <envmap_physical_pars_fragment>',projectedProbe)
      .replace('#include <opaque_fragment>',`
        vec2 d=abs(vRoom.xz);
        float falloff=clamp(1.-.22*pow(length(d)*.25,2.),.66,1.);
        float edge=1.-.17*exp(-6.*max(.0,3.-min(d.x,d.y)));
        outgoingLight*=falloff*edge;
        outgoingLight+=.45*reflectedLight.directDiffuse;
        // Warm, localized bounce below the shade and at the window-facing chair.
        vec3 toBulb=vec3(-1.723,1.182,-2.32)-vRoom;
        float pool=exp(-dot(toBulb,toBulb)*2.3);
        outgoingLight+=pool*diffuseColor.rgb*vec3(.52,.19,.048);
        outgoingLight+=.16*reflectedLight.indirectSpecular;
        outgoingLight+=diffuseColor.rgb*vec3(.072,.044,.026);
        ${id==='leaf'?`
          // Thin leaf transmission from the same window, strongest on the shaded underside.
          vec3 windowDir=normalize(vec3(-1.26,1.97,-2.55)-vRoom);
          float backlit=max(0.,-dot(normal,mat3(viewMatrix)*windowDir));
          outgoingLight+=diffuseColor.rgb*vec3(.23,.28,.07)*backlit;
        `:''}
        ${floor?'outgoingLight*=1.-occlusion(vRoom.xz)*vec3(.87,.95,1.);':''}
        ${key==='Rug'?`
          float hem=smoothstep(1.35,1.406,length(vRoom.xz));
          outgoingLight*=1.-.29*hem;
        `:''}
        ${curtain?`
          float weave=.5+.5*sin(61.*vRoom.x+2.3*vRoom.y);
          outgoingLight+=vec3(1.,.41,.11)*(.083+.115*weave)*smoothstep(.44,1.35,vRoom.y);
        `:''}
        ${daylight?'outgoingLight=diffuseColor.rgb*4.25+vec3(.068,.079,.105);':''}
      #include <opaque_fragment>
        ${daylight||bulb?'gl_FragColor.a=0.;':''}
      `)
    }
    return m
  }
  if(key==='Rug'){
    // Thicken only the bevelled outer binding. Feet still land at 12 mm.
    const p=mesh.geometry.attributes.position
    for(let i=0;i<p.count;i++){
      const r=Math.hypot(p.getX(i),p.getZ(i))
      p.setY(i,p.getY(i)+.014*T.MathUtils.smoothstep(r,1.29,1.35)*(1-T.MathUtils.smoothstep(r,1.35,1.403)))
    }
    p.needsUpdate=true
    mesh.geometry.computeVertexNormals()
  }
  const materials=surfaceGroups(mesh,library).map(surface)
  mesh.material=materials.length===1?materials[0]:materials
}

// Only optical front covers are added. The artwork, frames and clock are in the GLB.
export function glazing(root,groups){
  const glass=new T.MeshPhysicalMaterial({color:0x16171b,roughness:.05,clearcoat:1,clearcoatRoughness:.05,
    transparent:true,opacity:.185,blending:T.AdditiveBlending,depthWrite:false,envMapIntensity:2.35})
  glass.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 V=normalize(vViewPosition);
      vec3 R=inverseTransformDirection(reflect(-V,normal),viewMatrix);
      // Broad softbox reflected by the satin glass, moving with the eye.
      float glint=exp(-pow(abs(R.x+.41*R.y-.13)*10.,2.));
      outgoingLight+=vec3(.42,.38,.32)*glint;
      #include <opaque_fragment>
    `)
  }
  glass.customProgramCacheKey=()=>'gallery-glass'
  const covers=[]
  function add(group,g,x,y,z){
    const pane=new T.Mesh(g,glass)
    pane.position.set(x,y,z)
    pane.name='Glazing_'+group
    groups.get(group).push(pane)
    covers.push(pane)
    root.add(pane)
  }
  for(const [x,y,z,w,h] of [[.13,1.483,-2.824,.678,.79],[.658,1.963,-2.852,.307,.338],[.646,1.051,-2.852,.28,.311]]){
    add('North',new T.PlaneGeometry(w-.047,h-.047),x,y,z)
  }
  add('Library',new T.CircleGeometry(.17,48),1.371,1.681,-2.392)
  return covers
}
