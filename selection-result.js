(() => {
"use strict";
const S=MusicSelectionState,DB=MusicSelectionStorage,U=MusicSelectionUI,R=MusicSelectionResultUI,{$}=U;
const params=new URLSearchParams(location.search),id=params.get("id");
let b=null,eligible=null,catalogRows=null,limit=60,layout="grid",busy=false,stale=false,loadGen=0;
const say=(message,error=false)=>U.message("result-status",message,error);
function controls(){
    for(const tag of ["edit-result","rename-open","rename-confirm","rename-cancel"])$(tag).disabled=busy||(stale&&tag!=="rename-cancel")||!b;
    $("copy-result").disabled=!b;
}
function orderedRows(){
    const rows=S.search(S.resultRows(b),$("result-query").value);
    return $("result-order").value==="selected"?rows:MusicData.sort(rows,$("result-order").value);
}
function songs(){
    if(!b)return;
    const rows=orderedRows(),shown=rows.slice(0,limit),grid=$("result-grid");
    grid.classList.toggle("ms-result-list",layout==="list");
    grid.replaceChildren(...shown.map(t=>R.songCard(t,eligible)));
    $("result-song-count").textContent=rows.length+"曲に一致・"+shown.length+"曲表示";
    $("result-more").hidden=rows.length<=limit;$("result-empty").hidden=!!rows.length;
    $("result-grid-view").setAttribute("aria-pressed",String(layout==="grid"));$("result-list-view").setAttribute("aria-pressed",String(layout==="list"));
}
function render(){
    if(!b)return;
    const r=b.record,rows=S.resultRows(b),stats=S.breakdown(rows),count=rows.length;
    $("result-name").textContent=r.name;$("result-count").textContent=count+"曲";$("result-goal").textContent="目標 "+r.goalCount+"曲"+(count<r.goalCount?"（目標未満で完成）":"");
    $("result-date").textContent="作成："+U.fmt(r.createdAt)+"　完成："+U.fmt(r.completedAt);
    const filters=r.creationFilters;
    $("result-origin").textContent="作成時条件："+filters.units.join("・")+" / "+({all:"全種類",original:"書き下ろし",cover:"既存曲"}[filters.musicType])+" / "+(filters.years===null?"全実装年":filters.years.join("・")+"年");
    $("editing-note").hidden=!r.editing;$("edit-result").textContent=r.editing?"再編集を続ける":"再編集する";
    $("create-bingo").href="create.html?new=1&selection="+encodeURIComponent(id);$("export-link").href="selection-export.html?id="+encodeURIComponent(id);$("backup-link").href="selection-backup.html?id="+encodeURIComponent(id);
    $("compare-link").href="selection-compare.html?a="+encodeURIComponent(id);
    const out=eligible?rows.filter(t=>!eligible.has(t.id)).length:null,archived=rows.filter(t=>t.removedAt).length;
    let note=out===null?"現在の選曲対象を確認できていません。"+(archived?" 保存時対象外 "+archived+"曲。":""):"現在対象外 "+out+"曲（完成結果は維持します）。";
    if(catalogRows){
        const plan=S.catalogPlan({record:r,targets:b.result.targets},catalogRows.songs,catalogRows.mode);
        if(plan.add.length||plan.restore.length)note+=" 新規・復帰候補 "+(plan.add.length+plan.restore.length)+"曲。再編集画面の対象楽曲の更新から追加できます。";
    }
    $("result-eligibility").textContent=note;
    R.statTable($("units-stat"),stats,"units",count);R.statTable($("type-stat"),stats,"types",count);R.statTable($("year-stat"),stats,"years",count);
    for(const tag of ["result-overview","result-stats","result-songs"])$(tag).hidden=false;
    songs();controls();
}
async function loadCatalog(){
    const gen=++loadGen;
    try{const data=await MusicSelectionCatalog.load();if(gen!==loadGen)return;catalogRows=data;eligible=new Set(data.targets.map(t=>t.id));}
    catch{if(gen!==loadGen)return;catalogRows=null;eligible=null;}
    if(b)render();
}
async function reload(){
    if(busy)return;
    try{const current=await DB.get(id);if(current.record.status!=="completed"){location.replace(U.url(id));return;}b=current;stale=false;render();say("");}
    catch(e){stale=true;b=null;controls();say(U.errorText(e)+"。マイセレクションに戻ってください。",true);}
}
async function perform(fn,onSuccess,errorId="result-status"){
    if(!b||busy||stale)return;
    busy=true;controls();U.message(errorId,"");
    try{await onSuccess(await fn());}
    catch(e){const msg=U.errorText(e);if(msg.includes("別の画面")||msg.includes("見つかりません"))stale=true;U.message(errorId,msg,true);}
    finally{busy=false;controls();}
}
$("edit-result").onclick=()=>perform(()=>DB.beginEdit(id,b.record.revision),()=>{location.href=U.url(id);});
$("rename-open").onclick=()=>{if(!b||busy)return;$("rename-name").value=b.record.name;U.message("rename-error","");$("rename-dialog").showModal();};
$("rename-cancel").onclick=()=>$("rename-dialog").close();
$("rename-dialog").addEventListener("cancel",e=>{if(busy)e.preventDefault();});
$("rename-form").onsubmit=e=>{e.preventDefault();perform(()=>DB.edit(id,b.record.revision,{name:$("rename-name").value}),record=>{b={...b,record};$("rename-dialog").close();render();say("名前を保存しました。");},"rename-error");};
$("result-query").oninput=()=>{limit=60;songs();};$("result-order").onchange=()=>{limit=60;songs();};
$("result-grid-view").onclick=()=>{layout="grid";songs();};$("result-list-view").onclick=()=>{layout="list";songs();};$("result-more").onclick=()=>{limit+=60;songs();};
$("copy-result").onclick=async()=>{if(!b)return;const rows=MusicData.sort(S.resultRows(b),$("result-order").value==="selected"?"unit":$("result-order").value);const ordered=$("result-order").value==="selected"?S.resultRows(b):rows;
    const text=b.record.name+"（"+ordered.length+"曲）\n"+ordered.map(t=>t.title).join("\n");
    if(await R.copy(text,$("copy-dialog"),$("copy-area")))say("全"+ordered.length+"曲の楽曲名をコピーしました。");
};
$("copy-close").onclick=()=>$("copy-dialog").close();
// Focus and broadcast keep the published result fresh. A dialog keeps its original revision.
async function changed(){
    if(busy||!b)return;
    if($("rename-dialog").open){try{if((await DB.get(id)).record.revision!==b.record.revision){stale=true;controls();U.message("rename-error","別の画面で更新されています。ページを再読み込みしてください。",true);}}catch{stale=true;controls();}return;}
    await reload();
}
window.addEventListener("selection-data-changed",changed);window.addEventListener("focus",changed);window.addEventListener("pageshow",e=>{if(e.persisted)changed();});
(async()=>{await reload();if(b&&params.get("completed")==="1"){$("result-overview").classList.add("ms-celebrate");say("セレクション完成！ 自動保存しました。");params.delete("completed");history.replaceState(null,"",location.pathname+"?"+params.toString());}await loadCatalog();})();
})();
