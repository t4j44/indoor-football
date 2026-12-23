// The arena, ray traced analytically in one pass: no 3D library, no models, no textures except the painted sign.
export const VERT = `#version 300 es
in vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;

export const FRAG = `#version 300 es
precision highp float;
out vec4 o;
uniform vec2 R,O;          // canvas size, view offset
uniform vec3 B,ST,SB,AM;   // ball position, sky top, sky bottom, ambient
uniform float L,F,N,V;     // floodlights, focal length, net bulge, ball visibility
uniform mat3 M;            // ball rotation
uniform sampler2D S;       // painted sign
const float W=7.,D=13.,H=6.2,G=9.5,r=.11;
const vec3 pink=vec3(.86,.07,.40),gold=vec3(1.,.66,.05),blue=vec3(.02,.42,.58),cream=vec3(.97,.96,.92);

float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+1.),f.x),f.y);}
float ln(float d,float w){float a=fwidth(d);return 1.-smoothstep(w,w+a+.002,abs(d));}
vec3 sky(float y){return mix(SB,ST,clamp(y*.28,0.,1.));}

// Rickshaw-panel border running round the hall
vec3 band(vec2 p){
  vec2 q=vec2(fract(p.x*.8)-.5,(p.y-.55)/.55);
  float a=fwidth(p.x*.8)*1.5+.01;
  float d=abs(q.x)*2.+abs(q.y);
  vec3 c=blue;
  c=mix(c,pink,smoothstep(.92+a,.92-a,d));
  c=mix(c,gold,smoothstep(.62+a,.62-a,d));
  c=mix(c,cream,smoothstep(.26+a,.26-a,d));
  float e=length(vec2(abs(q.x)-.5,q.y)*vec2(1.6,1.));
  c=mix(c,gold,smoothstep(.34+a,.34-a,e));
  c=mix(c,cream,step(.86,abs(q.y)));
  return c;}

vec3 wall(vec2 p,float dist){
  vec3 lit=AM*.95+L*vec3(.85,.82,.72)*(1.-.05*dist);
  if(p.y<1.1)return band(p)*lit;
  if(p.y<3.9){                       // open side, sky behind a net
    vec3 c=sky(p.y);
    c=mix(c,c*.35,smoothstep(2.1,1.1,p.y)*.7);
    vec2 g=abs(fract(p*4.)-.5);
    float w=fwidth(p.x*4.)+fwidth(p.y*4.);
    float n=smoothstep(.44-w,.5,max(g.x,g.y))*clamp(1.2-w,0.,1.);
    c=mix(c,vec3(.03,.10,.08),n*.55);
    float post=step(abs(fract(p.x/3.5+.5)-.5)*3.5,.07);
    return mix(c,vec3(.05,.16,.13)*(lit+.3),post);
  }
  float rib=.85+.15*sin(p.x*18.)*clamp(1.-fwidth(p.x*18.)*.4,0.,1.);
  return vec3(.035,.13,.105)*rib*(lit+.35);}

vec3 roofC(vec2 p){
  vec3 c=vec3(.02,.075,.06)*(AM+.5+L*.5);
  float t=abs(fract(p.y/2.6)-.5)*2.6;
  c=mix(c,vec3(.05,.15,.12)*(AM+.5),smoothstep(.12,.06,t));
  vec2 q=vec2(abs(p.x)-2.6,(fract(p.y/2.6+.5)-.5)*2.6);
  vec2 d=abs(q)-vec2(.75,.17);
  float e=length(max(d,0.));
  c+=L*vec3(1.,.95,.82)*(exp(-e*3.2)*.42+smoothstep(.04,0.,e)*1.6);
  c+=(1.-L)*vec3(.5)*smoothstep(.04,0.,e)*AM*.5;
  return c;}

vec3 turf(vec2 p,float dist){
  float s=smoothstep(-.06,.06,sin(p.y*2.4));
  vec3 c=mix(vec3(.030,.235,.115),vec3(.052,.315,.145),s);
  float near=exp(-dist*.55);
  float g=ns(p*vec2(260.,90.))*.6+ns(p*vec2(90.,40.))*.4;
  c*=1.+(g-.5)*1.5*near+(ns(p*7.)-.5)*.16;
  float l=0.;
  l=max(l,ln(p.y-G,.05));
  l=max(l,ln(length(p-vec2(0.,G))-4.2,.045)*step(p.y,G));
  l=max(l,ln(abs(p.x)-6.2,.05)*step(p.y,G+.05));
  l=max(l,1.-smoothstep(.08,.1,length(p-vec2(0.,G-4.2))));
  l=max(l,ln(length(p-vec2(0.,.85))-1.7,.028));
  c=mix(c,vec3(.80,.86,.80),l*.85*(1.-near*.35*g));
  vec3 q=B-vec3(p.x,0.,p.y);float d2=dot(q,q);
  float ao=clamp(q.y*r*r/(d2*sqrt(d2))*1.5,0.,1.);
  vec2 sh=p-B.xz-vec2(.07,.10)*(B.y/r);
  ao=max(ao,(1.-smoothstep(r*.5,r*2.6,length(sh)))*.55*clamp(1.4-B.y,0.,1.));
  c*=1.-ao*V*.92;
  float pool=.55+.45*exp(-pow(abs(abs(p.x)-2.6)*.35,2.));
  return c*(AM*1.25+L*vec3(1.6,1.55,1.35)*pool);}

vec3 room(vec3 c,vec3 d){
  float ty=d.y>0.?(H-c.y)/d.y:-c.y/min(d.y,-1e-4);
  float tx=W/max(abs(d.x),1e-4);
  float tz=d.z>0.?(D-c.z)/max(d.z,1e-4):(-6.-c.z)/d.z;
  float t=min(ty,min(tx,tz));vec3 p=c+d*t;
  if(t==ty)return d.y>0.?roofC(p.xz):turf(p.xz,t);
  if(t==tx)return wall(p.zy,t);
  return wall(p.xy,t);}

vec4 ball(vec3 n){
  vec3 q=abs(M*n);const float f=1.618034,g=.618034;
  const float k5=1./(1.902113*2.32744),k6=1./(1.732051*2.26728);
  float a=0.,b=0.,id=0.,v;
  #define T(e,i) v=e;if(v>a){b=a;a=v;id=i;}else if(v>b)b=v;
  T(dot(q,vec3(0,1,f))*k5,1.)T(dot(q,vec3(f,0,1))*k5,2.)T(dot(q,vec3(1,f,0))*k5,3.)
  T(dot(q,vec3(0,-1,f))*k5,1.)T(dot(q,vec3(f,0,-1))*k5,2.)T(dot(q,vec3(-1,f,0))*k5,3.)
  T((q.x+q.y+q.z)*k6,0.)T(dot(q,vec3(g,0,f))*k6,0.)T(dot(q,vec3(f,g,0))*k6,0.)T(dot(q,vec3(0,f,g))*k6,0.)
  T(dot(q,vec3(-g,0,f))*k6,0.)T(dot(q,vec3(f,-g,0))*k6,0.)T(dot(q,vec3(0,f,-g))*k6,0.)
  T((-q.x+q.y+q.z)*k6,0.)T((q.x-q.y+q.z)*k6,0.)T((q.x+q.y-q.z)*k6,0.)
  float s=a-b;vec3 c=id<.5?cream:id<1.5?pink:id<2.5?gold:blue;
  float w=fwidth(s);
  c*=mix(.22,1.,smoothstep(.002,.006+w,s));
  return vec4(c,smoothstep(0.,.03,s));}

void main(){
  vec2 p=(gl_FragCoord.xy-.5*R)/R.y-O;
  vec3 c=vec3(0.,.28,0.),d=normalize(vec3(p,F));
  vec3 col=room(c,d);

  float t=(D-.05-c.z)/d.z;vec3 q=c+d*t;               // painted sign
  vec2 s=(q.xy-vec2(0.,3.55))/vec2(5.6,1.4);
  if(max(abs(s.x),abs(s.y))<.5)col=texture(S,s*vec2(1,-1)+.5).rgb*(AM*.9+L*.95+.12);

  t=(G+1.1-c.z)/d.z;q=c+d*t;                         // net
  float in1=step(abs(q.x),1.62)*step(q.y,1.95)*step(0.,q.y);
  vec2 nq=q.xy;nq+=(nq-B.xy)*exp(-dot(nq-B.xy,nq-B.xy)*3.)*N*.5;
  vec2 g=abs(fract(nq*7.)-.5);float w=fwidth(q.x*7.);
  col=mix(col,vec3(.8)*(AM+L*.8),in1*smoothstep(.40-w,.5,max(g.x,g.y))*.55);
  t=(G-c.z)/d.z;q=c+d*t;                             // goal frame
  float fr=abs(max(abs(q.x)-1.5,q.y-2.));fr=q.y>0.&&q.y<2.1&&abs(q.x)<1.6?fr:9.;
  float e=fwidth(q.x);
  col=mix(col,vec3(1.)*(AM+L)*(1.-fr*7.),1.-smoothstep(.055,.055+e,fr));

  vec3 oc=c-B;float b=dot(oc,d),k=dot(oc,oc)-r*r,ds=b*b-k;
  float edge=sqrt(max(k-b*b+r*r,0.));                // distance from ray to ball centre
  float px=1.5/R.y/F*max(-b,.1);
  float cov=(1.-smoothstep(r-px,r,edge))*V*step(b,0.);
  if(cov>0.){
    vec3 hp=c+d*(-b-sqrt(max(ds,0.))),n=normalize(hp-B);
    vec4 m=ball(n);
    vec3 key=normalize(vec3(-.45,.85,-.35));
    float up=n.y*.5+.5;
    vec3 li=AM*(.35+.75*up)+L*vec3(1.05,1.,.88)*(max(dot(n,key),0.)*.85+.12)+mix(ST,SB,.5)*.18*up;
    li+=vec3(.03,.22,.10)*(1.-up)*(AM+L)*.7;
    li*=mix(.35,1.,smoothstep(-1.,-.25,n.y+(B.y-r)*4.));
    vec3 a=m.rgb*li*(.86+.14*m.a);
    vec3 rf=reflect(d,n);float fz=.035+.5*pow(1.-max(dot(-d,n),0.),5.);
    rf.y=abs(rf.y);
    vec2 rp=rf.xz/max(rf.y,.2);                       // soft reflection of the two rows of lights
    a+=(AM*.5+L*vec3(1.,.95,.82)*exp(-pow((abs(rp.x)-.42)*4.,2.))*(.6+.4*cos(rp.y*7.)))*fz*1.3+pow(max(dot(rf,key),0.),60.)*(.18+L*.35);
    col=mix(col,a,cov);
  }
  col*=1.-.32*dot(p+O,p+O);
  col=col/(1.+col*.32)*1.18;                          // soft shoulder
  col=pow(col,vec3(.80));
  o=vec4(col+(h2(gl_FragCoord.xy)-.5)/255.,1.);
}`;
