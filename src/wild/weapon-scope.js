import * as T from 'three'

// Draw the inside of the eyepiece over the zoomed world image only after
// the eye has moved onto the optical axis. There is no hip-fire reticle.
export function fieldScope(scene){
  const uniforms={aspect:{value:1},eye:{value:0}}
  const lens=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,depthTest:false,
    vertexShader:`varying vec2 lensCoord;
      void main(){
        lensCoord=position.xy;
        gl_Position=vec4(position.xy,0.,1.);
      }`,
    fragmentShader:`varying vec2 lensCoord;
      uniform float aspect,eye;
      void main(){
        vec2 p=lensCoord*vec2(aspect,1.)/min(aspect,1.);
        float r=length(p),px=fwidth(p.x);
        float radius=mix(.117,.928,eye);
        float vignette=smoothstep(radius-.108,radius+.003,r);
        float mask=smoothstep(radius-.016,radius,r);
        float barrel=1.-smoothstep(.003,.017,abs(r-radius-.017));
        vec3 black=vec3(.0022,.0027,.0033);
        vec3 col=black+vec3(.017,.019,.022)*barrel*(.69-.49*p.y);
        vec2 q=abs(p);
        float s=min(q.x,q.y),m=max(q.x,q.y);
        float w=mix(.00118,.0033,smoothstep(.38,.392,m));
        float hair=1.-smoothstep(w-px*.34,w+px*.66,s);
        float stepDist=abs(mod(m+.035,.07)-.035);
        float mark=1.-smoothstep(.0057-px*.5,.0057+px*.5,length(vec2(stepDist,s)));
        float dash=1.-smoothstep(.0011-px*.6,.0011+px*.6,max(stepDist,s-.015));
        float reticle=max(hair,max(mark,dash)*step(.05,m)*step(m,.358));
        float ruby=1.-smoothstep(.0025,.0048,r);
        col=mix(col,vec3(.66,.018,.006),ruby);
        float alpha=max(max(mask,.93*vignette),max(reticle,ruby))*eye;
        gl_FragColor=vec4(col,alpha);
      }`
  }))
  lens.name='Scout optical reticle'
  lens.frustumCulled=false;lens.renderOrder=5000
  scene.add(lens)
  return (amount,aspect)=>{
    const enter=T.MathUtils.smoothstep(amount,.54,.93)
    lens.visible=enter>0
    uniforms.eye.value=enter;uniforms.aspect.value=aspect
    return amount>.777
  }
}
