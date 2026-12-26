// Software volume projection. Sample each stretched patch at a density
// proportional to its screen footprint, and integrate optical thickness.
export function softwareMist(canvas){
  const ctx=canvas.getContext('2d',{alpha:false});
  let w,h,lum,r,g,b,frame,layer;
  function resize(width,height){
    w=canvas.width=width;h=canvas.height=height;
    frame=ctx.createImageData(w,h);
    [lum,r,g,b,layer]=Array.from({length:5},()=>new Float32Array(w*h));
  }
  function render(rows,p,still=false){
    const preset=rows[0],multi=rows.some(q=>q.R!==preset.R||q.G!==preset.G||q.B!==preset.B);
    const step=still?.72:.52,limit=still?16:6;
    const W=w,H=h,tot=lum,R=r,G=g,B=b;
    tot.fill(0);if(multi){R.fill(0);G.fill(0);B.fill(0)}
    const gain=.012*p.density;
    for(const q of rows){
      const prev=q.prev,ax=q.px,ay=q.py,bx=prev.px,by=prev.py,weights=q.weight;
      const mass=q.density*gain,cr=q.R,cg=q.G,cb=q.B;
      for(let i=0,k=ax.length-1;i<ax.length;k=i++){
        const x=ax[k],y=ay[k];
        if((x<0&&ax[i]<0&&bx[k]<0&&bx[i]<0)||(x>=W&&ax[i]>=W&&bx[k]>=W&&bx[i]>=W)||
           (y<0&&ay[i]<0&&by[k]<0&&by[i]<0)||(y>=H&&ay[i]>=H&&by[k]>=H&&by[i]>=H))continue;
        const dx=ax[i]-x,dy=ay[i]-y,ex=bx[k]-x,ey=by[k]-y;
        const fx=bx[i]-ax[i]-ex,fy=by[i]-ay[i]-ey;
        const nx=Math.min(limit,1+(Math.max(Math.abs(dx),Math.abs(dy))*step|0));
        const ny=Math.min(limit,1+(Math.max(Math.abs(ex),Math.abs(ey))*step|0));
        const alpha=mass*weights[k]/(nx*ny);
        if(alpha<.0004)continue;
        for(let v=0;v<ny;v++){
          const t=(v+.5)/ny,xx=x+t*ex,yy=y+t*ey,hx=(dx+t*fx)/nx,hy=(dy+t*fy)/nx;
          for(let u=0;u<nx;u++){
            const X=xx+(u+.5)*hx,Y=yy+(u+.5)*hy;
            if(X<0||Y<0||X>=W-1||Y>=H-1)continue;
            const ix=X|0,iy=Y|0,p=ix+W*iy,s=X-ix,l=Y-iy;
            const a=alpha*(1-s)*(1-l),b=alpha*s*(1-l),c=alpha*(1-s)*l,d=alpha*s*l;
            tot[p]+=a;tot[p+1]+=b;tot[p+W]+=c;tot[p+W+1]+=d;
            if(!multi)continue;
            R[p]+=cr*a;R[p+1]+=cr*b;R[p+W]+=cr*c;R[p+W+1]+=cr*d;
            G[p]+=cg*a;G[p+1]+=cg*b;G[p+W]+=cg*c;G[p+W+1]+=cg*d;
            B[p]+=cb*a;B[p+1]+=cb*b;B[p+W]+=cb*c;B[p+W+1]+=cb*d;
          }
        }
      }
    }
    // Small Gaussian reconstruction kernel and Beer-Lambert attenuation.
    const data=frame.data;
    new Uint32Array(data.buffer).fill(0xff100401);
    for(let i=1;i<tot.length-1;i++)layer[i]=.25*(tot[i-1]+2*tot[i]+tot[i+1]);
    for(let y=1;y<H-1;y++)for(let i=y*W+1,end=i+W-2;i<end;i++){
      const n=(layer[i-W]+2*layer[i]+layer[i+W])*.25;
      if(n<.00018)continue;
      const m=multi?tot[i]*3+tot[i-1]+tot[i+1]+tot[i-W]+tot[i+W]:1;
      const a=n/(n+.52),light=.9+.24*(n-layer[i-W])/(n+.2);
      const highlight=.91*a*a;
      const f=255*a*light*(1-highlight)/(m+.00001),wht=255*a*highlight;
      if(!multi){
        data[4*i]=1+wht+f*preset.R;data[4*i+1]=4+wht+f*preset.G;data[4*i+2]=16+wht+f*preset.B;
        continue;
      }
      data[4*i]=1+wht+f*(3*R[i]+R[i-1]+R[i+1]+R[i-W]+R[i+W]);
      data[4*i+1]=4+wht+f*(3*G[i]+G[i-1]+G[i+1]+G[i-W]+G[i+W]);
      data[4*i+2]=16+wht+f*(3*B[i]+B[i-1]+B[i+1]+B[i-W]+B[i+W]);
    }
    ctx.putImageData(frame,0,0);
  }
  return {resize,render};
}
