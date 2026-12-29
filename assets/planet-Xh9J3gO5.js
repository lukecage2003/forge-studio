var e=`
float h31(vec3 p){ p = fract(p * vec3(.1031,.1030,.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p, int n){ float a=.5,s=0.; for(int i=0;i<9;i++){ if(i>=n) break; s+=a*vn(p); p=p*2.03+vec3(17.3,9.1,4.7); a*=.5; } return s; }
vec3 bb(float t){ return vec3(1.,.20,.025)*smoothstep(.02,.50,t)*1.25+vec3(.95,.52,.12)*smoothstep(.38,.85,t)*1.7+vec3(.5,.62,.66)*smoothstep(.80,1.35,t)*2.2; }
float ridge(vec3 p, int n){ float a=.5,s=0.; for(int i=0;i<8;i++){ if(i>=n) break; s+=a*(1.-abs(vn(p)*2.-1.)); p=p*2.07+vec3(5.2,11.3,7.9); a*=.5; } return s; }
`,t=`#version 300 es
precision highp float; precision highp int;
in vec2 uv; layout(location=0) out vec4 A; layout(location=1) out vec4 B;
uniform sampler2D land,day,high,towns; uniform float photo; uniform int kind; uniform float seed; uniform vec3 c0,c1,c2;
${e}
const float PI = 3.14159265;
float coast(vec3 p){ vec2 q = vec2(atan(p.x,p.z)/(2.*PI)+.5, asin(clamp(p.y,-1.,1.))/PI+.5); return textureLod(land, vec2(q.x, 1.-q.y), 0.).r; }
// clouds as a satellite sees them: fronts rolled up by storms (the other way south of the equator), flocks of small ones near the
// equator, a clear sky over the deserts, a veil towards the poles
vec3 roll(vec3 p, vec3 c, float r, float turn){ float d=acos(clamp(dot(p,c),-1.,1.))/r, a=turn*exp(-d*d*1.6)*sign(c.y); return p*cos(a)+cross(c,p)*sin(a)+c*dot(c,p)*(1.-cos(a)); }
float weather(vec3 p, float sea){
  vec3 w=p; float eye=0.;
  for(int i=0;i<9;i++){ float f=float(i), k=h31(vec3(f,3.,seed)), south=i%2==0?-1.:1.; bool hot=i>6; float lat=(hot?.27+.08*k:.70+.34*k)*south, lon=f*2.399+k*1.7, r=(hot?.10:.30)+.08*k; vec3 c=vec3(sin(lon)*cos(lat),sin(lat),cos(lon)*cos(lat)); float at=hot?sea:1.; w=roll(w,c,r,(hot?3.4:1.5)*at); float d=acos(clamp(dot(p,c),-1.,1.))/r; eye+=exp(-d*d*2.6)*(hot?.16:.05)*at; }
  float la=abs(asin(clamp(p.y,-1.,1.))), dryBelt=exp(-pow((la-.42)/.17,2.)), equator=exp(-pow(la/.13,2.)), front=exp(-pow((la-.92)/.22,2.));
  vec3 u=vec3(fbm(w*2.6,6),fbm(w*2.6+9.,6),fbm(w*2.6+21.,6))-.47, v=vec3(fbm(p*11.,5),fbm(p*11.+9.,5),fbm(p*11.+21.,5))-.47;
  float big=fbm(w*vec3(3.1,6.4,3.1)+u*2.8,9), wisp=fbm(w*vec3(11.,24.,11.)+u*8.+v*3.,8), puff=fbm(p*38.+v*5.,6), grain=fbm(p*90.+v*9.,5);
  float where=.575+.085*dryBelt-.045*equator-.050*front-eye, body=smoothstep(where,where+.24,big+.30*(wisp-.47)+.10*(puff-.47));
  float flock=smoothstep(.55,.74,puff)*smoothstep(.45,.62,fbm(p*5.+u+40.,5))*(1.-.6*dryBelt)*.62*(.45+.55*sea);
  return clamp(max(body*smoothstep(.22,.62,wisp)*(.52+.62*puff+.35*grain),flock*(.55+.9*grain))-.03,0.,1.);
}
void main(){
  float lo=(uv.x-.5)*2.*PI, la=(uv.y-.5)*PI; vec3 p=vec3(sin(lo)*cos(la),sin(la),cos(lo)*cos(la)), s=p+vec3(seed*3.7,seed*1.9,seed*5.3);
  vec3 col; float h=0.,cl=0.,town=0.,lava=0.,water=0.;
  // clouds: streets bent by the wind, thicker near the poles and the equator
  vec3 w=vec3(fbm(s*2.2,5),fbm(s*2.2+9.,5),fbm(s*2.2+21.,5))-.5;
  float band=.55+.45*cos(la*6.);
  // with the photographs nothing of the computed Earth is seen: it is not computed (half the time saved without a graphics card)
  bool filmed=kind==0&&photo>.5;
  if(!filmed) cl=smoothstep(.49,.76,fbm(s*vec3(2.6,4.2,2.6)+w*2.6,8)+.09*band-.02)*(.65+.35*fbm(s*22.,4)*1.6);
  float vein=ridge(s*3.1+w*1.4,6); lava=pow(smoothstep(.70,.93,vein),1.6);
  if(filmed){
    vec2 q=vec2(uv.x,1.-uv.y); vec3 d=textureLod(day,q,0.).rgb; float r=textureLod(high,q,0.).r, l=dot(d,vec3(.3,.6,.1)), on=smoothstep(.40,.60,coast(p)); water=1.-on;
    col=pow(d,vec3(2.2)); col=mix(col*vec3(.50,.78,.95)+vec3(.002,.011,.030),col*1.12,on); h=on*(.16+.95*sqrt(r)*.8+.10*l+.05*fbm(p*60.,4)); cl=weather(p,water); town=textureLod(towns,q,0.).r*1.25;
  } else if(kind==0){
    vec3 j=p+(vec3(fbm(p*22.,5),fbm(p*22.+7.,5),fbm(p*22.+13.,5))-.47)*.030; j=normalize(j);
    float g=coast(j); float on=smoothstep(.44,.56,g); water=1.-on;
    vec3 pw=p+(vec3(fbm(p*4.,5),fbm(p*4.+8.,5),fbm(p*4.+16.,5))-.5)*.5; float mt=ridge(pw*6.5+3.,8)*smoothstep(.36,.60,fbm(p*4.6+70.,5)), wet=fbm(p*3.1+31.,6); float a=abs(la)*180./PI;
    float dry=smoothstep(8.,20.,a)*(1.-smoothstep(30.,44.,a)); dry=clamp(dry*1.35-(wet-.45)*2.6,0.,1.);
    vec3 forest=mix(vec3(.035,.085,.030),vec3(.10,.16,.055),fbm(p*30.,4)), sand=mix(vec3(.42,.29,.15),vec3(.60,.46,.28),fbm(p*17.,5)), steppe=vec3(.20,.19,.095), tundra=vec3(.24,.22,.17);
    col=mix(forest,steppe,smoothstep(.44,.62,1.-wet)); col=mix(col,sand,dry); col=mix(col,tundra,smoothstep(50.,64.,a));
    float peak=smoothstep(.56,.82,mt); col=mix(col,vec3(.22,.18,.14),peak*.7);
    float ice=smoothstep(66.,75.,a+(fbm(p*9.,5)-.5)*16.); float snow=max(ice,peak*smoothstep(28.,55.,a)*.9);
    col=mix(col,vec3(.80,.85,.90),snow);
    float shelf=smoothstep(.12,.47,g); vec3 sea=mix(vec3(.004,.020,.060),vec3(.012,.070,.125),shelf*.9+fbm(p*5.,4)*.22);
    col=mix(sea,col,on); col=mix(col,vec3(.72,.80,.88),smoothstep(76.,81.,a+(fbm(p*8.,4)-.5)*10.)*water);
    h=on*(.20+.55*pow(mt,2.)+.22*fbm(p*26.,6))*(1.-.3*ice);
    float cities=pow(vn(p*95.),5.)*1.5+pow(vn(p*230.),7.)*2.6; town=on*(1.-ice)*(1.-dry*.8)*cities*smoothstep(.42,.62,fbm(p*6.5+50.,5));
    town*=.35+1.3*smoothstep(.9,.5,g);
  } else if(kind==1){
    float t=la*7.+w.x*2.4+fbm(vec3(p.x*2.,p.y*16.,p.z*2.)+seed,6)*3.2; float b=.5+.5*sin(t*1.7), b2=.5+.5*sin(t*4.1+2.);
    col=mix(c0,c1,b); col=mix(col,c2,b2*.55*fbm(s*vec3(5.,26.,5.)+w*4.,6)*1.7);
    vec3 e=normalize(vec3(.55,-.36,.75)); float d=length((p-e)*vec3(1.,1.9,1.)); float sw=sin(d*46.-atan(p.y-e.y,p.x-e.x)*2.+w.y*5.);
    col=mix(col,mix(c2,c0,.35+.3*sw),smoothstep(.30,.19,d)*.85); h=.1*b2; cl*=.10; lava*=.5;
  } else if(kind==2||kind==3){
    float mt=ridge(s*3.2+w*1.9,8), f=.55*fbm(s*3.4+w*2.2,8)+.45*fbm(s*19.,6); float cr=0.;
    for(int k=0;k<3;k++){ float z=5.+float(k)*7.; vec3 q=s*z,i=floor(q); float m=9.; for(int x=-1;x<2;x++)for(int y=-1;y<2;y++)for(int c=-1;c<2;c++){ vec3 n=i+vec3(x,y,c); vec3 o=n+.2+.6*vec3(h31(n),h31(n+3.1),h31(n+7.7)); float rr=.22+.34*h31(n+11.); m=min(m,length(q-o)/rr);} cr+=(smoothstep(.75,1.,m)*(1.-smoothstep(1.,1.35,m))*.9-(1.-smoothstep(.2,.95,m))*.8)/float(k+1); }
    if(kind==2){ h=.40+.42*f+.13*mt+.30*cr; col=mix(c0,c1,smoothstep(.30,.60,f+cr*.12)); col=mix(col,c2,smoothstep(.50,.72,fbm(s*2.3+w*2.6+40.,7)+.08*cr)*.75); cl*=.12; }
    else { float ck=pow(smoothstep(.78,.93,ridge(s*3.6+w,6)),1.5); h=.35*f+.25*mt-.3*ck; col=mix(c1,c2,smoothstep(.3,.62,f)); col=mix(col,c0,ck*.85); cl*=.35; }
  } else { float f=fbm(s*6.,8); h=.6*f+.4*(1.-lava); col=mix(c0*.35,c0,f); col=mix(col,c1,smoothstep(.5,.75,f)*.5); lava=pow(smoothstep(.60,.90,vein+.12*fbm(s*11.,4)),1.3); cl*=.18; }
  A=vec4(sqrt(clamp(col,0.,1.)),clamp(h,0.,1.)); B=vec4(clamp(cl,0.,1.),clamp(town,0.,1.),clamp(lava,0.,1.),water);
}`,n=`#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D A,B; uniform float span,px,lod,crack,gone,heat,drift,earth,own,time,tex; uniform vec3 sun,air; uniform mat3 M; uniform vec2 hit;
${e}
const float PI=3.14159265;
vec2 ll(vec3 p){ return vec2(atan(p.x,p.z)/(2.*PI)+.5, asin(clamp(p.y,-1.,1.))/PI+.5); }
void main(){
  vec2 q=(uv*2.-1.)*span; float d=length(q); vec3 L=normalize(sun);
  float aa=1.5/px; float inside=1.-smoothstep(1.-aa,1.,d);
  // the air seen past the edge, only where the sun reaches it
  float side=dot(normalize(vec3(q,.18)),L); float lit=smoothstep(-.45,.75,side);
  float halo=exp(-max(d-1.,0.)*15.)*.75+exp(-max(d-1.,0.)*4.2)*.17; float still=1.-smoothstep(0.,.42,gone); vec3 rim=air*halo*lit*still;
  float edge=smoothstep(span,span*.82,d); rim*=edge; float ra=clamp(max(rim.r,max(rim.g,rim.b)),0.,1.);
  if(inside<=0.){ o=vec4(rim,ra); return; }
  vec3 n=vec3(q,sqrt(max(0.,1.-min(1.,d*d)))); vec3 p=M*n; vec2 t=ll(p);
  vec4 a=textureLod(A,t,lod), b=textureLod(B,t,lod);
  // relief: the slope read in the height, turned back to the screen
  float e=1.6*tex*exp2(lod); float k=max(.12,sqrt(max(0.,1.-p.y*p.y)));
  float hx=textureLod(A,t+vec2(e,0.),lod).a-textureLod(A,t-vec2(e,0.),lod).a, hy=textureLod(A,t+vec2(0.,e),lod).a-textureLod(A,t-vec2(0.,e),lod).a;
  vec3 E=normalize(vec3(p.z,0.,-p.x)+1e-5), N=cross(p,E); vec3 bp=normalize(p-(E*hx/k+N*hy)*mix(1.5,.95,earth)); vec3 bn=bp*M;
  float g=dot(n,L), dif=max(0.,dot(bn,L))*smoothstep(-.06,.16,g);
  vec3 col=a.rgb*a.rgb;
  // the hit: molten ground spreads from the point touched, burnt land ahead of it, then faults, then the shock in the clouds
  vec2 hd=normalize(hit+1e-4); vec3 hp=normalize(vec3(hd,.22)); float melt=0.,burnt=0.,ring=0.; vec3 fire=vec3(0.);
  if(crack>0.){
    float ang=acos(clamp(dot(n,hp),-1.,1.)), w=crack*1.8, wob=ang+(fbm(p*3.1,5)-.47)*1.35*min(1.,w)-(a.a-.3)*.16;
    melt=1.-smoothstep(w-.30,w+.015,wob); burnt=1.-smoothstep(w,w+.36,wob);
    vec3 pw=p*8.+(vec3(vn(p*7.),vn(p*7.+5.),vn(p*7.+9.))-.5)*1.5; float seam=ridge(pw+vec3(0.,time*.05,0.),6), hotter=melt*clamp(1.22-.95*ang/(w+.30),0.,1.);
    float crust=smoothstep(.36,.62,fbm(p*6.5+vec3(3.,time*.03,0.),6)), vein=pow(smoothstep(.66,.97,seam),1.7);
    fire=bb(hotter*hotter*.78+hotter*(.10+.42*(1.-crust))+vein*melt*(.16+.62*hotter))*mix(1.,.42+.58*hotter,crust);
    float fault=pow(smoothstep(.885,.985,ridge(p*4.4+11.,6)),1.5)*(1.-smoothstep(w*.8,w+.75,wob))*(1.-melt);
    fire+=bb(.18+.62*fault)*fault;
    ring=exp(-pow((wob-w-.50)/.085,2.))*smoothstep(.05,.45,w)*(1.-smoothstep(1.2,1.8,w));
  }
  vec2 ct=t+vec2(drift,0.); float cl=textureLod(B,ct,lod).r; cl=max(cl*(1.-burnt),ring*.62); float shade=textureLod(B,ct+vec2(L.x,L.y)*.0035,lod+.5).r;
  float wat=b.a*earth; col*=1.-.50*shade*(1.-cl);
  vec3 lt=vec3(1.,.965,.90)*dif*2.55; float dusk=smoothstep(-.05,.10,g)*(1.-smoothstep(.10,.42,g)); lt*=mix(vec3(1.),vec3(1.35,.72,.42),dusk*.75*max(earth,.35));
  vec3 lum=col*(lt+vec3(.006,.009,.016));
  vec3 H=normalize(L+vec3(0.,0.,1.)); float sp=pow(max(0.,dot(n,H)),60.)*.42+pow(max(0.,dot(n,H)),12.)*.11; lum+=vec3(1.,.86,.66)*sp*wat*(1.-cl)*smoothstep(0.,.2,g);
  lum=mix(lum,vec3(.86,.90,.96)*(max(0.,g*.88+.10)*smoothstep(-.10,.14,g)*2.0+.004)*mix(vec3(1.),vec3(1.3,.74,.48),dusk*.7),cl*.90);
  float nightside=1.-smoothstep(-.16,.05,g); lum+=vec3(1.,.62,.24)*b.g*nightside*earth*(1.-cl*.7)*1.9*(1.-crack);
  // its own light: a world of lava, the ground that melts, and the fire of the hit on the land around it
  float lv=own*b.b; lum+=mix(vec3(1.,.16,.02),vec3(1.,.72,.30),smoothstep(.45,1.,lv))*lv*2.4;
  lum=lum*(1.-.80*burnt)*(1.-.85*melt)+fire*1.35;
  float hot=heat*exp(-pow(length(q-hd)*1.55,2.)*2.2); lum+=vec3(1.,.42,.12)*hot*1.9+vec3(1.,.86,.66)*hot*hot*2.2;
  lum+=(col*2.4+vec3(.05,.03,.02))*vec3(1.,.46,.18)*pow(max(0.,dot(n,hp)),2.)*heat*1.7;
  // thin air over the edge of the disc
  float fr=pow(1.-n.z,2.6); lum+=air*fr*smoothstep(-.20,.55,g)*1.05;
  // blown apart: the crust goes plate by plate from the side of the hit, the molten inside shows, then goes out
  float al=inside;
  if(gone>0.){
    vec3 z=p*4.2+(fbm(p*3.,4)-.5)*1.6, i=floor(z); float m=9.,m2=9.; vec3 id=i;
    for(int x=-1;x<2;x++)for(int y=-1;y<2;y++)for(int c=-1;c<2;c++){ vec3 u=i+vec3(x,y,c), o2=u+.15+.7*vec3(h31(u),h31(u+3.1),h31(u+7.7)); float e2=length(z-o2); if(e2<m){ m2=m; m=e2; id=u; } else m2=min(m2,e2); }
    float when=.10+.34*h31(id+19.)+.26*acos(clamp(dot(n,hp),-1.,1.))/PI*2., age=gone-when*.62, joint=1.-smoothstep(0.,.05+.30*max(0.,age+.22),m2-m), off=smoothstep(-.02,.05,age);
    lum=mix(lum,lum*.30,smoothstep(-.35,-.02,age))+bb(.35+.8*joint)*joint*smoothstep(-.34,-.05,age)*1.5;
    float ri=mix(.95,.78,gone), dd=ri*ri-d*d; vec3 inner=vec3(0.); float ia=0.;
    if(dd>0.){ vec3 ni=vec3(q,sqrt(dd))/ri, pi=M*ni; vec3 pj=pi*4.2+(vec3(vn(pi*3.3+time*.3),vn(pi*3.3+5.),vn(pi*3.3+9.-time*.3))-.5)*2.6; float sm2=ridge(pj+vec3(0.,time*.22,time*.1),6), left=1.-smoothstep(.46,.80,gone+(fbm(pi*3.4+time*.2,5)-.47)*.45); inner=bb((.40+.95*smoothstep(.52,.90,sm2))*(1.15-.55*gone)*(.55+.45*ni.z))*1.5; ia=left; }
    lum=mix(lum,inner,off); al*=mix(1.,ia,off);
  }
  lum=1.-exp(-lum*1.18); lum=pow(clamp(lum,0.,1.),vec3(1./2.15));
  o=vec4(lum*al+rim*(1.-al),max(al,ra));
}`,r=`#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform float t,aniso,seed,power;
${e}
void main(){ vec2 q=uv*2.-1.; float r=length(q); if(r>=1.){ o=vec4(0.); return; }
  vec2 f=q/max(r,1e-4); float fan=mix(1.,.16+.84*pow(abs(f.x),2.2),aniso), reach=(1.-exp(-t*2.4))*.86*power;
  float warp=fbm(vec3(q*3.4,seed+t*.2),4)-.47, puff=fbm(vec3(q*(5.5/(1.+t*.55))+warp*1.6,seed+t*.45),6), thread=ridge(vec3(f*6.+warp*1.6,seed+r*1.7-t*.9),5)*smoothstep(.04,.30,r+aniso*.2);
  float edge=max(.004,reach*fan*(.42+1.05*puff)), body=1.-smoothstep(edge*.10,edge,r), far=1.-smoothstep(edge*.55,edge*1.75,r);
  float cool=exp(-t*mix(1.75,1.05,aniso)), hollow=mix(smoothstep(-.15,.55,r/edge+.9*cool),1.,aniso), temp=(body*hollow*(.24+1.05*puff)+far*smoothstep(.70,.96,thread)*.62)*(mix(.16,.35,aniso)+.65*cool)*smoothstep(0.,.10,t);
  temp+=exp(-r*r*mix(140.,26.,min(1.,t*2.5)))*1.35*cool*power;
  // the disc of dust that runs ahead, seen almost edge on
  float rr=length(q*vec2(1.,mix(1.,4.6,aniso))), run=(1.-exp(-t*1.7))*.97; float disc=exp(-pow((rr-run)/(.012+.05*run),2.))*(.25+.95*puff)*exp(-t*2.1)*power;
  vec3 c=bb(temp)*1.1; c*=mix(vec3(1.,.42,.22),vec3(1.),smoothstep(.10,.60,temp)); c+=vec3(1.,.62,.34)*disc*.55; c*=1.-smoothstep(.72,1.,r); c=1.-exp(-c*1.2); c=pow(c,vec3(1./2.1)); o=vec4(c,max(c.r,max(c.g,c.b))); }`,i=`#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D A,B; uniform vec2 at,size; uniform float k,lod,drift,tex; uniform vec3 sun;
${e}
const float PI=3.14159265;
void main(){ vec2 m=(uv-.5)*size/k; float lo=at.x+m.x, my=at.y+m.y, la=2.*atan(exp(my))-PI*.5; vec3 p=vec3(sin(lo)*cos(la),sin(la),cos(lo)*cos(la));
  vec2 t=vec2(fract(lo/(2.*PI)+.5),la/PI+.5); vec4 a=textureLod(A,t,lod), b=textureLod(B,t,lod); float e=1.2*tex, wat=b.a;
  float fine=fbm(p*70.,6), f2=fbm(p*70.+vec3(.035,.02,-.03),6);
  float hx=textureLod(A,t+vec2(e,0.),lod).a-textureLod(A,t-vec2(e,0.),lod).a, hy=textureLod(A,t+vec2(0.,e),lod).a-textureLod(A,t-vec2(0.,e),lod).a;
  float slope=dot(vec2(hx,hy),vec2(-.72,.69))*-3.2+(fine-f2)*1.9*(1.-wat); float g=dot(p,normalize(sun)), day=smoothstep(-.10,.34,g);
  vec3 col=a.rgb*a.rgb*(.72+.56*fine)*mix(1.,.86+.28*fine,wat); float cl=textureLod(B,t+vec2(drift,0.),lod).r*(.55+.9*fbm(p*26.+9.,6)), shade=textureLod(B,t+vec2(drift-.0035,.0035),lod+.5).r;
  cl=smoothstep(.10,.95,cl); vec3 lum=col*(1.-.45*shade*(1.-cl))*max(.12,1.+slope)*2.5*vec3(1.,.965,.90)*day; lum=mix(lum,vec3(.86,.90,.96)*day*1.9,cl*.82);
  lum+=vec3(1.,.62,.24)*b.g*(1.-day)*(1.-cl*.7)*1.9+vec3(.006,.010,.020); lum=mix(lum,vec3(.10,.22,.42)*(.25+.75*day),.10);
  float cap=smoothstep(3.05,2.75,abs(my)); lum*=cap; float v=smoothstep(1.35,.35,length((uv-.5)*vec2(1.,1.05))*1.6); lum*=.45+.55*v;
  lum=1.-exp(-lum*1.18); o=vec4(pow(clamp(lum,0.,1.),vec3(1./2.15)),1.); }`,a=`#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform float seed,ratio; uniform vec3 c0,c1,c2;
${e}
void main(){ vec2 q=(uv-.5)*vec2(ratio,1.)*2.2; vec3 p=vec3(q,seed); vec3 w=vec3(fbm(p*1.3,6),fbm(p*1.3+7.,6),fbm(p*1.3+15.,6))-.5;
  float a=fbm(p*1.5+w*2.4,8), b=fbm(p*2.3+w*3.1+30.,8), lane=ridge(p*1.7+w*1.6+60.,7); float dust=smoothstep(.56,.86,lane);
  float m=smoothstep(.40,.80,a); vec3 c=c0+mix(c1,c2,smoothstep(.38,.64,b))*m*m*1.15; c+=c2*pow(smoothstep(.52,.80,a*b*2.),3.)*.7; c*=1.-.72*dust;
  float v=smoothstep(1.5,.2,length(q)); c*=.40+.60*v; c=1.-exp(-c*1.25); o=vec4(c+(h31(vec3(gl_FragCoord.xy,seed))-.5)/170.,1.); }`,o=2048,s=null,c=null,l=!1,u={},d=new Map,f=new Map,p=null;function m(){if(l||typeof document>`u`)return null;if(c&&!c.isContextLost())return c;for(let e of Object.keys(u))delete u[e];return d.clear(),p=null,s=document.createElement(`canvas`),c=s.getContext(`webgl2`,{preserveDrawingBuffer:!0,premultipliedAlpha:!0,antialias:!1,alpha:!0}),c?(c.bindBuffer(c.ARRAY_BUFFER,c.createBuffer()),c.bufferData(c.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),c.STATIC_DRAW),c.enableVertexAttribArray(0),c.vertexAttribPointer(0,2,c.FLOAT,!1,0,0),c):(l=!0,null)}function h(e,t,n){if(u[t])return u[t];let r=e.createProgram();for(let[i,a]of[[e.VERTEX_SHADER,`#version 300 es
in vec2 p; out vec2 uv; void main(){ uv = p*.5+.5; gl_Position = vec4(p,0.,1.); }`],[e.FRAGMENT_SHADER,n]]){let n=e.createShader(i);if(e.shaderSource(n,a),e.compileShader(n),!e.getShaderParameter(n,e.COMPILE_STATUS))throw Error(`${t}: ${e.getShaderInfoLog(n)}`);e.attachShader(r,n)}if(e.bindAttribLocation(r,0,`p`),e.linkProgram(r),!e.getProgramParameter(r,e.LINK_STATUS))throw Error(`${t}: ${e.getProgramInfoLog(r)}`);let i=new Map;return u[t]={p:r,at:t=>(i.has(t)||i.set(t,e.getUniformLocation(r,t)),i.get(t))}}var g=e=>{let t=/^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})/i.exec(e);return t?[parseInt(t[1],16)/255,parseInt(t[2],16)/255,parseInt(t[3],16)/255]:[.5,.5,.5]},_=e=>g(e).map(e=>e*e),v=null,y=e=>{v??=e};function b(e){if(p)return p;if(!v)return null;let t=2048,n=1024,r=document.createElement(`canvas`),i=document.createElement(`canvas`);r.width=i.width=t,r.height=i.height=n;let a=r.getContext(`2d`),o=i.getContext(`2d`);return o.fillStyle=`#fff`,v(o,t,n),a.fillStyle=`#000`,a.fillRect(0,0,t,n),a.globalAlpha=.45,a.filter=`blur(14px)`,a.drawImage(i,0,0),a.globalAlpha=1,a.filter=`blur(1.6px)`,a.drawImage(i,0,0),p=e.createTexture(),e.bindTexture(e.TEXTURE_2D,p),e.texImage2D(e.TEXTURE_2D,0,e.RGBA,e.RGBA,e.UNSIGNED_BYTE,r),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,e.LINEAR),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MAG_FILTER,e.LINEAR),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_S,e.REPEAT),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_T,e.CLAMP_TO_EDGE),p}var x=[`jour`,`relief`,`villes`],S=null,C=null,w=!1,T=()=>C??=Promise.all(x.map(async e=>{let t=await fetch(`./terre/${e}.webp`);if(!t.ok)throw Error(`terre/${e}.webp : ${t.status}`);return createImageBitmap(await t.blob(),{premultiplyAlpha:`none`,colorSpaceConversion:`none`})})).then(e=>{S=e},e=>{console.warn(`[forge] photos de la Terre indisponibles`,e),C=null}).finally(()=>{w=!0}),E=()=>w,D=()=>S&&!(navigator.deviceMemory<=4)?4096:o,O=e=>e===`terre`?D():o/2,k=[`terre`,`gazeuse`,`roche`,`glace`,`lave`];function A(e,n){let r=n.kind===`terre`?`terre|${S?`photo`:`calcul`}`:`${n.kind}|${n.seed}|${n.tint.join()}`,i=d.get(r);if(i)return d.delete(r),d.set(r,i),i;let a=n.kind===`terre`?b(e):null;if(n.kind===`terre`&&!a)return null;let o=h(e,`bake`,t),s=O(n.kind),c=s/2,l=()=>{let t=e.createTexture();return e.bindTexture(e.TEXTURE_2D,t),e.texStorage2D(e.TEXTURE_2D,Math.floor(Math.log2(s))+1,e.RGBA8,s,c),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,e.LINEAR_MIPMAP_LINEAR),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MAG_FILTER,e.LINEAR),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_S,e.REPEAT),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_T,e.CLAMP_TO_EDGE),t},u=l(),f=l(),p=e.createFramebuffer();e.bindFramebuffer(e.FRAMEBUFFER,p),e.framebufferTexture2D(e.FRAMEBUFFER,e.COLOR_ATTACHMENT0,e.TEXTURE_2D,u,0),e.framebufferTexture2D(e.FRAMEBUFFER,e.COLOR_ATTACHMENT1,e.TEXTURE_2D,f,0),e.drawBuffers([e.COLOR_ATTACHMENT0,e.COLOR_ATTACHMENT1]),e.viewport(0,0,s,c),e.disable(e.BLEND),e.useProgram(o.p),e.activeTexture(e.TEXTURE0),e.bindTexture(e.TEXTURE_2D,a),e.uniform1i(o.at(`land`),0);let m=n.kind===`terre`&&S?S.map((t,n)=>{let r=e.createTexture();return e.activeTexture(e.TEXTURE1+n),e.bindTexture(e.TEXTURE_2D,r),e.texImage2D(e.TEXTURE_2D,0,n?e.R8:e.RGB8,n?e.RED:e.RGB,e.UNSIGNED_BYTE,t),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,e.LINEAR),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MAG_FILTER,e.LINEAR),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_S,e.REPEAT),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_T,e.CLAMP_TO_EDGE),r}):[];for(let t=m.length;t<3;t++)e.activeTexture(e.TEXTURE1+t),e.bindTexture(e.TEXTURE_2D,null);[`day`,`high`,`towns`].forEach((t,n)=>e.uniform1i(o.at(t),n+1)),e.uniform1f(o.at(`photo`),+!!m.length),e.uniform1i(o.at(`kind`),k.indexOf(n.kind)),e.uniform1f(o.at(`seed`),n.seed%97/7),[`c0`,`c1`,`c2`].forEach((t,r)=>e.uniform3f(o.at(t),..._(n.tint[r]))),e.drawArrays(e.TRIANGLES,0,6),e.bindFramebuffer(e.FRAMEBUFFER,null),e.deleteFramebuffer(p),m.forEach(t=>e.deleteTexture(t)),e.activeTexture(e.TEXTURE0);for(let t of[u,f])e.bindTexture(e.TEXTURE_2D,t),e.generateMipmap(e.TEXTURE_2D);let g={a:u,b:f};if(d.set(r,g),d.size>18){let t=d.keys().next().value,n=d.get(t);e.deleteTexture(n.a),e.deleteTexture(n.b),d.delete(t)}return g}var j=(e,t)=>A(e,t),M=1.5;function N(e,t,r){if(r.r<1)return!0;let i=m();if(!i||!s)return!1;try{let a=A(i,t);if(!a)return!1;let c=Math.min(2048,Math.max(16,Math.ceil(r.r*M*2))),l=r.r*M;(s.width!==c||s.height!==c)&&(s.width=c,s.height=c);let u=h(i,`light`,n);i.viewport(0,0,c,c),i.disable(i.BLEND),i.clearColor(0,0,0,0),i.clear(i.COLOR_BUFFER_BIT),i.useProgram(u.p),i.activeTexture(i.TEXTURE0),i.bindTexture(i.TEXTURE_2D,a.a),i.activeTexture(i.TEXTURE1),i.bindTexture(i.TEXTURE_2D,a.b),i.uniform1i(u.at(`A`),0),i.uniform1i(u.at(`B`),1);let d=O(t.kind);i.uniform1f(u.at(`span`),M),i.uniform1f(u.at(`px`),c/M/2),i.uniform1f(u.at(`lod`),Math.max(0,Math.log2(d/(Math.PI*2*(c/M/2)))+.15)),i.uniform1f(u.at(`crack`),r.crack??0),i.uniform1f(u.at(`gone`),r.gone??0),i.uniform1f(u.at(`heat`),r.heat??0),i.uniform1f(u.at(`drift`),(r.drift??0)/360),i.uniform1f(u.at(`time`),r.time??0),i.uniform1f(u.at(`tex`),t.kind===`terre`?1/d:1/o),i.uniform1f(u.at(`earth`),+(t.kind===`terre`)),i.uniform1f(u.at(`own`),+(t.kind===`lave`)),i.uniform3f(u.at(`sun`),...r.sun),i.uniform3f(u.at(`air`),..._(r.air??`#6fb2ff`)),i.uniform2f(u.at(`hit`),...r.hit??[1,0]);let f=r.lat*Math.PI/180,p=r.lon*Math.PI/180,m=Math.cos(f),g=Math.sin(f),v=Math.cos(p),y=Math.sin(p);return i.uniformMatrix3fv(u.at(`M`),!1,[v,0,-y,-g*y,m,-g*v,m*y,g,m*v]),i.drawArrays(i.TRIANGLES,0,6),e.save(),r.alpha!=null&&(e.globalAlpha*=r.alpha),e.drawImage(s,r.x-l,r.y-l,l*2,l*2),e.restore(),!0}catch(e){return console.warn(`[forge] planètes 3D indisponibles`,e),l=!0,!1}}function P(e,t){if(t.t<=0||t.power<=0)return;let n=m();if(n&&s)try{let i=Math.min(1100,Math.max(16,Math.ceil(t.r)));(s.width!==i||s.height!==i)&&(s.width=i,s.height=i);let a=h(n,`blast`,r);n.viewport(0,0,i,i),n.disable(n.BLEND),n.clearColor(0,0,0,0),n.clear(n.COLOR_BUFFER_BIT),n.useProgram(a.p),n.uniform1f(a.at(`t`),t.t),n.uniform1f(a.at(`aniso`),t.aniso),n.uniform1f(a.at(`power`),t.power),n.uniform1f(a.at(`seed`),t.seed%991/17),n.drawArrays(n.TRIANGLES,0,6),e.save(),e.globalCompositeOperation=`screen`,e.globalAlpha*=t.alpha??1,e.translate(t.x,t.y),e.rotate(t.angle),e.drawImage(s,-t.r,-t.r,t.r*2,t.r*2),e.restore()}catch(e){console.warn(`[forge] souffle indisponible`,e),l=!0}}function F(e,t,n,r){let a=m();if(!a||!s)return!1;try{let o=A(a,{kind:`terre`,seed:1,tint:[`#000000`,`#000000`,`#000000`]});if(!o)return!1;(s.width!==t||s.height!==n)&&(s.width=t,s.height=n);let c=h(a,`plate`,i),l=Math.PI/180;return a.viewport(0,0,t,n),a.disable(a.BLEND),a.useProgram(c.p),a.activeTexture(a.TEXTURE0),a.bindTexture(a.TEXTURE_2D,o.a),a.activeTexture(a.TEXTURE1),a.bindTexture(a.TEXTURE_2D,o.b),a.uniform1i(c.at(`A`),0),a.uniform1i(c.at(`B`),1),a.uniform2f(c.at(`at`),r.lon*l,r.my),a.uniform2f(c.at(`size`),t,n),a.uniform1f(c.at(`k`),r.k),a.uniform1f(c.at(`lod`),Math.max(0,Math.log2(D()/(2*Math.PI*r.k)))),a.uniform1f(c.at(`tex`),1/D()),a.uniform1f(c.at(`drift`),(r.drift??0)/360),a.uniform3f(c.at(`sun`),Math.sin(r.sunLon*l)*Math.cos(r.sunLat*l),Math.sin(r.sunLat*l),Math.cos(r.sunLon*l)*Math.cos(r.sunLat*l)),a.drawArrays(a.TRIANGLES,0,6),e.drawImage(s,0,0,t,n),!0}catch(e){return console.warn(`[forge] carte satellite indisponible`,e),l=!0,!1}}function I(e,t,n,r){let i=`${e}x${t}|${n}|${r.join()}`,o=f.get(i);if(o)return o;let c=m();if(!c||!s)return null;try{let o=Math.round(e/2),l=Math.round(t/2);s.width=o,s.height=l;let u=h(c,`sky`,a);c.viewport(0,0,o,l),c.disable(c.BLEND),c.useProgram(u.p),c.uniform1f(u.at(`seed`),n%991/13),c.uniform1f(u.at(`ratio`),e/t),[`c0`,`c1`,`c2`].forEach((e,t)=>c.uniform3f(u.at(e),..._(r[t]))),c.drawArrays(c.TRIANGLES,0,6);let d=document.createElement(`canvas`);return d.width=o,d.height=l,d.getContext(`2d`).drawImage(s,0,0),f.set(i,d),f.size>8&&f.delete(f.keys().next().value),d}catch(e){return console.warn(`[forge] ciel indisponible`,e),l=!0,null}}export{N as a,j as c,y as d,F as i,I as l,m as n,E as o,P as r,T as s,e as t,h as u};