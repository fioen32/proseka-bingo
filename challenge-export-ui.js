(() => {
"use strict";
const $=id=>document.getElementById(id),el=(tag,txt)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;return n;};
function status(message,error=false){$("status").textContent=message;$("status").classList.toggle("error",error);}
function download(blob,name){const url=URL.createObjectURL(blob),a=el("a");a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
async function copy(value){if(!value)throw Error("コピーする内容がありません。");if(navigator.clipboard?.writeText){try{await navigator.clipboard.writeText(value);return;}catch{}}const x=el("textarea");x.value=value;document.body.append(x);x.select();try{if(!document.execCommand("copy"))throw Error("コピーできません。表示された内容を手動でコピーしてください。");}finally{x.remove();}}
const stamp=v=>v?new Date(v).toLocaleString("ja-JP",{timeZone:"Asia/Tokyo"}):"—";
const elapsed=sec=>Math.floor(sec/86400)+"日 "+Math.floor(sec/3600)%24+"時間 "+Math.floor(sec/60)%60+"分";
const safeName=name=>Array.from(name.replace(/[\\/:*?"<>|\x00-\x1f]/g,"_")).slice(0,60).join("")||"challenge";
window.ChallengeExportUI=Object.freeze({$,el,status,download,copy,stamp,elapsed,safeName});
})();
