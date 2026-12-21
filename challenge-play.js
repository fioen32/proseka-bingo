(() => {
"use strict";
const S=ChallengeState,DB=ChallengeStorage,U=ChallengeUI,{$,element:el,button:btn}=U;
const id=new URLSearchParams(location.search).get("id");
const batch=24;
let bundle=null,prefs=S.playPreferences(),initialized=false,limit=batch,busy=false,generation=0,statusTimer=null,ready=false;
let preferencesVersion=0,pendingPreferences=0,celebrationTimer=null;
let favoriteIds=null,favoriteKey=null,favoriteGeneration=0;
const titleFor=mid=>bundle?.targets.find(t=>t.id===mid)?.title||"対象外楽曲";
const isMarked=mid=>!!bundle&&Object.hasOwn(bundle.summary.marks,String(mid));
const canRecord=()=>ready&&bundle&&!bundle.record.endedAt&&!prefs.locked&&!busy;
function notify(message,error=false){
    clearTimeout(statusTimer);U.toast(message,error);
    if(message&&!error)statusTimer=setTimeout(()=>U.toast(""),4500);
}
function setButtons(){
    const available=!!bundle&&ready,can=!!canRecord();
    $("search-open").disabled=!available;
    $("outside").disabled=!can;$("undo").disabled=!can||!bundle?.summary.undoHead;
    $("lock").disabled=!available||busy;
    $("lock").textContent=prefs.locked?"ロック解除":"ロック";$("lock").setAttribute("aria-pressed",String(prefs.locked));
    $("finish").disabled=!available||busy||prefs.locked;
    $("play-lock-message").hidden=!available||(!prefs.locked&&!bundle.record.endedAt);
    if(available)$("play-lock-message").textContent=prefs.locked?"ロック中：記録操作は無効です。":"終了済み：再開すると記録できます。";
    for(const button of document.querySelectorAll("[data-register],[data-mark]"))button.disabled=!can;
    document.body.classList.toggle("ch-is-locked",prefs.locked);
}
function elapsedText(s){
    const d=Math.floor(s/86400),h=Math.floor(s/3600)%24,m=Math.floor(s/60)%60,seconds=s%60;
    return (d?d+"日 ":"")+h+"時間 "+m+"分 "+seconds+"秒";
}
function updateTime(){
    if(!bundle)return;
    $("elapsed").textContent=elapsedText(S.elapsed(bundle.record));
    $("today").textContent=S.todayCount(bundle.summary)+"曲";
}
function renderScore(){
    const {record:r}=bundle,c=r.counts;
    $("challenge-title").textContent=r.name;
    $("state-label").textContent=U.label(r);$("state-label").className="ch-badge "+S.status(r);
    $("mode-label").textContent="開始時："+S.labelMode(r.eligibilityMode);
    $("achieved").textContent=c.achieved+" / "+c.total+"曲";$("rate").textContent=U.rate(r);
    $("progress").replaceChildren(U.progress(r));$("plays").textContent=c.plays+"回";$("remaining").textContent=c.remaining+"曲";
    $("started").textContent=U.fmt(r.startedAt);$("ended").textContent=U.fmt(r.endedAt);$("updated").textContent=U.fmt(r.updatedAt);
    $("completed").textContent=U.fmt(r.firstCompletedAt);
    const next=S.nextMilestone(bundle.summary);
    $("next-milestone").textContent=next?"次の記念達成：あと "+next.count+"曲（"+next.label+"）":c.total&&c.achieved===c.total?"全曲達成！":"";
    $("image-link").href="challenge-result.html?id="+encodeURIComponent(id);
    for(const kind of ["remaining","achieved"])$("bingo-"+kind).href="create.html?new=1&challenge="+encodeURIComponent(id)+"&scope="+kind;
    for(const kind of ["remaining","achieved"])$("selection-"+kind).href="selection.html?new=1&challenge="+encodeURIComponent(id)+"&scope="+kind;
    for(const link of document.querySelectorAll("[data-stats-tab]"))link.href="challenge-stats.html?id="+encodeURIComponent(id)+"&tab="+link.dataset.statsTab;
    $("finish").textContent=r.endedAt?"チャレンジを再開":"チャレンジを終了";updateTime();
    $("challenge-overview").hidden=false;$("live-score").hidden=false;$("challenge-targets").hidden=false;
}
function addOption(select,value,label){const o=document.createElement("option");o.value=value;o.textContent=label;select.append(o);}
function setupFilters(){
    const units=$("play-unit");units.replaceChildren();addOption(units,"all","すべて");
    for(const u of MusicData.UNITS)addOption(units,u.name,u.name);
    const years=$("play-year");years.replaceChildren();addOption(years,"all","すべて");
    const distinct=[...new Set(bundle.targets.filter(t=>!t.removedAt).map(t=>String(t.publishedDate).slice(0,4)))].sort();
    for(const y of distinct)addOption(years,y,y+"年");
    if(prefs.year!=="all"&&!distinct.includes(prefs.year))prefs={...prefs,year:"all"};
}
function fillControls(){
    $("play-query").value=prefs.query;$("play-unit").value=prefs.unit;$("play-type").value=prefs.type;
    $("play-year").value=prefs.year;$("play-achievement").value=prefs.achievement;$("play-order").value=prefs.order;
    $("play-unplayed").checked=prefs.unplayedFirst;$("play-celebrate").checked=prefs.celebrate;
    $("grid-view").setAttribute("aria-pressed",String(prefs.view==="grid"));$("list-view").setAttribute("aria-pressed",String(prefs.view==="list"));
}
function updateFilterIndicator(){
    const n=[prefs.unit,prefs.type,prefs.year,prefs.achievement].filter(x=>x!=="all").length+Number(prefs.unplayedFirst)+Number(prefs.selectionOnly&&!!favoriteIds);
    $("filter-indicator").textContent=n?"（"+n+"件適用）":"";
}
function savePrefs(){
    const version=++preferencesVersion;pendingPreferences++;
    // Capture values immediately; concurrent record commits merge into the latest record.
    DB.savePlayPreferences(id,structuredClone(prefs)).catch(error=>{
        if(version===preferencesVersion)notify("表示設定を保存できませんでした："+U.errorMessage(error),true);
    }).finally(()=>{pendingPreferences--;});
}
function changePrefs(patch,{reset=true,sync=false}={}){
    if(!initialized||!bundle)return;
    prefs=S.playPreferences({...prefs,...patch});
    if(reset)limit=batch;
    if(sync)fillControls();
    renderList();renderMemory();setButtons();savePrefs();
}
function remember(){
    const query=prefs.query.trim();
    if(!query)return;
    prefs=S.rememberSearch(prefs,query);renderHistory();savePrefs();
}
function renderHistory(){
    const history=$("search-history");history.replaceChildren();
    for(const text of prefs.searchHistory){
        const b=btn(text,()=>{changePrefs({query:text},{sync:true});$("play-query").focus();},"ch-chip");
        b.title=text;history.append(b);
    }
    $("search-memory").hidden=!prefs.searchHistory.length;
}
function renderMemory(){
    renderHistory();
    const holder=$("recent-plays");holder.replaceChildren();
    const seen=new Set();
    for(const e of (bundle?.summary.recent||[])){
        if(seen.has(e.musicId))continue;
        seen.add(e.musicId);
        const song=bundle.targets.find(m=>m.id===e.musicId&&!m.removedAt);
        const item=el("div",undefined,"ch-recent-item");
        item.append(el("span",song?song.title:"対象外楽曲"));
        const b=btn("+1回",()=>recordPlay(song?.id??null),"ch-chip ch-recent-add");b.dataset.register="1";
        b.setAttribute("aria-label",(song?song.title:"対象外楽曲")+" を1回登録");
        item.append(b);holder.append(item);
        if(seen.size===5)break;
    }
    $("recent-section").hidden=!holder.children.length;
}
function songItem(song){
    const mid=song.id,marked=isMarked(mid),count=bundle.summary.appearances[String(mid)]||0;
    const item=el("article",undefined,"ch-song ch-play-song"+(marked?" is-achieved":""));
    const card=el("button",undefined,"ch-song-hit");card.type="button";card.dataset.mark=String(mid);card.dataset.focus="mark-"+mid;
    card.setAttribute("aria-label",song.title+"："+(marked?"達成解除":"初達成として登録"));
    card.title=marked?"達成のみ解除（プレイ回数は変更しません）":"初達成・プレイ1回登録";
    const art=el("div",undefined,"ch-art"),img=document.createElement("img");img.loading="lazy";img.decoding="async";img.alt="";img.src=MusicData.jacketUrl(song);
    img.addEventListener("error",()=>{img.remove();art.append(el("span","画像なし"));},{once:true});art.append(img);
    if(marked)art.append(el("span","✓","ch-mark"));
    const copy=el("div",undefined,"ch-song-copy");copy.append(el("strong",song.title),el("span",song.unit,"ch-muted"),el("span",marked?"✓ 達成済み":"未達成","ch-achievement-label"));
    if(favoriteKey===prefs.selectionId&&favoriteIds?.has(mid))copy.append(el("span","★ 推し曲","ch-achievement-label"));
    card.append(art,copy);
    card.onclick=()=>{if(!canRecord())return;if(isMarked(mid)){
        if(confirm("「"+song.title+"」の達成を解除しますか？ プレイ回数・出現回数は残ります。"))mutate("clearMark",mid);
    }else recordPlay(mid);};
    const footer=el("div",undefined,"ch-song-footer");
    const countLabel=el("span",count+"回","ch-appearance-count");countLabel.title="楽曲の出現回数";
    const add=btn(marked?"+1回":count?"+1回・再達成":"初達成",()=>recordPlay(mid),"btn ch-register-btn");
    add.dataset.register=String(mid);add.dataset.focus="play-"+mid;add.setAttribute("aria-label",song.title+" "+(marked?"出現1回を登録":"出現1回と達成を登録"));
    footer.append(countLabel,add);item.append(card,footer);return item;
}
function renderList(){
    if(!bundle)return;
    const grid=$("target-preview"),active=document.activeElement?.dataset?.focus;
    let rows=S.filterTargets(bundle.targets,bundle.summary,prefs);
    if(prefs.selectionOnly&&favoriteKey===prefs.selectionId&&favoriteIds)rows=rows.filter(t=>favoriteIds.has(t.id));
    grid.className="ch-songs"+(prefs.view==="list"?" ch-song-list":"");
    grid.replaceChildren(...rows.slice(0,limit).map(songItem));
    $("target-count").textContent=Math.min(limit,rows.length)+" / "+rows.length+"曲を表示（全対象 "+bundle.record.counts.total+"曲）";
    $("more-targets").hidden=limit>=rows.length;$("no-targets").hidden=rows.length!==0;
    updateFilterIndicator();
    if(active){const next=[...grid.querySelectorAll("[data-focus]")].find(x=>x.dataset.focus===active);if(next&&!next.disabled)next.focus({preventScroll:true});}
}
function render(){renderScore();renderList();renderMemory();setButtons();}
async function load(markOpened=false,clearMessage=true){
    const g=++generation;
    try{
        if(markOpened)await DB.opened(id);
        const result=await DB.get(id);if(g!==generation)return false;
        const oldTargetKey=bundle?.targets.filter(t=>!t.removedAt).map(t=>t.id).join(",");bundle=result;ready=true;
        if(!initialized){
            // Keep previous Phase 9-1 records, initialize only the new presentation settings.
            prefs=S.playPreferences(bundle.record.preferences?.play);
            setupFilters();fillControls();initialized=true;
        }else{
            const persisted=S.playPreferences(bundle.record.preferences?.play);
            if(!pendingPreferences&&JSON.stringify(persisted)!==JSON.stringify(prefs)){prefs=persisted;setupFilters();fillControls();}
            if(oldTargetKey!==bundle.targets.filter(t=>!t.removedAt).map(t=>t.id).join(",")){setupFilters();fillControls();checkUpdates();}
        }
        render();
        if(favoriteKey!==prefs.selectionId||markOpened)refreshFavorites();
        if(clearMessage)notify("");
        return true;
    }catch(error){
        if(g!==generation)return false;
        bundle=null;ready=false;
        $("challenge-overview").hidden=true;$("live-score").hidden=true;$("challenge-targets").hidden=true;
        setButtons();notify(U.errorMessage(error),true);return false;
    }
}
async function mutate(kind,musicId=null,refEventId=null){
    if(!bundle||busy||!ready||prefs.locked)return;
    if(!["finish","resume"].includes(kind)&&bundle.record.endedAt)return;
    const r=bundle.record,wasMarked=musicId!==null&&isMarked(musicId),previousComplete=r.counts.total>0&&r.counts.achieved===r.counts.total;
    const label=kind==="clearMark"?titleFor(musicId):musicId===null?"対象外楽曲":titleFor(musicId);
    const beforeBadges=new Set(Object.keys(bundle.summary.badges||{}));
    const operationId=S.uid(),focusKey=document.activeElement?.dataset?.focus;
    busy=true;setButtons();notify("");
    try{
        await DB.append(id,r.revision,{kind,musicId,refEventId,operationId});
        const ok=await load(false,false);if(!ok)return;
        if(kind==="play"){
            if(prefs.query.trim())remember();
            let message=label+"："+(musicId!==null&&!wasMarked?"達成登録しました！":"+1回 記録しました。");
            if(!previousComplete&&bundle.record.counts.total>0&&bundle.record.counts.achieved===bundle.record.counts.total){
                message="全曲達成！ おめでとうございます！";
            }
            const earned=Object.values(bundle.summary.badges||{}).filter(b=>!beforeBadges.has(b.key));
            if(prefs.celebrate){
                if(earned.length)message+=" 🎉 "+earned.map(x=>x.label).join("・");
                if(musicId!==null&&!wasMarked)animateAchievement(earned.length>0,!previousComplete&&bundle.record.counts.achieved===bundle.record.counts.total);
            }
            notify(message);
        }else if(kind==="clearMark")notify(label+"：達成を解除しました（回数は維持）。");
        else if(kind==="cancel")notify("直前の記録を取り消しました。");
        else notify(kind==="finish"?"チャレンジを終了しました。":"チャレンジを再開しました。");
    }catch(error){await load(false,false);notify(U.errorMessage(error),true);}
    finally{
        busy=false;setButtons();
        if(focusKey&&document.activeElement===document.body){
            const next=[...document.querySelectorAll("[data-focus]")].find(x=>x.dataset.focus===focusKey&&!x.disabled);
            next?.focus({preventScroll:true});
        }
    }
}
function animateAchievement(milestone,full){
    clearTimeout(celebrationTimer);
    const score=$("live-score");score.classList.remove("ch-celebrate","ch-celebrate-special","ch-celebrate-full");
    // Re-start only after a deliberate new achievement. Reduced-motion CSS disables it.
    void score.offsetWidth;score.classList.add(full?"ch-celebrate-full":milestone?"ch-celebrate-special":"ch-celebrate");
    celebrationTimer=setTimeout(()=>score.classList.remove("ch-celebrate","ch-celebrate-special","ch-celebrate-full"),1500);
}
async function checkUpdates(){
    if(!bundle)return;
    const field=$("new-catalog-notice");
    try{
        const catalog=await ChallengeMusic.loadCatalog();if(!bundle)return;
        const diff=S.catalogPlan(bundle.targets,catalog.songs,catalog.mode);
        field.replaceChildren();
        if(diff.add.length||diff.remove.length){
            field.append(document.createTextNode("対象の変更候補：追加 "+diff.add.length+"曲 / 対象外 "+diff.remove.length+"曲。 "));
            const link=el("a","確認する");link.href="challenge-stats.html?id="+encodeURIComponent(id)+"&tab=catalog";field.append(link);
            field.hidden=false;
        }else field.hidden=true;
    }catch{field.hidden=true;}
}
function recordPlay(mid){if(canRecord())mutate("play",mid);}
function undo(){
    if(!canRecord()||!bundle.summary.undoHead)return;
    const e=bundle.summary.undoHead;
    mutate("cancel",null,e.id);
}
function focusSearch(){
    if(!ready)return;
    const input=$("play-query");
    input.focus({preventScroll:true});
    input.scrollIntoView({block:"center",behavior:"auto"});
}
$("play-query").addEventListener("input",e=>changePrefs({query:e.target.value}));
$("play-search-form").onsubmit=e=>{e.preventDefault();remember();};
$("clear-query").onclick=()=>{changePrefs({query:""},{sync:true});focusSearch();};
$("clear-search-history").onclick=()=>changePrefs({searchHistory:[]},{reset:false});
for(const [element,key] of [["play-unit","unit"],["play-type","type"],["play-year","year"],["play-achievement","achievement"],["play-order","order"]])$(element).onchange=e=>changePrefs({[key]:e.target.value});
$("play-unplayed").onchange=e=>changePrefs({unplayedFirst:e.target.checked});
$("play-celebrate").onchange=e=>changePrefs({celebrate:e.target.checked},{reset:false});
$("unachieved-shortcut").onclick=()=>{changePrefs({query:"",unit:"all",type:"all",year:"all",achievement:"unachieved",selectionOnly:false},{sync:true});$("favorite-only-songs").checked=false;$("target-preview").scrollIntoView({block:"start"});};
$("grid-view").onclick=()=>changePrefs({view:"grid"},{reset:false,sync:true});
$("list-view").onclick=()=>changePrefs({view:"list"},{reset:false,sync:true});
$("reset-filters").onclick=()=>{changePrefs({query:"",unit:"all",type:"all",year:"all",achievement:"all",order:"date",unplayedFirst:false,selectionOnly:false},{sync:true});$("favorite-only-songs").checked=false;};
async function refreshFavorites(){
 if(!bundle)return;
 const g=++favoriteGeneration,key=prefs.selectionId;
 try{
    const rows=(await MusicSelectionStorage.list()).filter(r=>r.status==="completed");
    if(g!==favoriteGeneration||key!==prefs.selectionId)return;
    let set=null,missing=false;
    if(key){
        if(rows.some(r=>r.id===key))try{set=SelectionLink.favorites(await MusicSelectionStorage.get(key));}catch{missing=true;}
        else missing=true;
    }
    if(g!==favoriteGeneration||key!==prefs.selectionId)return;
    const select=$("favorite-selection");select.replaceChildren();addOption(select,"","表示しない");
    for(const r of rows)addOption(select,r.id,r.name+"（"+r.counts.selected+"曲）");
    if(missing)addOption(select,key,"保存元が見つかりません");
    select.value=key||"";favoriteIds=set;favoriteKey=key;
    $("favorite-only-songs").disabled=!set;$("favorite-only-songs").checked=!!set&&prefs.selectionOnly;
    $("favorite-status").textContent=missing?"セレクションが見つかりません。推し曲フィルターを適用せず全対象を表示します。":set?"この挑戦に含まれる推し曲："+bundle.targets.filter(t=>!t.removedAt&&set.has(t.id)).length+"曲。達成・プレイ記録は変わりません。":"完成済みセレクションを選択できます。";
 }catch{
    if(g!==favoriteGeneration)return;
    favoriteIds=null;favoriteKey=key;$("favorite-only-songs").disabled=true;$("favorite-only-songs").checked=false;$("favorite-status").textContent="推し曲を読み込めません。通常の楽曲一覧を表示します。";
 }
 renderList();setButtons();
}
$("favorite-selection").onchange=async()=>{favoriteIds=null;favoriteKey=null;changePrefs({selectionId:$("favorite-selection").value||null,selectionOnly:false});await refreshFavorites();};
$("favorite-only-songs").onchange=()=>changePrefs({selectionOnly:$("favorite-only-songs").checked});
window.addEventListener("selection-data-changed",refreshFavorites);
window.addEventListener("focus",refreshFavorites);
$("more-targets").onclick=()=>{limit+=batch;renderList();setButtons();};
$("outside").onclick=()=>recordPlay(null);
$("undo").onclick=undo;
$("lock").onclick=()=>{if(!busy&&ready){changePrefs({locked:!prefs.locked},{reset:false});notify(prefs.locked?"画面をロックしました。":"ロックを解除しました。");}};
$("search-open").onclick=focusSearch;
$("finish").onclick=()=>{
    if(!bundle||busy||prefs.locked)return;
    const kind=bundle.record.endedAt?"resume":"finish";
    if(confirm(kind==="finish"?"チャレンジを終了しますか？ 保存済みの記録は維持されます。":"保存済みの進捗を引き継いで再開しますか？"))mutate(kind);
};
$("fullscreen").onclick=async()=>{
    try{
        if(document.fullscreenElement){await document.exitFullscreen();}
        else if(document.documentElement.requestFullscreen){await document.documentElement.requestFullscreen();}
        else notify("この端末は全画面表示に対応していません。通常表示で利用できます。",true);
    }catch{notify("全画面表示を開始できませんでした。通常表示で利用できます。",true);}
};
document.addEventListener("fullscreenchange",()=>$("fullscreen").textContent=document.fullscreenElement?"全画面を終了":"全画面表示");
document.addEventListener("keydown",e=>{
    const typing=e.target instanceof HTMLElement&&(e.target.matches("input,textarea,select")||e.target.isContentEditable);
    if(e.key==="Escape"&&e.target===$("play-query")){$("play-query").blur();return;}
    if(typing||e.isComposing||e.repeat)return;
    if(e.key==="/"&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&ready){e.preventDefault();focusSearch();}
    else if(e.key.toLowerCase()==="z"&&(e.ctrlKey||e.metaKey)&&!e.shiftKey&&!e.altKey&&canRecord()&&bundle.summary.undoHead){e.preventDefault();undo();}
});
window.addEventListener("challenge-data-changed",()=>{if(!busy)load(false,false);});
window.addEventListener("focus",()=>{if(!busy)load(false,false);});
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&!busy)load(false,false);});
setInterval(()=>{if(bundle&&!document.hidden)updateTime();},1000);
load(true).then(ok=>{if(ok)checkUpdates();});
})();
