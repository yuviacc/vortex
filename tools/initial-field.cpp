#include <cmath>
#include <cstdio>
#include <algorithm>
#include <vector>
#include <cstdlib>
using namespace std;
const double pi=3.141592653589793;
float sat(float a){return max(0.f,min(1.f,a));}
float bell(float x, float y, float rx,float ry) {return expf(-x*x/rx/rx-y*y/ry/ry);}
struct Vec {float x,y;
  Vec operator*(float k)const{return{x*k,y*k};}
  Vec operator+(Vec a)const{return{x+a.x,y+a.y};}
};
float speck(float x,float y) {return sinf(x+1.05*cosf(y*1.48))*cosf(y+.72*sinf(x*.94));}
float ink(float x,float y) {
  float u=x+0.04*speck(x*8,y*13)+.012*speck(35*x,29*y);
  float v=y+.065*sin(7*x)+.028*speck(12*x,14*y)+.01*speck(x*32,30*y);
  float d=0;
  d+=.83*bell(u-.78,v-.24,.48,.115);
  d+=.94*bell(u-.78,v-.74,.50,.12);
  d+=.82*bell(u-1.26,v-.56,.25,.11);
  d+=.67*bell(u-.16,v-.62,.26,.065);
  d+=.55*bell(u-1.14,v-.06,.31,.048);
  d+=.23*bell(u-.22,v-.06,.45,.1);
  d+=.28*bell(u-1.45,v-.97,.33,.09);
  d+=.47*bell(u-.48,v-.43,.21,.028);
  float k=.68+.36*speck(u*15,v*15)+.18*speck(33*u,31*v)+.085*speck(65*u,72*v)+.04*speck(154*u,163*v);
  return sat((d*max(k,.12f)-.012)*1.46);
}
constexpr int ny=480,nx=768;
struct Flow {
Vec z[ny*nx];
Vec vel(Vec a)const{
  float x=clamp(a.x*ny,0.f,nx-1.01f),y=clamp(a.y*ny,0.f,ny-1.01f);
  int i=x,j=y;x-=i;y-=j;const Vec *p=z+i+nx*j;
  return (p[0]*(1-x)+p[1]*x)*(1-y)+(p[nx]*(1-x)+p[nx+1]*x)*y;
}
void init(int seed,float time,float turbulence) {
  vector<float> p(nx*ny);
  srand(seed);for(int k=0;k<50;k++){
    float angle=rand()*.0001;
    float phase=(rand()%10000)*.001;
    float w=11.f*powf(1.081,k),mag=turbulence*.064*powf(.525,k/10.f);
    float a=w*cosf(angle),b=w*sinf(angle);
    for(int j=0;j<ny;j++)for(int i=0;i<nx;i++)p[j*nx+i]+=mag/w*sinf(phase+a*i/ny+b*j/ny+time*(1+k*.057)*cosf(seed+k*12.2f));
  }
  for(int j=0;j<ny;j++)for(int i=0;i<nx;i++) {
    float x=(i+.5f)/ny,y=(j+.5f)/ny;
    int idx=j*nx+i;
    float u=ny*.5f*(p[min(ny-1,j+1)*nx+i]-p[max(0,j-1)*nx+i]);
    float v=ny*.5f*(p[j*nx+max(0,i-1)]-p[j*nx+min(nx-1,i+1)]);
    auto whirl=[&](float cx,float cy,float r,float w){
      float dx=x-cx,dy=y-cy;
      float rotation=w*expf(-(dx*dx+dy*dy)/(r*r));
      u-=dy*rotation;v+=dx*rotation;
    };
    whirl(.73,.35,.20,4.8);
    whirl(1.12,.64,.244,-5.8);
    whirl(.55,.80,.20,5.1);
    whirl(1.33,.21,.116,6.1);whirl(.93,.21,.086,-6.1);whirl(.87,.41,.063,-7.2);whirl(.75,.67,.135,-5.8);whirl(1.43,.71,.105,6.8);whirl(.92,.85,.082,6.7);whirl(1.16,.46,.066,8.3);whirl(.45,.49,.137,5.1);
    whirl(.14,.42,.21,-4);
    z[idx]={u*sat(x*9)*sat((1.6-x)*9),v*sat(y*9)*sat((1-y)*9)};
  }
}
};
int main(int argc,char**argv){
  int seed=atoi(argv[1]);float swirl=atof(argv[2]);int h=atoi(argv[3]),w=h*8/5;
  int steps=90;auto f=new Flow[4];for(int i=0;i<4;i++) f[i].init(seed,i*.86,swirl);
  vector<unsigned char> res(w*h);
  #pragma omp parallel for
  for(int j=0;j<h;j++) for(int i=0;i<w;i++){
    Vec a={(i+.5f)/h,(j+.5f)/h};
    float step=1.f/steps;
    for(int k=0;k<steps;k++){
      float t=2.9999f*k/steps;int b=t;t-=b;
      auto v=[&](Vec q){return f[b].vel(q)*(1-t)+f[b+1].vel(q)*t;};
      Vec c=a+v(a)*(.5f*step);
      a=a+v(c)*step;
    }
    float d=ink(a.x,a.y);
    res[i+j*w]=roundf(255*d);
  }
  printf("P5\n%d %d\n255\n",w,h);fwrite(res.data(),1,w*h,stdout);
}
