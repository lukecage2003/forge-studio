const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./layers-DpDij1Yk.js","./rolldown-runtime-XKyaHtl9.js","./media-Cnv-zEI0.js","./db-C3U2xf83.js","./util-CKledL1l.js","./rest-CsDCz_oE.js","./loudness-KhczuiKz.js","./jobs-RYOqn8Jn.js","./preload-helper-DclECHGd.js","./upscale-Dw9En6p0.js","./aiLibs-d7Qac9OR.js","./hardware-Cf3RLF2_.js","./hfModel-BbZGjzjj.js","./types-63HBWSin.js","./modelWait-Dvuw5AGF.js","./lama-B14d-uFE.js","./rng-C47nUYN6.js","./alivePrep-CWu58WCR.js","./alive-Bk37bOzM.js","./figure-1ETMLRCk.js","./findThing-CEIdbIF-.js","./corrections-BFy2_g8B.js","./identity-C8u352pK.js","./cases-6kcnTtHz.js","./comicCamera-CMkpvDVJ.js","./tokens-lXDI8pBP.js","./shades-Bep6yMh6.js","./lexicon-DWCnGCQw.js","./lang-B08EUhn4.js","./speech-DlGHC0kl.js","./classify-JN2-MFvz.js","./panelAI-CCMOZ-qD.js","./effects-CL449kXd.js","./beats-CF-s-9GP.js","./store-Cxr5Bmki.js","./react-KPuNr9iS.js","./schema-BiUdubRT.js","./comicInfo-DvSYMu5-.js","./timeline-DCBkUOsi.js","./scene3d-DsnXKY3U.js","./planet-Xh9J3gO5.js","./pageFaces-CvoGlK1H.js","./mediaLibrary-CmLIS7Iu.js","./bridge-fr-en-DnX8xuCf.js","./french-CCf1-_Rv.js","./faces-BqHMUbB6.js","./deep-QjTy_dLf.js","./brand-QCMiBGHI.js","./paddleOcr-BxKkSegx.js","./viz-C7FKP1kz.js","./align-CKlUoY6r.js","./sourceHints-DYRto1Ft.js","./taste-4k687FD1.js","./sfxPack-i252fe8X.js","./understand-Bk_vbGXb.js","./embed-H9Btglj_.js","./clip-D2lUBzmW.js","./google-DerlMCvL.js","./wav-BVTU0Tyy.js","./http-CZf9WzbO.js","./types-IZOo8rIl.js","./config-BjGn2QWT.js","./orchestrator-BIVA0c6k.js","./models-BwMiYEpf.js","./pc-CPDngmkS.js","./pcApp-DwAZ5eP7.js","./webllm-CRL4Z1mW.js","./wllama-Bp7Hrop1.js","./eyePictures-0kPqkHEW.js","./lessons-C3v1UdvN.js","./trust-C32QSqQs.js","./storyboard-DU059GFq.js","./drawnFaces-CqATTW56.js"])))=>i.map(i=>d[i]);
import{n as e}from"./rolldown-runtime-XKyaHtl9.js";import{n as t}from"./db-C3U2xf83.js";import{t as n}from"./alive-Bk37bOzM.js";import{u as r,v as i}from"./media-Cnv-zEI0.js";import{t as a}from"./rng-C47nUYN6.js";import{t as o}from"./upscale-Dw9En6p0.js";import{t as s}from"./preload-helper-DclECHGd.js";var c=`#version 300 es
// A panel that comes alive (engine/alive). Three layers cut in the drawing: the scenery, the figure, and what floats
// (hair, cape). Pixels are moved, lit and shaded; nothing is drawn that the artist did not draw.
precision highp float;
in vec2 v; out vec4 o;
uniform sampler2D back, under, loose, map, glow, gobo;
uniform vec2 size;   // of the panel, its short side = 1
uniform float t, reach, wind, sway, rays, bloom, eye, lit, front, burst, rise, dust, seed, thrown;
uniform vec2 cam, sun;
uniform vec4 crop;   // the part of the panel the frame shows
uniform vec3 warm, eyeTint, shade;
uniform vec4 eyes[4];

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
// the edges of the panel stay where they are drawn
float rim(vec2 uv) { vec2 m = smoothstep(vec2(0.0), vec2(0.075), min(uv, 1.0 - uv)); return m.x * m.y; }
float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

// where the figure comes from: it breathes, leans a little on its feet, and what is near moves more than what is far
vec2 body(vec2 uv) {
  vec2 r = uv * size - vec2(size.x * 0.5, size.y * 1.12);
  float a = sway * (0.0052 * sin(t * 0.93 + seed) + 0.0021 * sin(t * 2.17 + seed * 2.0)), high = clamp(1.0 - uv.y, 0.0, 1.0);
  vec2 off = a * vec2(-r.y, r.x) + vec2(0.0, -0.0042 * sway * sin(t * 1.42 + seed)) * (0.35 + 0.65 * high);
  float r1 = rim(uv); off *= r1; vec2 move = cam * r1, q = uv - off / size;
  for (int i = 0; i < 3; i++) q = uv - (off + move * (texture(map, q).r - 0.42)) / size;
  return q;
}
// hair and cloth: a wave that leaves the root and grows as it goes to the tip, each lock a little late on the other
vec2 floats(vec2 uv) {
  float gust = 0.72 + 0.5 * noise(vec2(t * 0.55 + seed, 3.7));
  vec2 q = uv;
  for (int i = 0; i < 3; i++) {
    vec4 m = texture(map, q);
    // the whole lock swings: next to nothing at the root, all of it at the tip
    float s = m.g, f = s * sqrt(s), ph = 6.2832 * (t * 0.37 - s * 0.34) + 1.3 * noise(q * size * 1.2 + seed);
    vec2 n = m.ba * 2.0 - 1.0;
    q = uv - (n * (sin(ph) + 0.22 * f * sin(ph * 2.13 + 1.3)) + vec2(n.y, -n.x) * 0.25 * cos(ph * 0.6)) * wind * reach * f * gust * rim(uv) / size;
  }
  return q;
}
float solid(vec2 uv) { return max(texture(under, uv).a, texture(loose, uv).a); }

void main() {
  vec2 uv = mix(crop.xy, crop.zw, v), qb = body(uv);
  vec2 far = (uv - 0.5) * 0.976 + 0.5 + cam * 0.55 / size;
  vec3 c = texture(back, far).rgb;
  vec4 u = texture(under, qb), h = texture(loose, floats(qb));
  c = mix(c, u.rgb, u.a); c = mix(c, h.rgb, h.a);
  float fig = max(u.a, h.a), z = texture(map, qb).r, inkless = lum(c);

  // a light that comes up on the figure, with the shadow of someone in it: it follows the volume of the face
  if (lit > 0.001) {
    vec2 e = vec2(0.012) / size;
    vec2 g = vec2(texture(map, qb + vec2(e.x, 0)).r - texture(map, qb - vec2(e.x, 0)).r, texture(map, qb + vec2(0, e.y)).r - texture(map, qb - vec2(0, e.y)).r);
    float ndl = clamp(dot(normalize(vec3(-g * 3.0, 0.32)), normalize(vec3(0.55, 0.45, 0.7))), 0.0, 1.0);
    vec2 s = ((uv * size - shade.xy) + (z - 0.5) * vec2(0.10, 0.16)) / shade.z + 0.5;
    float in_ = step(0.0, s.x) * step(s.x, 1.0) * step(0.0, s.y), who = thrown * in_ * texture(gobo, vec2(s.x, min(s.y, 1.0))).r;
    float come = smoothstep(front - 0.1, front + 0.26, uv.y), near = mix(0.16, 1.0, fig) * smoothstep(0.12, 0.62, z);
    float ink = smoothstep(0.03, 0.2, texture(glow, qb).a), L = lit * come * near * ink * (1.0 - who) * mix(0.35, 1.25, ndl); // the blacks of the artist are shadow: they stay black
    c *= mix(vec3(1.0), vec3(0.36, 0.34, 0.4), lit * come * near * who * 0.96);
    // strong light: the colours go pale, the ink itself is veiled
    c = c * (1.0 + 0.5 * L) + warm * L * 0.09; c = mix(c, vec3(1.0, 0.93, 0.85) * (0.6 + 0.45 * lum(c)), clamp(L * 0.36, 0.0, 0.5));
  }
  // light behind the figure: its rays are cut by the outline, and shimmer slowly
  if (rays > 0.001) {
    float sum = 0.0, w = 1.0, all = 0.0, j = hash(uv * 913.0) * 0.8;
    for (int i = 0; i < 26; i++) {
      vec2 q = mix(uv, sun, (float(i) + j) / 26.0 * 0.94);
      float out_ = 1.0 - step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
      sum += w * max(out_, (1.0 - solid(q)) * smoothstep(0.5, 0.95, lum(texture(back, q).rgb))); all += w; w *= 0.965;
    }
    vec2 d = (uv - sun) * size; float a = atan(d.y, d.x), beam = 0.35 + 0.95 * noise(vec2(a * 11.0, t * 0.32 + seed)) * noise(vec2(a * 27.0, 9.0 - t * 0.21));
    vec3 r = warm * (sum / all) * beam * rays * exp(-length(d) * 0.55);
    c = 1.0 - (1.0 - min(c, 1.0)) * (1.0 - clamp(r, 0.0, 1.0));
  }
  // what shines in the drawing spreads a little, and never quite the same
  vec3 gl = texture(glow, mix(far, qb, fig)).rgb;
  c += gl * bloom * (0.82 + 0.18 * sin(t * 3.1 + seed) * sin(t * 1.27)) * (1.0 - 0.5 * min(c, 1.0));
  // the eyes light up
  if (eye > 0.001) for (int i = 0; i < 4; i++) {
    if (eyes[i].z <= 0.0) continue;
    vec2 d = (qb - eyes[i].xy) * size / eyes[i].zw; float r = length(d), flick = 0.93 + 0.07 * sin(t * 23.0 + float(i));
    // the light comes out of the white of the eye, floods the face, and leaves the lines of the pen
    float pen = smoothstep(0.1, 0.42, inkless), core = exp(-r * r * 0.95) * pen, halo = exp(-r * 0.9), veil = 0.34 * exp(-r * 0.2), streak = 0.22 * exp(-abs(d.y) * 3.4) * exp(-abs(d.x) * 0.32), k = eye * flick;
    // the white of the eye turns to light: gold, almost white where it is strongest
    c = mix(min(c, 1.0), eyeTint + (1.0 - eyeTint) * core * core * 0.35, min(1.0, 1.25 * core) * k);
    // around it the same light, deeper: adding a plain yellow on skin would turn it green
    vec3 e = eyeTint * vec3(1.0, 0.7, 0.42) * ((halo * 1.05 + veil * 1.2) * (0.34 + 0.66 * pen) + streak) * (1.0 - 0.8 * core);
    c = 1.0 - (1.0 - c) * (1.0 - clamp(e * k, 0.0, 1.0));
  }
  // dust in the light, out of focus
  if (dust > 0.001) for (int k = 0; k < 2; k++) {
    float f = 7.0 + 6.0 * float(k); vec2 p = uv * size * f + vec2(t * 0.10 * (1.0 + float(k)), t * -0.16) + seed * 3.0, i = floor(p), g = fract(p) - 0.5;
    float r = hash(i + float(k) * 17.0); vec2 at = vec2(hash(i + 3.1), hash(i + 7.7)) * 0.6 - 0.3;
    c += warm * dust * step(0.72, r) * smoothstep(0.075 + 0.05 * r, 0.0, length(g - at)) * (0.35 + 0.65 * sin(t * 1.7 + r * 40.0) * sin(t * 1.7 + r * 40.0));
  }
  // what burns goes to white, never to a flat yellow
  vec3 past = max(c - 1.0, 0.0); c = min(c, 1.0) + dot(past, vec3(0.3333)) * 0.55;
  // out of the dark, the brightest first; and into the light
  if (rise < 1.0) c = max(c - (1.0 - rise) * 0.55, 0.0) * smoothstep(0.0, 1.0, rise * 1.15);
  if (burst > 0.0) { float b = clamp(burst * 1.25 - 0.25 * length((uv - sun) * size) * (1.0 - burst), 0.0, 1.0); c = mix(c * (1.0 + 2.6 * b), vec3(1.0, 0.99, 0.95), smoothstep(0.08, 0.92, b)); }
  o = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`,l=`#version 300 es
in vec2 p; out vec2 v; void main(){ v = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5); gl_Position = vec4(p, 0.0, 1.0); }`,u=[`back`,`under`,`loose`,`map`,`glow`,`gobo`],d=null,f=null,p=!1,m=new Map,h=new Map,g=new Map;function _(){if(p)return null;if(d&&!d.isContextLost())return d;h.clear(),g.clear(),m.clear(),d=document.createElement(`canvas`).getContext(`webgl2`,{preserveDrawingBuffer:!0,premultipliedAlpha:!1,antialias:!1});let e=d;if(!e)return p=!0,null;let t=(t,n)=>{let r=e.createShader(t);if(e.shaderSource(r,n),e.compileShader(r),!e.getShaderParameter(r,e.COMPILE_STATUS))throw Error(e.getShaderInfoLog(r)??`shader`);return r};try{if(f=e.createProgram(),e.attachShader(f,t(e.VERTEX_SHADER,l)),e.attachShader(f,t(e.FRAGMENT_SHADER,c)),e.bindAttribLocation(f,0,`p`),e.linkProgram(f),!e.getProgramParameter(f,e.LINK_STATUS))throw Error(e.getProgramInfoLog(f)??`link`)}catch(e){return console.warn(`Case vivante indisponible :`,e.message),p=!0,d=null,null}return e.bindBuffer(e.ARRAY_BUFFER,e.createBuffer()),e.bufferData(e.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),e.STATIC_DRAW),e.enableVertexAttribArray(0),e.vertexAttribPointer(0,2,e.FLOAT,!1,0,0),e}var v=(e,t)=>(m.has(t)||m.set(t,e.getUniformLocation(f,t)),m.get(t));function y(e,t){let n=e.createTexture();e.bindTexture(e.TEXTURE_2D,n),e.texImage2D(e.TEXTURE_2D,0,e.RGBA,t.width,t.height,0,e.RGBA,e.UNSIGNED_BYTE,t.data);for(let[t,n]of[[e.TEXTURE_MIN_FILTER,e.LINEAR],[e.TEXTURE_MAG_FILTER,e.LINEAR],[e.TEXTURE_WRAP_S,e.CLAMP_TO_EDGE],[e.TEXTURE_WRAP_T,e.CLAMP_TO_EDGE]])e.texParameteri(e.TEXTURE_2D,t,n);return n}var b={width:1,height:1,data:new Uint8ClampedArray(4)};function x(e,t,n,r,i=[0,0,1,1]){let a=_();if(!a)return null;let o=a.canvas;(o.width!==n||o.height!==r)&&(o.width=n,o.height=r);let s=h.get(e);s?h.delete(e):s=[e.back,e.under,e.loose,e.map,e.glow].map(e=>y(a,e)),h.set(e,s);for(let[e,t]of h){if(h.size<=3)break;t.forEach(e=>a.deleteTexture(e)),h.delete(e)}let c=t.gobo??b,l=g.get(c);l||(g.size>6&&(g.forEach(e=>a.deleteTexture(e)),g.clear()),l=y(a,c),g.set(c,l)),a.useProgram(f),a.viewport(0,0,n,r),[...s,l].forEach((e,t)=>{a.activeTexture(a.TEXTURE0+t),a.bindTexture(a.TEXTURE_2D,e),a.uniform1i(v(a,u[t]),t)});let d=Math.min(e.w,e.h),p=(e,t)=>a.uniform1f(v(a,e),t);a.uniform2f(v(a,`size`),e.w/d,e.h/d),a.uniform2f(v(a,`cam`),t.cam[0],t.cam[1]),a.uniform2f(v(a,`sun`),e.sun.x,e.sun.y),a.uniform4fv(v(a,`crop`),i),a.uniform3fv(v(a,`warm`),e.warm),a.uniform3fv(v(a,`eyeTint`),t.eyeTint),a.uniform3fv(v(a,`shade`),t.shade);let m=new Float32Array(16);return e.eyes.slice(0,4).forEach((e,t)=>m.set([e.x,e.y,e.rx,e.ry],t*4)),a.uniform4fv(v(a,`eyes`),m),p(`t`,t.t),p(`reach`,e.reach),p(`wind`,t.wind),p(`sway`,t.sway),p(`rays`,t.rays),p(`bloom`,t.bloom),p(`eye`,t.eye),p(`lit`,t.lit),p(`front`,t.front),p(`burst`,t.burst),p(`rise`,t.rise),p(`dust`,t.dust),p(`seed`,t.seed),p(`thrown`,+!!t.gobo),a.drawArrays(a.TRIANGLE_STRIP,0,4),o}var S=e({aliveFor:()=>M,drawAlive:()=>U,ensureAlive:()=>N}),C=new Set,w=new Map,T=new Map,E=new Map,D=e=>[e.x,e.y,e.w,e.h].map(Math.round).join(`:`),O=e=>e.stage?.moment?.alive??{},k=(e,t)=>`${e.fine??e.mediaId}:${D(t.rect)}${O(t).taps?.length?`:`+a(JSON.stringify(O(t).taps)):``}`,A=(e,t)=>e.pages.find(e=>e.id===t.pageId),j=(e,t)=>{let n=e.shots[e.shots.findIndex(e=>e.id===t.id)+1];return O(t).light!==void 0&&n?.stage?.moment?.kind===`vit`&&n.pageId?n:null};function M(e,t){let n=A(e,t),r=n&&w.get(k(n,t)),i=j(e,t),a=i&&k(A(e,i),i);return!r||typeof r!=`object`||a&&!E.has(a)?null:{A:r,who:a&&E.get(a)||null}}async function N(e,t,n){let i=j(e,t),a=async t=>{let i=A(e,t),a=i&&r(i.mediaId);if(!i||!a)return;let o=k(i,t),s=w.get(o);if(typeof s==`object`&&(w.delete(o),w.set(o,s),O(t).eyes===void 0||C.has(o)))return;if(T.has(o)){if(await T.get(o),O(t).eyes===void 0||C.has(o))return}else if(s===`none`)return;let c=B(e,t,i,a,o,n).catch(e=>{console.warn(`Case vivante :`,e.message),w.set(o,`none`),E.set(o,null)}).finally(()=>T.delete(o));return T.set(o,c),c};i&&!E.has(k(A(e,i),i))&&await a(i),await a(t)}var P=e=>e&&Uint8Array.from(e,e=>Math.round(e*255)),F=e=>e&&Float32Array.from(e,e=>e/255),I=(e,t=`image/webp`,n=.95)=>e?new Promise(r=>e.toBlob(r,t,n)):null;async function L(e,t,n){if(!e)return null;let r=await createImageBitmap(e),i=document.createElement(`canvas`);return i.width=t,i.height=n,i.getContext(`2d`,{willReadFrequently:!0}).drawImage(r,0,0,t,n),r.close(),i}var R=6,z=1500;async function B(e,n,r,a,c,l){typeof w.get(c)!=`object`&&w.set(c,`pending`);let u=n.rect,{img:d,k:f}=o(r,a),p=Math.min(1,z/Math.max(u.w*f,u.h*f)),m=document.createElement(`canvas`);m.width=Math.max(16,Math.round(u.w*f*p)),m.height=Math.max(16,Math.round(u.h*f*p));let h=m.getContext(`2d`,{willReadFrequently:!0});h.imageSmoothingQuality=`high`,h.drawImage(d,u.x*f,u.y*f,u.w*f,u.h*f,0,0,m.width,m.height);let g=e=>({x:(e.x-u.x)/u.w,y:(e.y-u.y)/u.h,w:e.w/u.w,h:e.h/u.h}),_=e=>e.x+e.w/2>u.x&&e.x+e.w/2<u.x+u.w&&e.y+e.h/2>u.y&&e.y+e.h/2<u.y+u.h,v=(e,t)=>t.w*t.h-e.w*e.h,y=[...r.letters??[],...n.balloons??[]].filter(_).map(g),{depthMap:b}=await s(async()=>{let{depthMap:e}=await import(`./layers-DpDij1Yk.js`).then(e=>e.i);return{depthMap:e}},__vite__mapDeps([0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16]),import.meta.url),x=await s(()=>import(`./alivePrep-CWu58WCR.js`),__vite__mapDeps([17,18,19,8,15,10,11,1,12,7,14]),import.meta.url),S=await b(e,n,l).catch(()=>null),T=`alive:`+c,D=await t.get(`media`,T).catch(()=>void 0),k,{boxesOf:A,canFind:j}=await s(async()=>{let{boxesOf:e,canFind:t}=await import(`./findThing-CEIdbIF-.js`);return{boxesOf:e,canFind:t}},__vite__mapDeps([20,10,11,1,12,21,7,14,22,13,23,24,25,26,4,16,27,28,29,8,30,31,32,33,2,3,5,6,34,35,36,37,38,39,40,41,42,43,44,9,45,0,15,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70,71]),import.meta.url),M=j(navigator.deviceMemory),N=O(n).eyes!==void 0,B=!1,V=async e=>M?A(await I(m,`image/jpeg`,.92),e,l).catch(()=>(B=!0,[])):[];if(D?.v===1)k={figure:F(D.figure),hair:F(D.hair),cloth:F(D.cloth),back:await L(D.back,m.width,m.height),bare:await L(D.bare,m.width,m.height)};else{let i=(r.faces?.length?r.faces:await(await s(async()=>{let{drawnFaces:e}=await import(`./drawnFaces-CqATTW56.js`);return{drawnFaces:e}},__vite__mapDeps([72,10,11,1,12,7,14]),import.meta.url)).drawnFaces(a.img,a.width,a.height).catch(()=>[])).filter(_).sort(v),o=i[0]?g(i[0]):null,l=(r.bodies??[]).filter(_).sort(v)[0],d=o&&x.hairOf(await V(`hair`),o),f=(O(n).taps??[]).map(e=>({x:(e.x-u.x)/u.w,y:(e.y-u.y)/u.h})).filter(e=>e.x>0&&e.y>0&&e.x<1&&e.y<1);k=await x.findAlive({key:c,art:m,face:o,body:l?g(l):null,hair:d,eyes:[],letters:y,taps:f,depth:S,redraw:e.look?.parallaxFill!==`blur`}),D={v:1,figure:P(k.figure),hair:P(k.hair),cloth:P(k.cloth),back:await I(k.back),bare:await I(k.bare),eyes:null,face:o},B||t.put(`media`,T,D).catch(()=>void 0)}N&&!D.eyes&&(D={...D,eyes:D.face?x.eyesOf(await V(`eyes`),D.face):[]},B||t.put(`media`,T,D).catch(()=>void 0)),D.eyes&&C.add(c);let H=x.assembleAlive({art:m,face:D.face,eyes:D.eyes??[],letters:y,depth:S},k);E.set(c,H.shape),w.set(c,H);let U=[...w].filter(([,e])=>typeof e==`object`);for(let[e]of U.slice(0,Math.max(0,U.length-R)))w.delete(e);i()}function V(){let e=document.createElement(`canvas`),t=e.getContext(`2d`,{willReadFrequently:!0});e.width=e.height=192,t.filter=`blur(2.5px)`,t.fillStyle=`#fff`,t.beginPath(),t.ellipse(94,42,19,25,.05,0,7),t.fill(),t.beginPath(),t.moveTo(82,58),t.bezierCurveTo(83,78,78,82,58,88),t.bezierCurveTo(38,94,32,108,28,132),t.lineTo(18,200),t.lineTo(46,200),t.lineTo(52,150),t.lineTo(56,200),t.lineTo(138,200),t.lineTo(139,148),t.lineTo(148,200),t.lineTo(178,200),t.bezierCurveTo(172,160,166,128,160,112),t.bezierCurveTo(154,94,142,91,128,87),t.bezierCurveTo(110,82,106,76,107,58),t.closePath(),t.fill();let n=t.getImageData(0,0,e.width,e.height);for(let e=0;e<n.data.length;e+=4)n.data[e]=n.data[e+3],n.data[e+3]=255;return n}var H=null;function U(e,t,{A:r,who:i},o,s,c){let l=t.rect,u=Math.max(0,(s.x-l.x)/l.w),d=Math.max(0,(s.y-l.y)/l.h),f=Math.min(1,(s.x+s.w-l.x)/l.w),p=Math.min(1,(s.y+s.h-l.y)/l.h);if(f-u<.01||p-d<.01)return;let m=O(t);m.light!==void 0&&!i&&(i=H??=V());let h=Math.min(c,r.w/l.w*1.25),g=x(r,n(r,o,t.duration,{...m,seed:a(t.id)%997/997},m.light===void 0?null:i),Math.max(8,Math.round((f-u)*l.w*h)),Math.max(8,Math.round((p-d)*l.h*h)),[u,d,f,p]);g&&e.drawImage(g,l.x+u*l.w,l.y+d*l.h,(f-u)*l.w,(p-d)*l.h)}export{S as n,U as r,M as t};