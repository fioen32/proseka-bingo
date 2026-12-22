(() => {
"use strict";
const S=MusicSelectionState, DB=MusicSelectionStorage, U=MusicSelectionUI, {$,element:el,button:btn}=U;
let records=[],ready=false,busy=false,catalog=null,action=null,generation=0,catalogGeneration=0,source=null,sourcePreselected=false;
function message(text,error=false){U.message("manager-status",text,error);}
function busyUI(value){
    busy=value;
    $("new-selection").disabled=busy||!ready||records.length>=S.LIMIT;
    $("new-confirm").disabled=busy||!ready||!validGoal();
    for(const id of ["new-cancel","action-cancel","action-confirm"])$(id).disabled=busy;
    $("selection-list").querySelectorAll("button").forEach(b=>b.disabled=busy||!ready||b.dataset.atLimit==="true");
}
function managerFilters(){return {query:$("query").value,filter:$("filter").value,sort:$("sort").value,favoriteOnly:$("favorite-only").checked};}
function render(){
    $("saved-count").textContent=records.length+" / 50件";
    $("draft-count").textContent=records.filter(r=>r.status==="draft").length+"件";
    $("completed-count").textContent=records.filter(r=>r.status==="completed").length+"件";
    const grid=$("selection-list");grid.replaceChildren();
    if(records.length>=S.LIMIT)grid.append(el("p","保存上限50件です。不要なセレクションを削除してください。","panel"));
    const list=S.ordered(records,managerFilters());
    if(!list.length)grid.append(el("p",records.length?"条件に一致するセレクションがありません。":"セレクションはまだありません。新規作成から始めましょう。","panel"));
    for(const r of list){
        const card=el("article",undefined,"panel ms-card"),head=el("div",undefined,"ms-card-header");
        head.append(el("span",r.status==="completed"?(r.editing?"完成済み・再編集中":"完成済み"):"作成途中","ms-badge"));
        const favorite=btn(r.favorite?"★":"☆",()=>perform(()=>DB.edit(r.id,r.revision,{favorite:!r.favorite}),r.favorite?"お気に入りを解除しました。":"お気に入りに登録しました。"),"btn ms-star");
        favorite.setAttribute("aria-label",r.name+"のお気に入り"+(r.favorite?"解除":"登録"));favorite.setAttribute("aria-pressed",String(r.favorite));head.append(favorite);
        const stats=el("div",undefined,"ms-card-stats");
        stats.append(el("strong",r.status==="completed"?r.counts.selected+"曲":r.counts.selected+" / "+r.goalCount+"曲"),el("small","対象 "+r.counts.total+"曲","ms-muted"));
        const progress=el("progress");progress.max=Math.max(1,r.goalCount);progress.value=r.counts.selected;progress.setAttribute("aria-label","目標に対する選択数");
        const actions=el("div",undefined,"ms-card-actions"),link=el("a",r.status==="completed"?"結果を見る":"続きから","btn btn-primary");link.href=r.status==="completed"?U.resultUrl(r.id):U.url(r.id);actions.append(link);
        if(r.editing){const resume=el("a","再編集を続ける","btn");resume.href=U.url(r.id);actions.append(resume);}
        const more=el("details");more.append(el("summary","管理"));const menu=el("div",undefined,"ms-menu");
        const backup=el("a","JSON保存","btn");backup.href="selection-backup.html?id="+encodeURIComponent(r.id);menu.append(backup);
        const clone=btn("複製",()=>openAction("copy",r));clone.dataset.atLimit=String(records.length>=S.LIMIT);
        menu.append(btn("名前変更",()=>openAction("rename",r)),clone,btn("削除",()=>openAction("delete",r),"btn ms-danger"));more.append(menu);
        card.append(head,el("h2",r.name),el("p",S.modeLabel(r.mode),"ms-muted"),stats,...(r.status==="draft"?[progress]:[]),el("p","作成："+U.fmt(r.createdAt),"ms-muted"),el("p","最終保存："+U.fmt(r.updatedAt),"ms-muted"),actions,more);grid.append(card);
    }
    grid.setAttribute("aria-busy","false");busyUI(busy);
}
async function refresh(){
    const g=++generation;
    try{const rows=await DB.list();if(g!==generation)return;records=rows;ready=true;render();}
    catch(e){if(g!==generation)return;ready=false;$("selection-list").setAttribute("aria-busy","false");message("保存データを読み込めません："+U.errorText(e),true);busyUI(busy);}
}
async function perform(fn,notice,{dialog=null,errorId=null}={}){
    if(busy||!ready)return;
    busyUI(true);message("");if(errorId)U.message(errorId,"");
    try{const r=await fn();if(dialog)dialog.close();await refresh();message(notice);return r;}
    catch(e){if(errorId)U.message(errorId,U.errorText(e),true);else message(U.errorText(e),true);await refresh();}
    finally{busyUI(false);}
}
function checks(parent,values,display=x=>x){
    const root=$(parent);root.replaceChildren();
    for(const value of values){const label=el("label",undefined,"ms-option"),input=el("input");input.type="checkbox";input.value=value;input.checked=true;label.append(input,el("span",display(value)));root.append(label);}
}
const checked=id=>[...$(id).querySelectorAll("input:checked")].map(x=>x.value);
function currentFilters(){
    const years=checked("year-list");
    return S.filters({units:checked("unit-list"),years:years.length===catalog?.years.length?null:years,musicType:$("music-type").value});
}
function currentMode(){return $("new-form").querySelector("input[name=mode]:checked")?.value;}
function rawGoal(){return $("goal-kind").value==="bingo"?{kind:"bingo",size:Number($("bingo-size").value),free:$("bingo-free").checked}:{kind:"custom",count:$("custom-goal").valueAsNumber};}
function candidateCount(){return catalog?catalog.targets.filter(t=>S.matches(t,currentFilters())).length:0;}
function validGoal(){if(!catalog||records.length>=S.LIMIT)return false;try{S.goalSpec(rawGoal(),candidateCount());if($("selection-name").value.trim())S.name($("selection-name").value);return true;}catch{return false;}}
function updatePreview(){
    $("order-row").hidden=currentMode()!=="deep";
    const custom=$("goal-kind").value==="custom";$("custom-row").hidden=!custom;$("custom-goal").disabled=!custom;$("bingo-options").hidden=custom;
    const count=catalog?candidateCount():0;$("target-count").textContent=catalog?count+"曲":"—曲";$("custom-goal").max=String(count||1);
    if(!catalog){$("goal-note").textContent="";busyUI(busy);return;}
    const raw=rawGoal(),need=raw.kind==="bingo"?S.required(raw.size,raw.free):raw.count;
    $("goal-note").textContent=Number.isInteger(need)&&need>=1?("必要曲数："+need+"曲"+(count<need?"（対象楽曲が足りません）":"")):"1曲以上を指定してください。";
    busyUI(busy);
}
async function openNew(incoming=null,preselect=false){
    if(!ready||busy||records.length>=S.LIMIT)return;
    const g=++catalogGeneration;catalog=null;source=incoming;sourcePreselected=preselect;U.message("new-error","");$("selection-name").value=source?source.name:"";
    $("selection-source-note").hidden=!source;
    $("new-form").querySelector('input[value="easy"]').checked=true;$("round-order").value="random";$("music-type").value="all";$("goal-kind").value="bingo";$("bingo-size").value="3";$("bingo-free").checked=true;$("custom-goal").value="9";
    checks("unit-list",MusicData.UNITS.map(x=>x.name));checks("year-list",[]);
    $("catalog-status").textContent="楽曲データを読み込み中…";$("catalog-date").textContent="";$("new-dialog").showModal();updatePreview();
    try {
        const data=await MusicSelectionCatalog.load();if(g!==catalogGeneration||!$("new-dialog").open)return;
        if(source){
            const valid=new Set(SelectionLink.eligibleIds(source,data.songs,data.mode));
            const scoped=data.targets.filter(t=>valid.has(t.id));
            catalog={...data,targets:scoped,years:[...new Set(scoped.map(t=>t.publishedDate.slice(0,4)))].sort().reverse()};
            $("selection-source-note").textContent="引き継ぎ候補： "+scoped.length+"曲 / 現在対象外・不明： "+(source.ids.length-scoped.length)+"曲。元データは変更しません。"+(preselect?" ビンゴの楽曲は初期選択済みです。":" この範囲で選曲します。");
            $("goal-kind").value="custom";$("custom-goal").value=String(Math.max(1,preselect?scoped.length:Math.min(8,scoped.length)));
        }else catalog=data;
        checks("year-list",catalog.years);$("catalog-status").textContent=ChallengeState.labelMode(data.mode)+(data.mode==="confirmed"?"":"（正式な抽選範囲は未確認）");$("catalog-date").textContent="楽曲データ更新："+U.fmt(data.metadata.updatedAt);updatePreview();
    }catch(e){if(g===catalogGeneration&&$("new-dialog").open){$("catalog-status").textContent="確認失敗";U.message("new-error","楽曲データを読み込めません："+U.errorText(e),true);}}
}
function openAction(type,r){
    if(busy)return;action={type,r};U.message("action-error","");
    const labels={rename:["名前変更","新しい名前を指定してください。"],copy:["セレクションを複製","内容を新しい1件として保存します。元のデータは変更しません。"],delete:["セレクションを削除","「"+r.name+"」を削除します。元に戻せません。"]};
    $("action-title").textContent=labels[type][0];$("action-message").textContent=labels[type][1];
    $("action-name-row").hidden=type==="delete";$("action-name").required=type!=="delete";
    $("action-name").value=type==="copy"?ChallengeState.derivedName(r.name,"（複製）"):r.name;
    $("action-confirm").textContent=type==="delete"?"削除する":"確定";$("action-confirm").classList.toggle("ms-danger",type==="delete");$("action-dialog").showModal();
}
$("new-selection").onclick=()=>openNew();
$("new-cancel").onclick=()=>$("new-dialog").close();
$("action-cancel").onclick=()=>$("action-dialog").close();
for(const id of ["new-dialog","action-dialog"])$(id).addEventListener("cancel",e=>{if(busy)e.preventDefault();});
$("new-dialog").addEventListener("close",()=>{catalog=null;catalogGeneration++;busyUI(busy);});
$("new-form").addEventListener("input",updatePreview);$("new-form").addEventListener("change",updatePreview);
for(const [id,group,value] of [["units-all","unit-list",true],["units-none","unit-list",false],["years-all","year-list",true],["years-none","year-list",false]])$(id).onclick=()=>{$(group).querySelectorAll("input").forEach(x=>x.checked=value);updatePreview();};
$("new-form").onsubmit=async e=>{
    e.preventDefault();if(busy||!validGoal())return;
    const opts={name:$("selection-name").value,songs:catalog.songs,eligibilityMode:catalog.mode,creationFilters:currentFilters(),mode:currentMode(),order:$("round-order").value,goal:rawGoal(),sourceMetadata:catalog.metadata,...(source?{sourceScope:source.ids,preselected:sourcePreselected?source.ids:[]}:{})};
    const r=await perform(()=>DB.create(opts),"作成しました。",{dialog:$("new-dialog"),errorId:"new-error"});
    if(r)location.href=U.url(r.id);
};
$("action-form").onsubmit=async e=>{
    e.preventDefault();if(!action||busy)return;const {type,r}=action,v=$("action-name").value;
    const fn=type==="rename"?()=>DB.edit(r.id,r.revision,{name:v}):type==="copy"?()=>DB.duplicate(r.id,r.revision,{name:v}):()=>DB.remove(r.id,r.revision);
    await perform(fn,type==="rename"?"名前を変更しました。":type==="copy"?"複製しました。":"削除しました。",{dialog:$("action-dialog"),errorId:"action-error"});
};
let settingsChain=Promise.resolve();
for(const id of ["query","filter","sort","favorite-only"])$(id).addEventListener(id==="query"?"input":"change",()=>{
    if(ready)render();const f=managerFilters();
    settingsChain=settingsChain.catch(()=>{}).then(()=>DB.saveSettings("manager",f)).catch(e=>message("一覧の設定を保存できません："+U.errorText(e),true));
});
window.addEventListener("selection-data-changed",()=>{if(!busy)refresh();});
window.addEventListener("focus",()=>{if(!busy)refresh();});
window.addEventListener("pageshow",e=>{if(e.persisted&&!busy)refresh();});
(async()=>{
    try{const f=await DB.getSettings("manager");if(f){
        if(typeof f.query==="string")$("query").value=f.query.slice(0,80);
        if(["all","draft","completed"].includes(f.filter))$("filter").value=f.filter;
        if(["updatedAt","createdAt","selected"].includes(f.sort))$("sort").value=f.sort;
        $("favorite-only").checked=f.favoriteOnly===true;
    }}catch{}
    await refresh();const p=new URLSearchParams(location.search);
    if(ready&&p.get("new")==="1"){
        try{
            if(p.has("challenge")&&p.has("bingo"))throw Error("引き継ぎ元が不正です。");
            if(p.has("challenge")){
                if(!ChallengeState.validKey(p.get("challenge")))throw Error("チャレンジIDが不正です。");
                const scope=SelectionLink.challenge(await ChallengeStorage.get(p.get("challenge")),p.get("scope"));
                if(!scope.ids.length)throw Error("指定した達成状況の楽曲がありません。");
                await openNew(scope);
            }else if(p.has("bingo")){
                if(!ChallengeState.validKey(p.get("bingo")))throw Error("ビンゴIDが不正です。");
                await openNew(SelectionLink.bingo(BingoStorage.getCard(p.get("bingo"))),true);
            }else await openNew();
        }catch(e){message("引き継ぎ失敗："+U.errorText(e),true);}
    }
})();
})();
