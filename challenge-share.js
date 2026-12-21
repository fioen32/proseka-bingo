(() => {
"use strict";
const T=ChallengeTransfer,DB=ChallengeStorage,U=ChallengeExportUI,{$,el,status}=U;let bundle=null,busy=false,limit=40;
function list(){if(!bundle)return;const rows=bundle.targets.filter(t=>!t.removedAt&&($("filter").value==="all"||($("filter").value==="achieved")===Object.hasOwn(bundle.summary.marks,String(t.id))));$("songs").replaceChildren();for(const t of rows.slice(0,limit)){const item=el("li"),img=el("img");img.src=MusicData.jacketUrl(t);img.loading="lazy";img.alt="";item.append(img,el("span",(bundle.summary.marks[t.id]?"✓ ":"")+t.title+" / "+t.unit+" · "+(bundle.summary.appearances[t.id]||0)+"回"));$("songs").append(item);}$("more").hidden=rows.length<=limit;}
async function open(){if(busy)return;busy=true;bundle=null;$("preview").hidden=true;$("open").disabled=true;status("共有進捗を確認中…");try{const payload=await T.decode($("input").value);let songs=[];try{songs=await MusicData.load({includeUnavailable:true});}catch{}bundle=T.fromPayload(payload,songs);const r=bundle.record,c=r.counts;$("name").textContent=r.name;$("numbers").textContent=c.achieved+" / "+c.total+"曲（"+(c.rate*100).toFixed(1)+"%）";$("bar").value=c.rate;$("details").textContent="総プレイ "+c.plays+"回 · 開始 "+U.stamp(r.startedAt)+" · 共有日時 "+U.stamp(payload.at);limit=40;$("filter").value="all";list();$("preview").hidden=false;status("共有された時点の進捗です。");}catch(e){status("共有データを開けません： "+e.message,true);}finally{busy=false;$("open").disabled=false;}}
$("open").onclick=open;$("filter").onchange=()=>{limit=40;list();};$("more").onclick=()=>{limit+=40;list();};
$("import").onclick=async()=>{if(busy||!bundle||!confirm("共有進捗を別のチャレンジとして追加しますか？"))return;busy=true;$("import").disabled=true;try{const [r]=await DB.importBundles([bundle]);location.href="challenge-play.html?id="+encodeURIComponent(r.id);}catch(e){status(e.message,true);}finally{busy=false;$("import").disabled=false;}};
let incoming=location.hash.slice(1,180501);
if(!incoming&&new URLSearchParams(location.search).get("incoming")==="1"){
    try{incoming=sessionStorage.getItem("prosekaChallengeIncomingV1")||"";sessionStorage.removeItem("prosekaChallengeIncomingV1");}catch{}
    try{history.replaceState(null,"",location.pathname);}catch{}
    if(!incoming)status("共有コードを入力してください。");
}
if(incoming){$("input").value=incoming;open();}
})();
