import * as THREE from 'three';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x-a)/(b-a),0,1); return t*t*(3-2*t); };
const hash = (x, z) => { const n = Math.sin(x*127.1+z*311.7)*43758.5453; return n-Math.floor(n); };
const noise = (x, z) => {
  const ix=Math.floor(x), iz=Math.floor(z), fx=x-ix, fz=z-iz;
  const u=fx*fx*(3-2*fx), v=fz*fz*(3-2*fz);
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(hash(ix,iz),hash(ix+1,iz),u),THREE.MathUtils.lerp(hash(ix,iz+1),hash(ix+1,iz+1),u),v)*2-1;
};
const terrainHeight = (x,z) => {
  const broad=noise(x*.035,z*.035)*5 + noise(x*.09,z*.09)*1.8 + noise(x*.22,z*.22)*.45;
  const ridge=Math.pow(1-Math.abs(noise(x*.055+12,z*.055-7)),2)*7;
  const peak=Math.exp(-((x-1.5)**2+(z+25)**2)/190)*18;
  const valley=Math.exp(-((x+2)**2+(z-20)**2)/90)*-7;
  return broad+ridge+peak+valley;
};
function makeRockTexture() {
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=512;
  const ctx=canvas.getContext('2d'),image=ctx.createImageData(512,512);
  for(let i=0;i<image.data.length;i+=4){const v=92+Math.random()*92;image.data[i]=v;image.data[i+1]=v;image.data[i+2]=v;image.data[i+3]=255;}
  ctx.putImageData(image,0,0);
  for(let i=0;i<1800;i++){ctx.globalAlpha=Math.random()*.16;ctx.fillStyle=Math.random()>.5?'#e8edf0':'#111820';ctx.fillRect(Math.random()*512,Math.random()*512,1+Math.random()*5,1+Math.random()*2);}
  ctx.globalAlpha=1;
  const texture=new THREE.CanvasTexture(canvas);texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.repeat.set(5,5);texture.colorSpace=THREE.NoColorSpace;return texture;
}
function makeTerrain(segments) {
  const geometry=new THREE.PlaneGeometry(100,110,segments,segments);
  geometry.rotateX(-Math.PI/2);
  const pos=geometry.attributes.position, colors=[];
  const rock=new THREE.Color('#252d38'), snow=new THREE.Color('#aebbc5'), ice=new THREE.Color('#526779');
  const v=new THREE.Vector3();
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i), z=pos.getZ(i), y=terrainHeight(x,z);
    pos.setY(i,y);
  }
  geometry.computeVertexNormals();
  const normals=geometry.attributes.normal;
  for(let i=0;i<pos.count;i++){
    const slope=1-Math.max(0,normals.getY(i));
    const h=pos.getY(i);
    const snowMix=smooth(.5,.82,1-slope)*smooth(1.5,8,h);
    const c=rock.clone().lerp(ice,clamp(slope*.45,0,.6)).lerp(snow,snowMix*.88);
    colors.push(c.r,c.g,c.b);
  }
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  return geometry;
}
function createTrail() {
  const points=[];
  for(let i=0;i<=48;i++){
    const t=i/48, z=32-t*64, x=Math.sin(t*Math.PI*2)*7+Math.sin(t*8)*1.4;
    points.push(new THREE.Vector3(x,terrainHeight(x,z)+.18,z));
  }
  return new THREE.CatmullRomCurve3(points);
}
function makeSnow(count) {
  const positions=new Float32Array(count*3), seeds=new Float32Array(count);
  for(let i=0;i<count;i++){positions[i*3]=(Math.random()-.5)*86;positions[i*3+1]=Math.random()*34;positions[i*3+2]=(Math.random()-.5)*100;seeds[i]=Math.random()*Math.PI*2;}
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
  geometry.setAttribute('aSeed',new THREE.BufferAttribute(seeds,1));
  const material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{uTime:{value:0},uWind:{value:.7},uFocus:{value:0}},
    vertexShader:`attribute float aSeed; uniform float uTime; uniform float uWind; uniform float uFocus; varying float vAlpha;
      void main(){vec3 p=position;float t=uTime*(.55+uFocus*.2);p.x+=sin(t+aSeed)*(.35+uWind*.35)+uWind*t*.22;p.y=mod(p.y-uTime*(1.8+uFocus*1.1)+aSeed*2.0,34.0);p.z+=cos(t*.7+aSeed)*.35;vAlpha=.45+.45*sin(aSeed+uTime*.5);vec4 mv=modelViewMatrix*vec4(p,1.0);gl_PointSize=clamp((1.7+uWind)*42.0/-mv.z,1.0,5.0);gl_Position=projectionMatrix*mv;}`,
    fragmentShader:`varying float vAlpha; void main(){float d=length(gl_PointCoord-.5);float a=1.0-smoothstep(.22,.5,d);gl_FragColor=vec4(.78,.86,.94,a*vAlpha*.58);}`
  });
  return new THREE.Points(geometry,material);
}
function makeGlow(color='#f5b971') {
  const canvas=document.createElement('canvas');canvas.width=64;canvas.height=64;
  const c=canvas.getContext('2d'),g=c.createRadialGradient(32,32,1,32,32,31);
  g.addColorStop(0,color);g.addColorStop(.22,color+'aa');g.addColorStop(1,'#00000000');c.fillStyle=g;c.fillRect(0,0,64,64);
  const tex=new THREE.CanvasTexture(canvas);
  const mat=new THREE.SpriteMaterial({map:tex,color:0xffffff,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false});
  const sprite=new THREE.Sprite(mat);sprite.scale.set(3.2,3.2,1);sprite.userData.texture=tex;return sprite;
}
export function mountPeakScene(container,{progress=0,checkpoints=[],streak=0,mode='ambient',quality='lite',routeName='Мой маршрут'}={}) {
  if(!container)return ()=>{};
  let renderer,scene,camera,raf=0,disposed=false,frame=0,start=0,last=0,fpsQuality=quality,resizeObserver;
  const fallback=()=>{container.innerHTML='<div class="peak-fallback" role="img" aria-label="Ночное восхождение"><svg viewBox="0 0 900 420" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="peakSky" x2="0" y2="1"><stop stop-color="#080b12"/><stop offset="1" stop-color="#263543"/></linearGradient><radialGradient id="peakGlow"><stop stop-color="#f5b971" stop-opacity=".5"/><stop offset="1" stop-color="#f5b971" stop-opacity="0"/></radialGradient></defs><rect width="900" height="420" fill="url(#peakSky)"/><circle cx="670" cy="170" r="150" fill="url(#peakGlow)"/><path d="M0 390 180 180 265 260 460 65 590 230 700 140 900 370V420H0Z" fill="#151d27"/><path d="m460 65 48 90-48-28-35 31Z" fill="#aebbc5"/><path d="M420 420Q360 320 450 260T460 90" fill="none" stroke="#d7b17d" stroke-width="2" stroke-dasharray="5 9"/></svg></div>';};
  try{
    renderer=new THREE.WebGLRenderer({alpha:true,antialias:false,powerPreference:'low-power',preserveDrawingBuffer:true});
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,quality==='full'?1.5:1.15));
    renderer.setSize(container.clientWidth||320,container.clientHeight||260);
    renderer.outputColorSpace=THREE.SRGBColorSpace;
    renderer.toneMapping=THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure=1.05;
    container.replaceChildren(renderer.domElement);
    scene=new THREE.Scene();scene.background=new THREE.Color('#080b12');scene.fog=new THREE.FogExp2('#101923',.018);
    camera=new THREE.PerspectiveCamera(48,1,.1,180);camera.position.set(0,7,43);
    scene.add(new THREE.HemisphereLight('#b6c8d9','#10151c',1.05));
    const key=new THREE.DirectionalLight('#c8d9e8',1.1);key.position.set(-18,28,18);scene.add(key);
    const rockTexture=makeRockTexture();
    const terrain=new THREE.Mesh(makeTerrain(quality==='full'?120:72),new THREE.MeshStandardMaterial({vertexColors:true,roughness:.9,roughnessMap:rockTexture,bumpMap:rockTexture,bumpScale:.12,metalness:.08}));
    terrain.position.y=-1;scene.add(terrain);
    const trail=createTrail(), trailPts=trail.getPoints(160).slice(0,Math.max(2,Math.floor(160*clamp(progress,0,100)/100)));
    const trailGeo=new THREE.BufferGeometry().setFromPoints(trailPts);
    const trailLine=new THREE.Line(trailGeo,new THREE.LineDashedMaterial({color:'#f5b971',dashSize:.35,gapSize:.28,transparent:true,opacity:.78}));
    trailLine.computeLineDistances();scene.add(trailLine);
    const markerGroup=new THREE.Group();scene.add(markerGroup);
    const total=Math.max(1,checkpoints.length);
    checkpoints.forEach((cp,i)=>{
      const p=trail.getPointAt((i+1)/(total+1));
      const post=new THREE.Mesh(new THREE.CylinderGeometry(.045,.065,.75,6),new THREE.MeshStandardMaterial({color:'#343d46',metalness:.75,roughness:.4}));
      post.position.copy(p);post.position.y+=.34;markerGroup.add(post);
      const done=!!cp.completed, current=!done&&checkpoints.slice(0,i).every(x=>x.completed);
      const color=done?'#4cc38a':current?'#f5b971':'#39414b';
      const lamp=new THREE.Mesh(new THREE.SphereGeometry(.13,8,6),new THREE.MeshBasicMaterial({color, toneMapped:false}));
      lamp.position.copy(p);lamp.position.y+=.78;markerGroup.add(lamp);
      if(done||current){const glow=makeGlow(color);glow.position.copy(lamp.position);glow.position.y+=.1;markerGroup.add(glow);}
    });
    const beacon=new THREE.Group();beacon.position.set(1.5,terrainHeight(1.5,-25)+.5,-25);scene.add(beacon);
    const metal=new THREE.MeshStandardMaterial({color:'#303a43',metalness:.82,roughness:.36});
    const base=new THREE.Mesh(new THREE.BoxGeometry(2.8,2.2,2.3),metal);base.position.y=1.1;beacon.add(base);
    const roof=new THREE.Mesh(new THREE.ConeGeometry(2.1,.9,4),new THREE.MeshStandardMaterial({color:'#778590',metalness:.5,roughness:.55}));roof.position.y=2.65;roof.rotation.y=Math.PI/4;beacon.add(roof);
    const mast=new THREE.Mesh(new THREE.CylinderGeometry(.035,.05,5,6),metal);mast.position.set(0,5.2,0);beacon.add(mast);
    const flagGeometry=new THREE.PlaneGeometry(2.3,1.15,8,4);
    const flag=new THREE.Mesh(flagGeometry,new THREE.MeshStandardMaterial({color:'#b9c2c9',roughness:.8,side:THREE.DoubleSide}));
    flag.position.set(1.12,6.45,.02);beacon.add(flag);
    const flagPositions=flagGeometry.attributes.position;
    const flagBase=Float32Array.from(flagPositions.array);
    const lens=new THREE.Mesh(new THREE.SphereGeometry(.28,12,8),new THREE.MeshBasicMaterial({color:'#ffe7b8',toneMapped:false}));lens.position.y=3.3;beacon.add(lens);
    const halo=makeGlow('#ffe7b8');halo.position.copy(lens.position);halo.scale.set(6,6,1);beacon.add(halo);
    const beam=new THREE.Mesh(new THREE.ConeGeometry(9,28,24,1,true),new THREE.MeshBasicMaterial({color:'#e8d5b1',transparent:true,opacity:.075,side:THREE.DoubleSide,depthWrite:false,blending:THREE.AdditiveBlending}));
    beam.position.set(0,4,-10);beam.rotation.x=Math.PI/2;beacon.add(beam);
    const headlamp=new THREE.Mesh(new THREE.ConeGeometry(2.8,15,16,1,true),new THREE.MeshBasicMaterial({color:'#c8d9e8',transparent:true,opacity:.035,side:THREE.DoubleSide,depthWrite:false,blending:THREE.AdditiveBlending}));
    headlamp.position.set(0,3,8);headlamp.rotation.x=-Math.PI/2;headlamp.visible=mode==='focus';scene.add(headlamp);
    const sunrise=new THREE.Mesh(new THREE.PlaneGeometry(120,28),new THREE.MeshBasicMaterial({color:'#d99b69',transparent:true,opacity:0,depthWrite:false,side:THREE.DoubleSide}));
    sunrise.position.set(0,10,-53);scene.add(sunrise);
    let snow=makeSnow(quality==='full'?2200:850);scene.add(snow);
    const stars=new THREE.Points(new THREE.BufferGeometry(),new THREE.PointsMaterial({color:'#dce7f1',size:.12,transparent:true,opacity:.75}));
    const starPos=[];for(let i=0;i<180;i++)starPos.push((Math.random()-.5)*120,18+Math.random()*35,-50+Math.random()*90);
    stars.geometry.setAttribute('position',new THREE.Float32BufferAttribute(starPos,3));scene.add(stars);
    const resize=()=>{const w=Math.max(1,container.clientWidth),h=Math.max(1,container.clientHeight);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();};
    resizeObserver=new ResizeObserver(resize);resizeObserver.observe(container);
    const onContextLost=e=>{e.preventDefault();cancelAnimationFrame(raf);fallback();};
    renderer.domElement.addEventListener('webglcontextlost',onContextLost,false);
    const onVisibility=()=>{if(document.visibilityState==='visible'&&!disposed){last=0;start=0;frame=0;raf=requestAnimationFrame(animate);}else cancelAnimationFrame(raf);};
    document.addEventListener('visibilitychange',onVisibility);
    const skyLow=new THREE.Color('#080b12'),skyHigh=new THREE.Color('#20202a');
    const animate=now=>{
      if(disposed||document.visibilityState!=='visible')return;
      if(!start)start=now;const dt=Math.min(.05,(now-(last||now))/1000);last=now;frame++;
      if(frame===1)start=now;
      if(now-start>=2000&&fpsQuality==='full'){
        const fps=frame*1000/(now-start);
        if(fps<35){
          fpsQuality='lite';
          renderer.setPixelRatio(1);
          terrain.geometry.dispose();terrain.geometry=makeTerrain(72);
          snow.geometry.dispose();snow.material.dispose();scene.remove(snow);
          snow=makeSnow(900);scene.add(snow);
        }else fpsQuality='full-locked';
      }
      const t=now*.001,p=clamp(progress,0,100)/100;
      const targetZ=34-p*55,targetY=5+p*21;
      const preview=mode==='preview',focus=mode==='focus';
      const angle=preview?t*.055:Math.sin(t*.18)*.018;
      camera.position.x+=(Math.sin(angle)*4-camera.position.x)*.018;
      camera.position.y+=(targetY-camera.position.y)*.025;
      camera.position.z+=(targetZ-camera.position.z)*.025;
      camera.lookAt(Math.sin(t*.12)*1.5,terrainHeight(0,0)+p*7,-10-p*16);
      if(snow.material.uniforms){snow.material.uniforms.uTime.value=t;snow.material.uniforms.uWind.value=.45+Math.min(12,streak)*.09;snow.material.uniforms.uFocus.value=focus?1:0;}
      beam.rotation.y=Math.sin(t*.12)*.32;
      for(let i=0;i<flagPositions.count;i++){const x=flagBase[i*3];flagPositions.setZ(i,flagBase[i*3+2]+Math.sin(t*2.1+x*2.4)*.12*(x+1.2)/2.3);}
      flagPositions.needsUpdate=true;flagGeometry.computeVertexNormals();
      scene.fog.density=.024-p*.013;
      sunrise.material.opacity=smooth(.78,.98,p)*.13;
      scene.background.lerpColors(skyLow,skyHigh,smooth(.4,1,p));
      sunrise.material.opacity=smooth(.78,.98,p)*.13;
      scene.background.lerpColors(new THREE.Color('#080b12'),new THREE.Color('#20202a'),smooth(.4,1,p));
      renderer.render(scene,camera);
      raf=requestAnimationFrame(animate);
    };
    raf=requestAnimationFrame(animate);
    const share=()=>exportPeakPoster(renderer,routeName,progress,streak);
    container.__summitPeakShare=share;
    return ()=>{
      disposed=true;cancelAnimationFrame(raf);document.removeEventListener('visibilitychange',onVisibility);
      renderer.domElement.removeEventListener('webglcontextlost',onContextLost);
      resizeObserver?.disconnect();
      scene.traverse(o=>{o.geometry?.dispose?.();if(o.material){const ms=Array.isArray(o.material)?o.material:[o.material];ms.forEach(m=>{for(const value of Object.values(m)){if(value?.isTexture)value.dispose();}m.dispose();});}});
      renderer.dispose();renderer.forceContextLoss();container.__summitPeakShare=null;
    };
  }catch{fallback();return ()=>{};}
}
export async function exportPeakPoster(renderer,routeName,progress,streak){
  const source=renderer.domElement;
  const out=document.createElement('canvas');out.width=1080;out.height=1350;
  const ctx=out.getContext('2d');ctx.fillStyle='#090d13';ctx.fillRect(0,0,1080,1350);
  try{ctx.drawImage(source,0,0,1080,920);}catch{}
  const grad=ctx.createLinearGradient(0,820,0,1120);grad.addColorStop(0,'#090d1300');grad.addColorStop(1,'#090d13');ctx.fillStyle=grad;ctx.fillRect(0,760,1080,390);
  ctx.fillStyle='#f3f1e9';ctx.font='700 42px system-ui';ctx.fillText('SUMMITLOG',72,1010);
  ctx.font='600 54px system-ui';ctx.fillText(String(routeName||'Мой маршрут').slice(0,24),72,1090);
  ctx.font='500 34px system-ui';ctx.fillStyle='#c1c7cd';ctx.fillText('ВЫСОТА '+Math.round(progress)+'%   ·   СТРИК '+streak+' ДН.',72,1160);
  ctx.font='500 22px system-ui';ctx.fillStyle='#89939d';ctx.fillText('НОЧНОЕ ВОСХОЖДЕНИЕ',72,1250);
  const blob=await new Promise((resolve,reject)=>out.toBlob(b=>b?resolve(b):reject(Error('PNG')),'image/png'));
  const file=new File([blob],'summitlog-peak.png',{type:'image/png'});
  if(navigator.share&&navigator.canShare?.({files:[file]})){await navigator.share({files:[file],title:'Моя вершина · SummitLog'});return;}
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='summitlog-peak.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
}
