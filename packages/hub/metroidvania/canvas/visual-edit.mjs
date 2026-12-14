// Presentation editing uses the same Room coordinates and existing Draft operations.
export const isVisualLayer=m=>m?.module_type==='DECORATION'&&['BACKGROUND','FAR','MIDGROUND','FOREGROUND'].includes(m.properties.presentation?.asset.semanticType);
export function fitVisualToScene(m,room){
 if(!isVisualLayer(m)||!room)throw Error('请选择场景视觉层');
 const a=m.properties.presentation.asset,size=m.properties.size,k=Math.min(...room.bounds[1].map((v,i)=>v/size[i]));
 if(!Number.isFinite(k)||k<=0||k>10)throw Error('当前图层尺寸无法适配场景');
 const point=room.bounds[0].map((v,i)=>v+(room.bounds[1][i]-size[i]*k)/2+a.pivot[i]/a.size[i]*size[i]*k);
 return {type:'UPDATE_OBJECT',objectId:m.instance_id,values:{x:point[0],y:point[1],scale:k}};
}
