/* Pure feedback UI helpers, shared by the browser and Node regression tests. */
(function(root){
'use strict';
function escapeHTML(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function fmt(n){n=Math.max(0,Math.floor(n));return Math.floor(n/60)+':'+String(n%60).padStart(2,'0');}
function csv(points){return 'elapsed_seconds,average,contributors,minimum,maximum\r\n'+points.map(p=>[p.t,p.average??'',p.count,p.minimum??'',p.maximum??''].join(',')).join('\r\n');}
function stepPath(points,end,x=v=>v,y=v=>v){
 let path='',last=null;
 for(const p of points){if(p.average===null){if(last)path+=`H${x(p.t)} `;last=null;continue;}
  path+=(last?`H${x(p.t)} V${y(p.average)} `:`M${x(p.t)} ${y(p.average)} `);last=p;
 }if(last)path+=`H${x(end)}`;
 return path;
}
function dialValue(clientX,clientY,rect){
 const x=(clientX-rect.left)/rect.width*340-170,y=(clientY-rect.top)/rect.height*210-170;
 let angle=Math.atan2(-y,x);if(y>=0)angle=x<0?Math.PI:0;
 return Math.max(0,Math.min(100,Math.round((1-angle/Math.PI)*100)));
}
/* Serialized outbox: one in-flight request, same request on uncertain retry.
   A new round discards old queued updates. Moves don't multiply a person's weight. */
class RatingOutbox{
 constructor(){this.round=null;this.seq=-1;this.savedSeq=-1;this.value=null;this.saved=null;this.queued=null;this.pending=null;this.open=false;}
 adopt(r){
  if(this.round!==r.id){this.round=r.id;this.seq=r.my_sequence??-1;this.savedSeq=this.seq;this.value=r.my_vote??null;this.saved=this.value;this.queued=null;this.pending=null;}
  this.seq=Math.max(this.seq,r.my_sequence??-1);this.open=!!r.rating_open;
  if((r.my_sequence??-1)>=this.savedSeq){this.saved=r.my_vote??null;this.savedSeq=r.my_sequence??-1;}
  if(!this.open){this.queued=null;this.pending=null;this.value=this.saved;}
  else if(!this.queued&&!this.pending)this.value=this.saved;
 }
 update(v){if(!this.open)return false;if(v!==null&&(!Number.isInteger(v)||v<0||v>100))throw new Error('Invalid rating');this.value=v;this.queued={value:v};return true;}
 next(now){
  if(!this.open)return null;if(this.pending)return {...this.pending};
  if(!this.queued)return null;
  this.seq=Math.max(this.seq+1,now);this.pending={round_id:this.round,score:this.queued.value,sequence:this.seq,op:this.queued.value===null?'withdraw':'vote'};
  this.queued=null;return {...this.pending};
 }
 acknowledge(item){if(!this.pending||item.round_id!==this.round||item.sequence!==this.pending.sequence)return;
  this.saved=item.score;this.savedSeq=item.sequence;this.pending=null;if(!this.queued)this.value=this.saved;}
 reject(item){if(this.pending&&item.round_id===this.round&&item.sequence===this.pending.sequence){this.pending=null;this.queued=null;this.value=this.saved;}}
 get dirty(){return !!(this.pending||this.queued);}
}
const api={escapeHTML,fmt,csv,stepPath,dialValue,RatingOutbox};
root.TrustFeedback=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
