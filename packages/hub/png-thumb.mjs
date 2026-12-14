// P4a S3: small preview PNGs for the build tray, so the Godot control channel (UDP, one packet per message) never carries a full-size image.
// Pure Node (zlib only). Decodes 8-bit, non-interlaced PNGs (gray, gray+alpha, RGB, palette, RGBA), box-filters them down and re-encodes as RGBA.
// Anything else returns null: the caller then refuses the preview with a reason; the picture is never cut or guessed.
import zlib from 'node:zlib';

const SIG=Buffer.from('89504e470d0a1a0a','hex');
const crcTable=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0;}return t;})();
const crc32=buf=>{let c=0xffffffff;for(const b of buf)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;};
const chunk=(type,data)=>{const out=Buffer.alloc(12+data.length);out.writeUInt32BE(data.length,0);out.write(type,4,'ascii');data.copy(out,8);out.writeUInt32BE(crc32(out.subarray(4,8+data.length)),8+data.length);return out;};
const MAX_SOURCE_PIXELS=4096*4096;

// -> {width,height,rgba:Buffer} or null when the file is not a plain 8-bit PNG this decoder handles.
export function decodePng(bytes){
  if(!Buffer.isBuffer(bytes)||bytes.length<33||!bytes.subarray(0,8).equals(SIG))return null;
  let pos=8,ihdr=null,plte=null,trns=null;const idat=[];
  while(pos+8<=bytes.length){
    const len=bytes.readUInt32BE(pos),type=bytes.toString('ascii',pos+4,pos+8),data=bytes.subarray(pos+8,pos+8+len);
    if(data.length!==len)return null;
    if(type==='IHDR')ihdr=data;else if(type==='PLTE')plte=data;else if(type==='tRNS')trns=data;else if(type==='IDAT')idat.push(data);else if(type==='IEND')break;
    pos+=12+len;
  }
  if(!ihdr||!idat.length)return null;
  const width=ihdr.readUInt32BE(0),height=ihdr.readUInt32BE(4),depth=ihdr[8],ctype=ihdr[9],interlace=ihdr[12];
  if(depth!==8||interlace!==0||!width||!height||width*height>MAX_SOURCE_PIXELS)return null;
  const channels={0:1,2:3,3:1,4:2,6:4}[ctype];if(!channels||(ctype===3&&!plte))return null;
  let raw;try{raw=zlib.inflateSync(Buffer.concat(idat));}catch{return null;}
  const stride=width*channels;if(raw.length!==(stride+1)*height)return null;
  const px=Buffer.alloc(stride*height);
  for(let y=0;y<height;y++){
    const f=raw[y*(stride+1)],src=y*(stride+1)+1,dst=y*stride;
    for(let x=0;x<stride;x++){
      const a=x>=channels?px[dst+x-channels]:0,b=y?px[dst-stride+x]:0,c=x>=channels&&y?px[dst-stride+x-channels]:0,v=raw[src+x];
      let p;
      switch(f){case 0:p=v;break;case 1:p=v+a;break;case 2:p=v+b;break;case 3:p=v+((a+b)>>1);break;
        case 4:{const pa=Math.abs(b-c),pb=Math.abs(a-c),pc=Math.abs(a+b-2*c);p=v+(pa<=pb&&pa<=pc?a:pb<=pc?b:c);break;}
        default:return null;}
      px[dst+x]=p&255;
    }
  }
  const rgba=Buffer.alloc(width*height*4);
  for(let i=0;i<width*height;i++){
    let r,g,b,a=255;
    if(ctype===6){r=px[i*4];g=px[i*4+1];b=px[i*4+2];a=px[i*4+3];}
    else if(ctype===2){r=px[i*3];g=px[i*3+1];b=px[i*3+2];}
    else if(ctype===0){r=g=b=px[i];}
    else if(ctype===4){r=g=b=px[i*2];a=px[i*2+1];}
    else{const k=px[i];r=plte[k*3]??0;g=plte[k*3+1]??0;b=plte[k*3+2]??0;a=trns&&k<trns.length?trns[k]:255;}
    rgba[i*4]=r;rgba[i*4+1]=g;rgba[i*4+2]=b;rgba[i*4+3]=a;
  }
  return {width,height,rgba};
}
export function encodePng({width,height,rgba}){
  const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(width,0);ihdr.writeUInt32BE(height,4);ihdr[8]=8;ihdr[9]=6;
  const raw=Buffer.alloc((width*4+1)*height);
  for(let y=0;y<height;y++){raw[y*(width*4+1)]=0;rgba.copy(raw,y*(width*4+1)+1,y*width*4,(y+1)*width*4);}
  return Buffer.concat([SIG,chunk('IHDR',ihdr),chunk('IDAT',zlib.deflateSync(raw,{level:9})),chunk('IEND',Buffer.alloc(0))]);
}
// Box filter with alpha-weighted colour, aspect ratio kept, never enlarged.
export function downscale({width,height,rgba},maxEdge){
  const k=Math.min(1,maxEdge/Math.max(width,height)),w=Math.max(1,Math.round(width*k)),h=Math.max(1,Math.round(height*k));
  if(k===1)return {width,height,rgba};
  const out=Buffer.alloc(w*h*4);
  for(let y=0;y<h;y++){
    const y0=Math.floor(y*height/h),y1=Math.max(y0+1,Math.floor((y+1)*height/h));
    for(let x=0;x<w;x++){
      const x0=Math.floor(x*width/w),x1=Math.max(x0+1,Math.floor((x+1)*width/w));
      let r=0,g=0,b=0,a=0,n=0;
      for(let yy=y0;yy<y1;yy++)for(let xx=x0;xx<x1;xx++){const i=(yy*width+xx)*4,al=rgba[i+3];r+=rgba[i]*al;g+=rgba[i+1]*al;b+=rgba[i+2]*al;a+=al;n++;}
      const o=(y*w+x)*4;
      if(a>0){out[o]=Math.round(r/a);out[o+1]=Math.round(g/a);out[o+2]=Math.round(b/a);}
      out[o+3]=Math.round(a/n);
    }
  }
  return {width:w,height:h,rgba:out};
}
// -> {png:Buffer,width,height,sourceWidth,sourceHeight} or null (format not handled here)
export function thumbnailPng(bytes,maxEdge=64){
  const img=decodePng(bytes);if(!img)return null;
  const s=downscale(img,maxEdge);
  return {png:encodePng(s),width:s.width,height:s.height,sourceWidth:img.width,sourceHeight:img.height};
}
