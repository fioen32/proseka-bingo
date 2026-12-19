(() => {
"use strict";
const S=ChallengeState, DB=ChallengeStorage, U=ChallengeUI, {$,element:el,button:btn}=U;
let records=[],busy=false,ready=false,catalog=null,action=null,catalogGeneration=0,refreshGeneration=0,prefsLoaded=false;
function showInline(id,message){const e=$(id);e.textContent=message;e.hidden=!message;}
function setBusy(value){
    busy=value;
    $("new-challenge").disabled=busy||!ready||records.length>=S.LIMIT;
    $("new-confirm").disabled=busy||!catalog;
    $("new-cancel").disabled=busy;
    $("action-confirm").disabled=busy;
    $("action-cancel").disabled=busy;
    $("challenge-list").querySelectorAll("button").forEach(b=>b.disabled=busy||!ready||b.dataset.atLimit==="true");
}
function currentFilters(){return {query:$("query").value,filter:$("filter").value,sort:$("sort").value,favoriteOnly:$("favorite-only").checked};}
function render(){
    $("saved-count").textContent=records.length+" / "+S.LIMIT+"件";
    $("active-count").textContent=records.filter(r=>!r.endedAt).length+"件";
    const filtered=S.ordered(records,currentFilters()), container=$("challenge-list");container.replaceChildren();
    if(!records.length){const box=el("div",undefined,"panel ch-empty");box.append(el("h2","チャレンジはまだありません"),el("p","新規作成から最初のチャレンジを始めましょう。"));container.append(box);}
    else if(!filtered.length){container.append(el("p","条件に一致するチャレンジがありません。","panel ch-empty"));}
    for(const r of filtered){
        const card=el("article",undefined,"panel ch-card"), header=el("div",undefined,"ch-card-header");
        const status=el("span",U.label(r),"ch-badge "+S.status(r));header.append(status);
        const favorite=btn(r.favorite?"★":"☆",()=>changeFavorite(r),"btn ch-star");
        favorite.setAttribute("aria-label",r.name+" のお気に入り"+(r.favorite?"解除":"登録"));favorite.setAttribute("aria-pressed",String(r.favorite));header.append(favorite);
        const amount=el("div",undefined,"ch-card-numbers");amount.append(el("strong",r.counts.achieved+" / "+r.counts.total+"曲"),el("strong",U.rate(r)));
        const tag=el("p",S.labelMode(r.eligibilityMode)+(r.endedAt?" · 終了 "+U.fmt(r.endedAt):""),"ch-muted");
        const actions=el("div",undefined,"ch-card-actions");
        const link=el("a",r.endedAt?"記録を見る":"続きから","btn btn-primary");link.href=U.url(r.id);actions.append(link);
        const details=el("details",undefined,"ch-actions");const trigger=el("summary","管理");details.append(trigger);
        const menu=el("div",undefined,"ch-menu");
        menu.append(btn("名前変更",()=>openAction("rename",r)),btn("複製",()=>openAction("copy",r)),
            btn("再挑戦",()=>openAction("retry",r)),btn(r.endedAt?"再開":"終了する",()=>openAction(r.endedAt?"resume":"finish",r)),
            btn("削除",()=>openAction("delete",r),"btn ch-danger"));
        if(records.length>=S.LIMIT)for(const b of menu.children)if(["複製","再挑戦"].includes(b.textContent)){b.dataset.atLimit="true";b.disabled=true;}
        details.append(menu);actions.append(details);
        card.append(header,el("h2",r.name),tag,amount,U.progress(r),el("p","総プレイ "+r.counts.plays+"回 · 残り "+r.counts.remaining+"曲","ch-muted"),
            el("p","最終保存："+U.fmt(r.updatedAt),"ch-muted ch-date"),actions);container.append(card);
    }
    if(records.length>=S.LIMIT){const p=el("p","保存上限に達しました。不要なチャレンジを手動で削除してください。","panel");container.prepend(p);}
    container.setAttribute("aria-busy","false");setBusy(busy);
}
async function refresh(){
    const gen=++refreshGeneration;
    try{const result=await DB.list();if(gen!==refreshGeneration)return;records=result;ready=true;render();}
    catch(error){if(gen!==refreshGeneration)return;ready=false;setBusy(busy);$("challenge-list").setAttribute("aria-busy","false");U.toast("保存データの読み込みに失敗："+U.errorMessage(error),true);}
}
async function execute(fn,message,{close=null,errorId=null}={}){
    if(busy)return;setBusy(true);U.toast("");
    try{const result=await fn();if(close)close.close();await refresh();U.toast(message);return result;}
    catch(error){if(errorId)showInline(errorId,U.errorMessage(error));else U.toast(U.errorMessage(error),true);await refresh();}
    finally{setBusy(false);}
}
function changeFavorite(r){execute(()=>DB.edit(r.id,r.revision,{favorite:!r.favorite}),r.favorite?"お気に入りを解除しました。":"お気に入りに登録しました。");}
async function newDialog(){
    if(!ready||busy||records.length>=S.LIMIT)return;
    const gen=++catalogGeneration;catalog=null;setBusy(false);showInline("new-error","");
    $("catalog-status").textContent="選曲対象を確認中…";$("catalog-count").textContent="—曲";$("catalog-date").textContent="";
    $("challenge-name").value="";const dialog=$("new-dialog");dialog.showModal();$("challenge-name").focus();
    try{
        const data=await ChallengeMusic.loadCatalog();
        if(gen!==catalogGeneration||!dialog.open)return;
        catalog=data;$("catalog-status").textContent=S.labelMode(data.mode)+(data.mode==="confirmed"?"":"（正式な抽選範囲は未確認）");
        $("catalog-count").textContent=data.targets.length+"曲";$("catalog-date").textContent="楽曲データ更新："+U.fmt(data.metadata.updatedAt);
        setBusy(false);
    }catch(error){if(gen===catalogGeneration&&dialog.open)showInline("new-error","楽曲データを読み込めません："+U.errorMessage(error));}
}
function openAction(type,r){
    if(busy)return;action={type,r};showInline("action-error","");
    const labels={rename:["チャレンジ名を変更","新しい名前を入力してください。"],copy:["チャレンジを複製","新しい1件として保存します。元の記録は変更しません。"],retry:["再挑戦","元の記録と対象曲を残し、達成数・プレイ回数0の新しいチャレンジを作成します。"],finish:["チャレンジを終了","記録は保持されます。再開するまでプレイ登録はできません。"],resume:["チャレンジを再開","保存済みの進捗を引き継いで再開します。"],delete:["チャレンジを削除","「"+r.name+"」を削除します。記録は元に戻せません。"]};
    $("action-title").textContent=labels[type][0];$("action-message").textContent=labels[type][1];
    $("action-name-row").hidden=!["rename","copy","retry"].includes(type);$("action-name").required=!$("action-name-row").hidden;
    $("action-name").value=type==="rename"?r.name:S.derivedName(r.name,type==="copy"?"（複製）":"（再挑戦）");
    $("copy-mode-row").hidden=type!=="copy";$("copy-history").checked=true;
    $("action-confirm").textContent=type==="delete"?"削除する":"確定";
    $("action-confirm").classList.toggle("ch-danger",type==="delete");
    $("action-dialog").showModal();
}
$("new-challenge").onclick=newDialog;
$("new-cancel").onclick=()=>$("new-dialog").close();
$("action-cancel").onclick=()=>$("action-dialog").close();
for(const id of ["new-dialog","action-dialog"])$(id).addEventListener("cancel",e=>{if(busy)e.preventDefault();});
$("new-dialog").addEventListener("close",()=>{catalog=null;catalogGeneration++;setBusy(busy);});
$("new-form").onsubmit=async e=>{
    e.preventDefault();if(!catalog||busy)return;
    const payload={name:$("challenge-name").value,songs:catalog.songs,mode:catalog.mode,metadata:catalog.metadata};
    const r=await execute(()=>DB.create(payload),"チャレンジを作成しました。",{close:$("new-dialog"),errorId:"new-error"});
    if(r)location.href=U.url(r.id);
};
$("action-form").onsubmit=async e=>{
    e.preventDefault();if(!action||busy)return;const {type,r}=action,v=$("action-name").value;
    let fn, msg;
    if(type==="rename"){fn=()=>DB.edit(r.id,r.revision,{name:v});msg="名前を変更しました。";}
    else if(type==="copy"||type==="retry"){fn=()=>DB.duplicate(r.id,r.revision,{withHistory:type==="copy"&&$("copy-history").checked,name:v});msg=type==="copy"?"複製しました。":"新しい挑戦を作成しました。";}
    else if(type==="delete"){fn=()=>DB.remove(r.id,r.revision);msg="削除しました。";}
    else{fn=()=>DB.append(r.id,r.revision,{kind:type});msg=type==="finish"?"チャレンジを終了しました。":"チャレンジを再開しました。";}
    await execute(fn,msg,{close:$("action-dialog"),errorId:"action-error"});
};
for(const key of ["query","filter","sort","favorite-only"])$(key).addEventListener(key==="query"?"input":"change",()=>{
    if(ready)render();
    if(prefsLoaded)DB.saveSettings("manager",currentFilters()).catch(error=>U.toast("表示設定を保存できません："+U.errorMessage(error),true));
});
window.addEventListener("challenge-data-changed",()=>{if(!busy)refresh();});
window.addEventListener("focus",()=>{if(!busy)refresh();});
(async()=>{
    try{const p=await DB.getSettings("manager");if(p){$("query").value=typeof p.query==="string"?p.query.slice(0,80):"";
        if(["all","playing","ended","complete"].includes(p.filter))$("filter").value=p.filter;
        if(["createdAt","updatedAt","rate"].includes(p.sort))$("sort").value=p.sort;
        $("favorite-only").checked=p.favoriteOnly===true;}}
    catch(error){U.toast(U.errorMessage(error),true);}
    prefsLoaded=true;await refresh();
    if(new URLSearchParams(location.search).get("new")==="1"&&ready&&records.length<S.LIMIT)newDialog();
})();
})();
