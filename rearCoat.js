import * as T from 'three'

// In the GLB rest pose, +Z is the face and the tail is centred at (0, .174, -.222).
// Bend the existing mesh, including its shadow and hair roots, before skinning.
// Fades to identity at the pelvis. The original bind matrices and animation stay intact.
export function groomTail(geometry){
  const {position:p,normal:n,tangent:t}=geometry.attributes
  const extra=[]
  const v=new T.Vector3()
  const smooth=T.MathUtils.smoothstep
  function lift(x,y,z){
    const w=smooth(-z,.158,.218)*(1-smooth(Math.abs(x),.05,.076))*(1-smooth(y,.225,.27))
    const tip=smooth(-z,.229,.288)
    const locks=.0019*Math.sin(213*x+64*y+107*z)+.0014*Math.sin(148*x-92*y-179*z)
    return w*(.008+.024*tip*tip-(.128+.27*tip*tip)*(y-.174)+locks)
  }
  const step=.0001
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    if(z>=-.158||y>=.27||Math.abs(x)>=.076)continue
    const h=lift(x,y,z)
    const dx=(lift(x+step,y,z)-h)/step
    const dy=(lift(x,y+step,z)-h)/step
    const dz=(lift(x,y,z+step)-h)/step
    p.setY(i,y+h)
    // Inverse transpose of the local lift Jacobian, for smooth shading through the bend.
    v.fromBufferAttribute(n,i)
    v.y/=1+dy
    v.x-=dx*v.y
    v.z-=dz*v.y
    v.normalize()
    n.setXYZ(i,v.x,v.y,v.z)
    if(t){
      v.fromBufferAttribute(t,i)
      v.y+=dx*v.x+dy*v.y+dz*v.z
      v.normalize()
      t.setXYZ(i,v.x,v.y,v.z)
    }
    if(z<-.182)extra.push(i)
  }
  return extra
}

// Shared by the skinned coat and the fiber pass. No camera-facing textures.
export const rearMask=/* glsl */`
  float tailZone(vec3 p){
    return smoothstep(.153,.191,-p.z)*(1.-smoothstep(.051,.071,abs(p.x)))*
           (1.-smoothstep(.222,.257,p.y));
  }
  float backZone(vec3 p){
    float side=smoothstep(.095,.187,abs(p.x))*(1.-smoothstep(.012,.093,p.z));
    return max(side,smoothstep(.0,.102,-p.z))*smoothstep(.037,.077,p.y);
  }
`

// Use the supplied image as fur detail in bind-space metres. Reject skin, sky,
// and horns. At the pom's sides the coordinates wrap around the original volume.
export const rearDetail=/* glsl */`
  float tail=tailZone(vRest);
  float back=backZone(vRest);
  float cuff=smoothstep(.185,.227,abs(vRest.x))*(1.-smoothstep(.19,.233,vRest.y));
  float protect=max(cuff,1.-smoothstep(.057,.099,vRest.y));
  protect=max(protect,smoothstep(.64,.69,vRest.y));
  float coat=back*mix(1.,smoothstep(.29,.57,pigment.b),protect);
  vec2 xy=vRest.xy;
  float arm=smoothstep(.205,.249,abs(xy.x))*(1.-smoothstep(.406,.488,xy.y));
  float flank=smoothstep(.06,.199,abs(xy.x))*(1.-arm);
  // Blend in an oblique coordinate at the shoulders instead of smearing the
  // side view lengthwise across the backs of the arms.
  float across=xy.x+sign(xy.x)*flank*(vRest.z+.14)*.26;
  vec2 photo=vec2(876.-across*2190.,2127.-xy.y*2320.);
  vec3 radius=(vRest-vec3(0.,.184,-.222))/vec3(.053,.054,.058);
  vec2 tailUV=radius.xy/(.88+.16*max(.0,-radius.z));
  vec2 pom=vec2(876.,1709.)-tailUV*vec2(114.,114.);
  vec2 imageSize=vec2(1752.,-2336.);
  vec3 rearTuft=texture2D(backReference,photo/imageSize+vec2(0.,1.)).rgb;
  vec3 tailTuft=texture2D(backReference,pom/imageSize+vec2(0.,1.)).rgb;
  float along=vRest.z+flank*(abs(xy.x)-.202)*.43;
  vec2 profile=vec2(903.+along*2160.,2130.-xy.y*2320.)/vec2(1752.,2336.);
  profile.y=1.-profile.y;
  vec3 sideTuft=texture2D(sideReference,profile).rgb;
  float sideAmount=smoothstep(-.027,.115,abs(xy.x)+vRest.z);
  sideAmount=mix(sideAmount,smoothstep(-.077,.012,vRest.z),arm);
  sideAmount=mix(sideAmount,smoothstep(.026,.054,abs(xy.x)),tail);
  sideAmount*=1.-smoothstep(.21,.33,sideTuft.r-sideTuft.b);
  vec3 tuft=mix(mix(rearTuft,tailTuft,tail),sideTuft,sideAmount);
  float value=dot(tuft,vec3(.2126,.7152,.0722));
  float fiber=1.-smoothstep(.20,.34,tuft.r-tuft.b);
  // The narrow strip between a hand and the hip is white background in the
  // reference. Fade it back to the coat, including where a walking arm lifts.
  float hip=smoothstep(.136,.196,abs(xy.x))*(1.-smoothstep(.173,.239,xy.y));
  float detail=mix(.76,clamp(value,.32,.99),fiber);
  detail=mix(detail,.69+.14*(detail-.7),hip*.78);
  float region=max(tail,coat);
  peach*=1.-region;
  vec3 fleece=mix(shadowTint,tipTint,smoothstep(.42,.94,detail))*vec3(1.086,1.,.918);
  diffuseColor.rgb=mix(diffuseColor.rgb,fleece*(.43+.61*detail),region);
`

export const rearLight=/* glsl */`
  // Retain direct shading while softening the hard edges between sculpted tufts.
  vec3 baseWool=fleece*clamp(.148+.82*detail,.28,1.);
  float neck=exp(-pow(abs(vRest.y-.448)/.036,2.));
  float under=exp(-dot((xy-vec2(.0,.144))/vec2(.068,.051),(xy-vec2(.0,.144))/vec2(.068,.051)));
  baseWool*=1.-.071*neck-.33*under*(1.-tail);
  baseWool*=1.+tail*.43*(detail-.70);
  lit=mix(lit,baseWool,region*mix(.74,.68,tail));
`
