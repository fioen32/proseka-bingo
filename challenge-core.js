(() => {
"use strict";
const S=ChallengeState;
const $=id=>document.getElementById(id);
function element(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;}
function button(text,action,cls="btn"){const b=element("button",text,cls);b.type="button";b.addEventListener("click",action);return b;}
function url(id){return "challenge-play.html?id="+encodeURIComponent(id);}
function fmt(at){if(!at)return "—";const d=new Date(at);return Number.isFinite(d.getTime())?d.toLocaleString("ja-JP",{timeZone:"Asia/Tokyo",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit"}):"—";}
function rate(r){return r.counts.total?(r.counts.rate*100).toFixed(1)+"%":"—";}
function label(r){const type=S.status(r);return type==="complete"?"全曲達成済み":type==="ended"?"終了済み":"進行中";}
function progress(r){const p=document.createElement("progress");p.max=Math.max(1,r.counts.total);p.value=r.counts.achieved;p.setAttribute("aria-label","達成楽曲数 "+r.counts.achieved+" / "+r.counts.total);return p;}
function toast(message,error=false){const status=$("challenge-status");if(!status)return;status.textContent=message;status.classList.toggle("error",error);status.hidden=!message;}
function errorMessage(error){return error?.message||"保存処理に失敗しました。";}
window.ChallengeUI=Object.freeze({$,element,button,url,fmt,rate,label,progress,toast,errorMessage});
})();
