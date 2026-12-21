(() => {
"use strict";
const $=id=>document.getElementById(id);
function element(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;}
function button(label,click,cls="btn"){const b=element("button",label,cls);b.type="button";b.onclick=click;return b;}
function fmt(s){if(!s||!Number.isFinite(Date.parse(s)))return "未記録";return new Date(s).toLocaleString("ja-JP",{timeZone:"Asia/Tokyo"});}
function message(id,text,error=false){const e=$(id);e.textContent=text;e.hidden=!text;e.classList.toggle("ms-error",error);}
const url=id=>"selection-edit.html?id="+encodeURIComponent(id);
const resultUrl=id=>"selection-result.html?id="+encodeURIComponent(id);
function errorText(error){return error?.message||"処理に失敗しました。";}
window.MusicSelectionUI=Object.freeze({$,element,button,fmt,message,url,resultUrl,errorText});
})();
