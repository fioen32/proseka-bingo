(() => {
"use strict";
const S=MusicSelectionState,DB=MusicSelectionStorage,U=MusicSelectionUI,R=MusicSelectionResultUI,{$,element:el}=U;
const params=new URLSearchParams(location.search);
let model=null,first=null,second=null,eligible=null,tab="common",limit=60,generation=0,refreshGen=0,initialized=false;
const say=(message,error=false)=>U.message("compare-status",message,error);
function panels(visible){for(const tag of ["compare-overview","compare-stat-panel","compare-songs"])$(tag).hidden=!visible;}
function fill(select,records,previous){
    select.replaceChildren();
    for(const r of records){const option=el("option",r.name+"（"+r.counts.selected+"曲）");option.value=r.id;select.append(option);}
    if(records.some(r=>r.id===previous))select.value=previous;
    select.disabled=!records.length;
}
async function refresh(){
    const g=++refreshGen;
    try{
        const records=S.ordered((await DB.list()).filter(r=>r.status==="completed"));if(g!==refreshGen)return;
        const a=initialized?$("compare-a").value:params.get("a"),b=initialized?$("compare-b").value:params.get("b");
        fill($("compare-a"),records,a);fill($("compare-b"),records,b);
        if(!b&&records.length>1)$("compare-b").value=records.find(r=>r.id!==$("compare-a").value).id;
        initialized=true;
        if(!records.length){generation++;model=null;panels(false);say("完成済みのセレクションがありません。");return;}
        await loadComparison();
    }catch(e){if(g!==refreshGen)return;model=null;panels(false);say(U.errorText(e),true);}
}
async function loadComparison(){
    const g=++generation,a=$("compare-a").value,b=$("compare-b").value;
    model=null;panels(false);say("比較しています…");
    if(!a||!b)return;
    try{
        // A self-comparison uses the same revision for both sides.
        const A=await DB.get(a),B=a===b?A:await DB.get(b);if(g!==generation)return;
        first=A;second=B;model=S.compare(A,B);limit=60;tab="common";render();say("");
    }catch(e){if(g!==generation)return;model=null;panels(false);say(U.errorText(e),true);}
}
function songs(){
    if(!model)return;const rows=MusicData.sort(model[tab],"unit"),shown=rows.slice(0,limit);
    $("compare-grid").replaceChildren(...shown.map(t=>R.songCard(t,eligible)));
    $("compare-song-count").textContent=rows.length+"曲・"+shown.length+"曲表示";
    $("compare-more").hidden=rows.length<=limit;$("compare-empty").hidden=!!rows.length;
    for(const [id,key] of [["tab-common","common"],["tab-a","aOnly"],["tab-b","bOnly"]])$(id).setAttribute("aria-pressed",String(tab===key));
}
function render(){
    if(!model)return;const m=model;
    $("match-rate").textContent=m.rate.toFixed(1)+"%";$("match-formula").textContent=m.common.length+" / "+m.union+"曲";
    $("a-only-count").textContent=m.aOnly.length+"曲";$("b-only-count").textContent=m.bOnly.length+"曲";$("common-count").textContent=m.common.length+"曲";
    for(const [id,n] of [["bar-a",m.aOnly.length],["bar-common",m.common.length],["bar-b",m.bOnly.length]])$(id).style.flexBasis=(n/m.union*100)+"%";
    $("compare-names").textContent="A："+first.record.name+"（"+m.aCount+"曲） / B："+second.record.name+"（"+m.bCount+"曲）";
    $("compare-eligibility").textContent=eligible?"現在対象外の曲 A："+S.resultRows(first).filter(t=>!eligible.has(t.id)).length+"曲 / B："+S.resultRows(second).filter(t=>!eligible.has(t.id)).length+"曲。過去の曲も一致率に含めます。":"現在の対象状況は未確認です。保存時点の楽曲情報で比較します。";
    R.compareStats($("compare-units"),m.aStats,m.bStats,"units");R.compareStats($("compare-types"),m.aStats,m.bStats,"types");R.compareStats($("compare-years"),m.aStats,m.bStats,"years");
    $("compare-export").href="selection-export.html?a="+encodeURIComponent(first.record.id)+"&b="+encodeURIComponent(second.record.id);panels(true);songs();
}
function text(){
    const m=model,lines=["セレクション比較","A："+first.record.name+"（"+m.aCount+"曲）","B："+second.record.name+"（"+m.bCount+"曲）","一致率："+m.rate.toFixed(1)+"%（"+m.common.length+"/"+m.union+"曲）"];
    for(const [label,rows] of [["共通",m.common],["Aのみ",m.aOnly],["Bのみ",m.bOnly]])lines.push("",label+" "+rows.length+"曲",...MusicData.sort(rows,"unit").map(t=>t.title));
    for(const kind of ["units","types","years"]){
        const A=new Map(R.statEntries(m.aStats,kind)),B=new Map(R.statEntries(m.bStats,kind));
        lines.push("",{units:"ユニット別",types:"楽曲種類別",years:"実装年別"}[kind]+"（A / B）",...[...new Set([...A.keys(),...B.keys()])].map(k=>k+"："+(A.get(k)||0)+" / "+(B.get(k)||0)));
    }
    return lines.join("\n");
}
$("compare-a").onchange=loadComparison;$("compare-b").onchange=loadComparison;
for(const [id,key] of [["tab-common","common"],["tab-a","aOnly"],["tab-b","bOnly"]])$(id).onclick=()=>{tab=key;limit=60;songs();};
$("compare-more").onclick=()=>{limit+=60;songs();};
$("copy-compare").onclick=async()=>{if(model&&await R.copy(text(),$("compare-copy-dialog"),$("compare-copy-area")))say("比較結果をコピーしました。");};
$("compare-copy-close").onclick=()=>$("compare-copy-dialog").close();
window.addEventListener("selection-data-changed",refresh);window.addEventListener("focus",refresh);window.addEventListener("pageshow",e=>{if(e.persisted)refresh();});
(async()=>{await refresh();try{const data=await MusicSelectionCatalog.load();eligible=new Set(data.targets.map(t=>t.id));render();}catch{}})();
})();
