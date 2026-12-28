const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const coord=v=>+clamp(v,0,100).toFixed(4);
export function placeBox(bounds,deltaX,deltaY){
 const [left,top,w,h,x,y]=bounds;
 if(bounds.length!==6||!bounds.every(Number.isFinite)||w<0||h<0)return null;
 const nextX=clamp(x+deltaX,left,left+w),nextY=clamp(y+deltaY,top,top+h);
 return {dx:nextX-x,dy:nextY-y,fields:{position:'custom',x:w?coord((nextX-left)*100/w):0,y:h?coord((nextY-top)*100/h):0}};
}
export function placeAnnotation(note,w,h,deltaX,deltaY){
 if(!note||['hline','vline'].includes(note.type)||w<=0||h<=0)return null;
 const single=note.type==='text',xs=single?[note.x]:[note.x,note.x2],ys=single?[note.y]:[note.y,note.y2];
 const dx=clamp(100*deltaX/w,-Math.min(...xs),100-Math.max(...xs)),dy=clamp(100*deltaY/h,-Math.min(...ys),100-Math.max(...ys));
 return {dx:dx*w/100,dy:dy*h/100,fields:{x:coord(note.x+dx),y:coord(note.y+dy),...(single?{}:{x2:coord(note.x2+dx),y2:coord(note.y2+dy)})}};
}
export function attachDragEditing(container,api){
 let drag=null;
 const point=(e,ctm)=>new DOMPoint(e.clientX,e.clientY).matrixTransform(ctm);
 function stop(commit=false){
   if(!drag)return;
   const {node,changed,move,id,previous,object}=drag;drag=null;
   if(container.hasPointerCapture(id))container.releasePointerCapture(id);
   node.classList.remove('dragging');
   if(previous===null)node.removeAttribute('transform');else node.setAttribute('transform',previous);
   if(!changed)return;
   api.suppressClick();
   if(commit&&node.isConnected&&move&&(move.dx!==0||move.dy!==0))api.commit(()=>Object.assign(object,move.fields));
 }
 container.addEventListener('pointerdown',e=>{
   if(e.button!==0||drag||api.busy())return;
   const node=e.target.closest('[data-place],[data-annotation-id]');
   if(!node||!container.contains(node))return;
   const s=api.getState(),note=node.dataset.annotationId,object=note?s.annotations.find(v=>v.id===note):s[node.dataset.edit];
   if(!object||note&&['hline','vline'].includes(object.type))return;
   const matrix=node.ownerSVGElement.getScreenCTM()?.inverse();
   if(!matrix)return;
   const page=container.querySelector('svg').viewBox.baseVal;
   const initial=point(e,matrix);
   const bounds=node.dataset.place?.split(' ').map(Number);
   drag={node,id:e.pointerId,object,screenStart:[e.clientX,e.clientY],matrix,initial,changed:false,
     previous:node.getAttribute('transform'),moveBy:(dx,dy)=>note?placeAnnotation(object,page.width,page.height,dx,dy):placeBox(bounds,dx,dy)};
   e.preventDefault();
 });
 container.addEventListener('pointermove',e=>{
   if(drag?.id!==e.pointerId)return;
   const d=drag;
   if(!d.node.isConnected||api.busy()){stop();return;}
   if(!d.changed&&Math.hypot(e.clientX-d.screenStart[0],e.clientY-d.screenStart[1])<4)return;
   if(!d.changed){
     d.changed=true;d.node.classList.add('dragging');container.setPointerCapture(d.id);
   }
   const now=point(e,d.matrix);
   d.move=d.moveBy(now.x-d.initial.x,now.y-d.initial.y);
   if(d.move)d.node.setAttribute('transform','translate('+d.move.dx+' '+d.move.dy+') '+(d.previous||''));
   e.preventDefault();
 });
 window.addEventListener('pointerup',e=>{if(drag?.id===e.pointerId)stop(true);});
 window.addEventListener('pointercancel',e=>{if(drag?.id===e.pointerId)stop();});
 window.addEventListener('blur',()=>stop());
 document.addEventListener('keydown',e=>{if(e.key==='Escape')stop();});
}
