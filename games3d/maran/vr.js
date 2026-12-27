// MARAN: VR-läget (WebXR). Ligger i samma sida och meny som resten. Huvudet är blicken; reglerna och sparfilen är desamma.
'use strict';
const VR={ses:null,ref:null,gir:0,lage:'start',txt:0,txtT:0,txtY:0,vant:0,prev:false,hand:false,finns:false,
 vis(t,s,o){this.txtT=s;B.text(t,o)},
 puls(s,ms){for(const i of this.ses?.inputSources||[])i.gamepad?.hapticActuators?.[0]?.pulse?.(s,ms)},
 // kvaternion -> höger, fram, upp i spelets koordinater (x höger, y framåt, z upp), med sängens riktning som nolla
 rot(q){const{x,y,z,w}=q,R=[1-2*(y*y+z*z),2*(x*y+z*w),2*(x*z-y*w)],U=[2*(x*y-z*w),1-2*(x*x+z*z),2*(y*z+x*w)],F=[-2*(x*z+y*w),-2*(y*z-x*w),-(1-2*(x*x+y*y))],c=Math.cos(this.gir),s=Math.sin(this.gir),k=v=>{const a=v[0],b=-v[2];return[a*c-b*s,a*s+b*c,v[1]]},f=k(F);return{m:new Float32Array([...k(R),...f,...k(U)]),f}},
 nolla(q){this.gir=0;const f=this.rot(q).f;this.gir=Math.atan2(f[0],f[1])},
 steg(dt,f){let a=this.hand,b=false;for(const i of this.ses?.inputSources||[]){const g=i.gamepad;if(!g)continue;a||=!!g.buttons[0]?.pressed;b||=!!(g.buttons[1]?.pressed||g.buttons[4]?.pressed||g.buttons[5]?.pressed)}
  const tryck=a&&!this.prev;this.prev=a;this.vant+=dt;this.txtT-=dt;this.txt+=((this.txtT>0?1:0)-this.txt)*Math.min(1,dt*4);let s=N.s;
  if(lage==='spel'){N.se(f);N.tick(dt,{dir:f,andas:a,blunda:b})}else{if(tryck&&this.vant>.8){this.vant=0;this.txtT=0;if(lage==='slut'){this.ses?.end();return s}borja()}s={...N.s,lock:lage==='meny'?0:1,exp:1.1,hall:1,hon:'',rum:'',lunga:.4,puls:62,tunnel:.1}}
  const y=Math.atan2(f[0],f[1]);this.txtY+=(y-this.txtY)*Math.min(1,dt*2.2);
  return{...s,exp:s.exp*LJ*LJUS[S.ljus],text:this.txt,tx:this.txtY,ty:lage==='spel'?-.24:-.05,korn:.012,vagg:Math.min(s.vagg,3)}},
 ritaOga(s,q,fov,oga){B.rita(s,{fov,rot:this.rot(q).m,oga,vr:true})},
 ruta(t,fr){if(!this.ses)return;A.niva();this.ses.requestAnimationFrame((a,b)=>this.ruta(a,b));const dt=Math.min(.05,(t-this.last)/1000||0);this.last=t;const p=fr.getViewerPose(this.ref);if(!p)return;if(this.gir===null)this.nolla(p.transform.orientation);
  const s=this.steg(dt,this.rot(p.transform.orientation).f);if(!this.ses)return;const gl=B.gl,L=this.ses.renderState.baseLayer;gl.bindFramebuffer(gl.FRAMEBUFFER,L.framebuffer);gl.enable(gl.SCISSOR_TEST);
  for(const v of p.views){const w=L.getViewport(v),m=v.projectionMatrix;gl.viewport(w.x,w.y,w.width,w.height);gl.scissor(w.x,w.y,w.width,w.height);this.ritaOga(s,v.transform.orientation,[(1-m[8])/m[0],(1+m[8])/m[0],(1-m[9])/m[5],(1+m[9])/m[5]],v.eye==='right'?'R':'L')}gl.disable(gl.SCISSOR_TEST)},
 async in(){A.start();A.c?.resume();let ses;try{ses=await navigator.xr.requestSession('immersive-vr',{optionalFeatures:['local']});await B.gl.makeXRCompatible();ses.updateRenderState({baseLayer:new XRWebGLLayer(ses,B.gl,{antialias:false,depth:false})});this.ref=await ses.requestReferenceSpace('local').catch(()=>ses.requestReferenceSpace('viewer'))}catch(e){ses?.end?.();$('vrinfo').textContent='Headsetet släppte inte in spelet: '+e.message;return}
  document.body.classList.add('ivr');this.ses=ses;this.gir=null;this.last=0;this.vant=0;enhet('vr');visa('meny');this.vis('Maran\nLägg dig ner, eller luta dig bakåt.\nAvtryckare: andas. Greppknapp: blunda.\n\nTryck på avtryckaren när du är redo.',1e9,{rubrik:1,stor:36});
  ses.addEventListener('selectstart',e=>{if(!e.inputSource.gamepad)this.hand=true});ses.addEventListener('selectend',()=>this.hand=false);ses.addEventListener('visibilitychange',()=>ses.visibilityState==='visible'?A.c?.resume():A.c?.suspend());
  ses.addEventListener('end',()=>{this.ses=null;document.body.classList.remove('ivr');B.gl.bindFramebuffer(B.gl.FRAMEBUFFER,null);N.liv='av';A.c?.suspend();enhet('kb');visa('meny');text();requestAnimationFrame(ruta)});ses.requestAnimationFrame((a,b)=>this.ruta(a,b))},
 // höger ögas bilder laddas bara när det finns ett headset
 async leta(){try{this.finns=!!await navigator.xr?.isSessionSupported('immersive-vr')}catch(e){}const b=$('bVR');if(!this.finns){b.style.display='none';return}b.disabled=true;await B.ladda(['R'],k=>b.textContent=`Spela i VR, laddar ${Math.round(k/B.antal*100)} %`);b.disabled=false;b.textContent='Spela i VR'}
};
