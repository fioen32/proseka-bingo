(() => {
"use strict";
const $=id=>document.getElementById(id);
const free=$("free"), preview=$("preview");
let size=3,cells=[],locked=new Set(),pool=[],byId=new Map(),allMusic=[],eligibleMusic=[],eligibleIds=new Set(),target=null,limit=60;
let swapping=false,source=null,dragSource=null;
const past=[],future=[];let last=null,ready=false;let draftId=Session.id(), importedImageSettings, draftRevision, draftExists=false, editOf, draftCreatedAt, draftFavorite=false, draftSongs=new Map(),selectionScope=null;
function snapshot(){return {size,free:cells.includes("FREE"),cells:cells.slice(),locked:[...locked].sort((a,b)=>a-b),selectionScope:selectionScope?structuredClone(selectionScope):null};}
function historyUI(){ $("undo").disabled=!past.length;$("redo").disabled=!future.length;$("history-status").textContent=`取り消し：${past.length} / やり直し：${future.length}`; }
function record(){const next=snapshot();if(last&&JSON.stringify(last)!==JSON.stringify(next)){past.push(last);if(past.length>50)past.shift();future.length=0;}last=next;historyUI();saveDraft();}
function syncSettings(){document.querySelectorAll('input[name="size"]').forEach(x=>x.checked=Number(x.value)===size);free.checked=cells.includes("FREE");$("free-note").textContent=!free.checked?"すべてのマスに楽曲を配置します。":size===4?"中央4マスからランダムに1マスを選びます。":"中央のマスをFREEにします。";}
function restore(state){size=state.size;cells=state.cells.slice();locked=new Set(state.locked);selectionScope=ChallengeLink.cleanScope(state.selectionScope);target=null;stopSwap();syncSettings();last=snapshot();$("draw-status").textContent="";updateFilters();render();}
function undo(){if(!past.length)return;future.push(snapshot());restore(past.pop());}
function redo(){if(!future.length)return;past.push(snapshot());restore(future.pop());}
$("undo").onclick=undo;$("redo").onclick=redo;
$("initialize-card").onclick=()=>{if(!confirm("カードを3×3・FREEありの初期状態に戻しますか？"))return;size=3;cells=Bingo.create(3,true);locked.clear();target=null;stopSwap();syncSettings();$("draw-status").textContent="カードを初期化しました。";render();};
document.addEventListener("keydown",e=>{if(!(e.ctrlKey||e.metaKey)||e.altKey||e.isComposing||e.target.closest?.("input,textarea,select,[contenteditable]" )||$("cell-menu").open)return;const k=e.key.toLowerCase();if(k==="z"||k==="y"){e.preventDefault();if(k==="y"||e.shiftKey)redo();else undo();}});
function validCandidate(id,scope=selectionScope){return eligibleIds.has(id)&&ChallengeLink.accepts(byId.get(id),scope);}
function movable(i){return canPick(i);}
function exchange(a,b){if(a===b||!movable(a)||!movable(b)||(!Number.isInteger(cells[a])&&!Number.isInteger(cells[b])))return false;[cells[a],cells[b]]=[cells[b],cells[a]];target=null;source=null;return true;}
function swapClick(i){if(!movable(i)){ $("swap-status").textContent="固定・FREEマスは交換できません。";return;}if(source===i){source=null;render();return;}if(source===null){if(!Number.isInteger(cells[i]))return;source=i;render();return;}const ok=exchange(source,i);render();if(ok)$("swap-status").textContent="位置を交換しました。続けて交換できます。";}
function stopSwap(){swapping=false;source=null;dragSource=null;}
$("swap-mode").onclick=()=>{swapping=!swapping;source=null;target=null;render();};
$("shuffle").onclick=()=>{stopSwap();const indices=cells.map((x,i)=>i).filter(i=>movable(i)&&Number.isInteger(cells[i]));const values=indices.map(i=>cells[i]);for(let i=values.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[values[i],values[j]]=[values[j],values[i]];}indices.forEach((i,j)=>cells[i]=values[j]);target=null;render();$("swap-status").textContent=indices.length<2?"交換可能な楽曲が2曲未満です。":"配置をシャッフルしました。";};
function canPick(i){return Number.isInteger(i)&&i>=0&&i<cells.length&&cells[i]!=="FREE"&&!locked.has(i);}
function openMenu(i){
 const m=byId.get(cells[i])||draftSongs.get(cells[i]);if(!Number.isInteger(cells[i]))return;
 const dialog=$("cell-menu");$("menu-title").textContent=`${i+1}マス目：${m?.title||"楽曲 ID "+cells[i]}`;
 $("menu-lock").textContent=locked.has(i)?"固定解除":"楽曲を固定";
 for(const id of ["menu-redraw","menu-change","menu-delete"])$(id).disabled=locked.has(i);
 $("menu-lock").onclick=()=>{if(locked.has(i))locked.delete(i);else locked.add(i);if(target===i)target=null;dialog.close();render();};
 $("menu-redraw").onclick=()=>{if(!canPick(i))return;const used=new Set(cells);const choices=pool.filter(m=>!used.has(m.id));if(!choices.length){$("menu-status").textContent="変更できる抽選対象曲がありません。";return;}cells[i]=choices[Math.floor(Math.random()*choices.length)].id;target=null;dialog.close();render();$("draw-status").textContent="1曲を再抽選しました。";};
 $("menu-change").onclick=()=>{if(!canPick(i))return;target=i;dialog.close();render();$("query").focus();};
 $("menu-delete").onclick=()=>{if(!canPick(i))return;cells[i]=null;target=null;dialog.close();render();};
 $("menu-status").textContent="";dialog.showModal();
}
$("menu-close").onclick=()=>$("cell-menu").close();
$("cancel-pick").onclick=()=>{target=null;render();};
function render(){
 $("swap-mode").setAttribute("aria-pressed",String(swapping));$("swap-mode").textContent=swapping?"位置交換を終了":"位置交換モード";
 $("swap-status").textContent=swapping?(source===null?"交換元の楽曲を選択してください。":"交換先を選択してください。同じマスで解除できます。"):"PCではドラッグでも交換できます。";

 const selected=cells.filter(x=>Number.isInteger(x)).length;
 const remaining=cells.filter(x=>x===null).length;
 $("needed").textContent=selected+remaining;
 $("counts").textContent=`選択済み：${selected}曲 / 残り：${remaining}曲`;
 preview.style.setProperty("--size",size);
 preview.replaceChildren(...cells.map((value,i)=>{
  const cell=document.createElement("div"); cell.className="bingo-cell preview-cell";
  const m=byId.get(value)||draftSongs.get(value);
  if(Number.isInteger(value)&&!validCandidate(value))cell.classList.add("ineligible-cell");
  if(value==="FREE"){cell.classList.add("free");cell.textContent="FREE";}
  else if(value===null){cell.classList.add("empty");cell.textContent="＋ 未選択";}
  else if(!m){cell.classList.add("empty");cell.textContent="対象外・不明 ID "+value;}
  else {
   cell.classList.add("filled");
   const art=document.createElement("div");art.className="cell-art";
   const img=document.createElement("img");img.draggable=false;img.alt="";img.loading="lazy";img.src=MusicData.jacketUrl(m);
   img.addEventListener("error",()=>{art.replaceChildren(document.createTextNode("画像なし"));},{once:true});art.append(img);
   if(locked.has(i)){const lock=document.createElement("span");lock.className="cell-lock";lock.textContent="🔒";lock.setAttribute("aria-label","固定");art.append(lock);}
   const title=document.createElement("div");title.className="cell-title";title.textContent=m.title;
   const unit=document.createElement("div");unit.className="cell-unit";unit.textContent=m.unit;
   const color=MusicData.UNITS.find(u=>u.name===m.unit)?.color||"#999";unit.style.borderLeftColor=color;
   cell.append(art,title,unit);
  }
  if(value===null){cell.tabIndex=0;cell.setAttribute("role","button");cell.classList.toggle("target-cell",target===i);cell.setAttribute("aria-pressed",String(target===i));const choose=()=>{if(swapping){swapClick(i);return;}target=i;render();$("pick-status").textContent=`${i+1}マス目に配置する楽曲を選択してください。`;};cell.addEventListener("click",choose);cell.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();choose();}});}
  if(Number.isInteger(value)){cell.tabIndex=0;cell.setAttribute("role","button");cell.classList.toggle("target-cell",target===i);cell.addEventListener("click",()=>swapping?swapClick(i):openMenu(i));cell.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();if(swapping)swapClick(i);else openMenu(i);}});}
  cell.classList.toggle("swap-source",source===i);
  if(movable(i)){
   if(m){cell.draggable=true;cell.addEventListener("dragstart",e=>{dragSource=i;e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain",String(i));});cell.addEventListener("dragend",()=>{dragSource=null;preview.querySelectorAll(".drop-target").forEach(x=>x.classList.remove("drop-target"));});}
   cell.addEventListener("dragover",e=>{if(dragSource!==null&&dragSource!==i&&movable(dragSource)){e.preventDefault();e.dataTransfer.dropEffect="move";cell.classList.add("drop-target");}});
   cell.addEventListener("dragleave",()=>cell.classList.remove("drop-target"));
   cell.addEventListener("drop",e=>{e.preventDefault();const a=dragSource;dragSource=null;if(exchange(a,i)){render();$("swap-status").textContent="位置を交換しました。";}else cell.classList.remove("drop-target");});
  }
  cell.setAttribute("aria-label",`${i+1}マス目：${value==="FREE"?"FREE":m?m.title+(locked.has(i)?"、固定":""):"未選択"}`);return cell;
 }));
 if(target!==null&&!canPick(target))target=null;
 renderPicker();
 record();
}
function reset(){stopSwap();size=Number(document.querySelector('input[name="size"]:checked').value);cells=Bingo.create(size,free.checked);locked.clear();target=null;$("draw-status").textContent="";$("free-note").textContent=!free.checked?"すべてのマスに楽曲を配置します。":size===4?"中央4マスからランダムに1マスを選びます。":"中央のマスをFREEにします。";render();}
document.querySelectorAll('input[name="size"],#free').forEach(input=>input.addEventListener("change",()=>{if(cells.some(Number.isInteger)&&!confirm("設定を変更すると配置済み楽曲が解除されます。変更しますか？")){syncSettings();return;}reset();}));
function draw(all){
 if(!ready)return;
 stopSwap();render();
 try {
  const base=all?cells.map((x,i)=>x==="FREE"||locked.has(i)?x:null):cells.slice();
  const needed=base.filter(x=>x===null).length;
  if(!needed){$("draw-status").textContent="抽選する空きマスがありません。";return;}
  const next=Bingo.fill(base,pool.map(m=>m.id));
  cells=next;target=null;render();$("draw-status").textContent=`${needed}曲を抽選しました。`;
 } catch(error){$("draw-status").textContent=error.message+"。盤面は変更していません。";}
}
$("draw").addEventListener("click",()=>draw(true));
$("fill").addEventListener("click",()=>draw(false));
$("clear-demo").addEventListener("click",()=>{if(locked.size&&!confirm("固定済み楽曲も含めて盤面を空にしますか？"))return;stopSwap();cells=cells.map(x=>x==="FREE"?x:null);locked.clear();target=null;$("draw-status").textContent="盤面を空にしました。";render();});
function filters(){return {units:[...$("units").querySelectorAll("input:checked")].map(x=>x.value),musicType:$("music-type").value,years:$("year").value?[$("year").value]:null,query:$("query").value};}
function updateFilters(){pool=ready?MusicData.filter(ChallengeLink.restrict(eligibleMusic,selectionScope),filters()):[];limit=60;renderPicker();}
function renderPicker(){
 const used=new Set(cells.filter(Number.isInteger));
 const eligibilityMode=MusicData.eligibilityMode();
 $("scope-notice").hidden=!selectionScope;$("scope-tools").hidden=!selectionScope;
 if(selectionScope){const scopePool=ChallengeLink.restrict(eligibleMusic,selectionScope).filter(m=>MusicData.eligible(m));const required=cells.filter(x=>x!=="FREE").length;
 const kind={achieved:"達成済み曲",remaining:"未達成曲",selection:"推し曲",combined:"共通曲"}[selectionScope.kind];
 $("scope-notice").textContent=selectionScope.name+"（"+kind+"） — 現在の選曲対象："+scopePool.length+"曲 / 対象外・不明："+(selectionScope.ids.length-scopePool.length)+"曲"+(scopePool.length<required?"。必要曲数に足りません。候補追加、小さいサイズ、FREEあり、または明示的なランダム補完を選んでください。":"。この候補内で選曲・抽選します。");
 $("source-supplement").disabled=!ready||scopePool.length>=required;renderAddSongs();}
 $("load-status").textContent=allMusic.length?`${eligibilityMode==="confirmed"?"確認済み抽選対象":eligibilityMode==="provisional"?"暫定抽選対象（正式な抽選範囲は未確認）":"仮の抽選対象（開発用）"}：${pool.length}曲`:$("load-status").textContent;
 $("draw").disabled=$("fill").disabled=!ready||!allMusic.length;
 $("target").textContent=`抽選対象：${pool.length}曲 / 未配置の対象：${pool.filter(m=>!used.has(m.id)).length}曲`;
 $("pick-status").textContent=target===null?"楽曲を選ぶと最初の空きマスに配置します。":`${target+1}マス目を${cells[target]===null?"選択中":"変更中"}`;
 $("cancel-pick").hidden=target===null;
 const list=MusicData.sort(pool,$("sort").value);
 $("music-grid").replaceChildren(...list.slice(0,limit).map(m=>{const b=document.createElement("button");b.type="button";b.className="picker-song";b.disabled=used.has(m.id)||(!canPick(target)&&!cells.includes(null));const img=document.createElement("img");img.loading="lazy";img.alt="";img.src=MusicData.jacketUrl(m);img.addEventListener("error",()=>{img.hidden=true;},{once:true});const title=document.createElement("span");title.textContent=m.title;const unit=document.createElement("small");unit.textContent=used.has(m.id)?"配置済み":m.unit;b.append(img,title,unit);b.addEventListener("click",()=>{if(cells.includes(m.id))return;const i=canPick(target)?target:cells.indexOf(null);if(!canPick(i))return;stopSwap();cells[i]=m.id;target=null;render();});return b;}));
 $("more").hidden=list.length<=limit;
 $("selected-list").replaceChildren(...cells.flatMap((id,i)=>{const m=byId.get(id)||draftSongs.get(id);if(!m)return [];const li=document.createElement("li");li.textContent=`${i+1}マス目：${m.title}`;return [li];}));
}
for(const u of MusicData.UNITS){const label=document.createElement("label"),input=document.createElement("input");input.type="checkbox";input.value=u.name;input.checked=true;label.append(input,document.createTextNode(u.name));$("units").append(label);}
$("units").addEventListener("change",updateFilters);for(const id of ["music-type","year","sort"])$(id).addEventListener("change",updateFilters);$("query").addEventListener("input",updateFilters);
$("reset-filter").addEventListener("click",()=>{$("units").querySelectorAll("input").forEach(x=>x.checked=true);$("music-type").value="all";$("year").value="";$("query").value="";updateFilters();saveDraft();});
$("more").addEventListener("click",()=>{limit+=60;renderPicker();});
function boardReady(){return !cells.includes(null)&&cells.every(x=>x==="FREE"||validCandidate(x));}
function saveDraft(){if(!ready)return;try{const saved=Session.saveDraft({id:draftId,revision:draftRevision,editOf,selectionScope,createdAt:draftCreatedAt,favorite:draftFavorite,imageSettings:importedImageSettings,name:$("card-name").value,size,cells:cells.slice(),locked:[...locked],filters:filters(),sort:$("sort").value,songs:cells.filter(Number.isInteger).map(id=>byId.get(id)||draftSongs.get(id)).filter(Boolean).map(m=>({id:m.id,title:m.title,reading:m.reading||"",unit:m.unit,jacket:m.jacket}))},{existing:draftExists});draftExists=true;draftRevision=saved.revision;draftCreatedAt=saved.createdAt;$("card-name").placeholder=saved.name;history.replaceState(null,"","create.html?id="+encodeURIComponent(draftId));$("save-status").textContent="自動保存済み";}catch(e){$("save-status").textContent="保存失敗："+e.message;$("finish").disabled=true;return;}$("finish").disabled=!boardReady();
const invalid=cells.filter(x=>Number.isInteger(x)&&!validCandidate(x)).length;
$("eligibility-warning").textContent=invalid?`対象外・不明の楽曲が${invalid}曲あります。固定を解除して変更または削除してください。`:"";}
$("card-name").addEventListener("input",saveDraft);document.querySelector(".music-picker").addEventListener("change",saveDraft);$("query").addEventListener("input",saveDraft);
$("finish").onclick=()=>{if($("finish").disabled)return;$("finish-title").textContent=$("card-name").value.trim()||Session.getDraft(draftId)?.name||"カード1";const b=$("finish-board");b.style.setProperty("--size",size);b.replaceChildren(...[...preview.children].map(c=>{const n=c.cloneNode(true);n.removeAttribute("tabindex");n.removeAttribute("role");return n;}));$("finish-status").textContent="";$("finish-dialog").showModal();};$("finish-close").onclick=()=>$("finish-dialog").close();
$("start-play").onclick=()=>{try{if(!boardReady())throw Error("抽選対象外・未確認の曲を変更してください。");const card={id:draftId,selectionScope,imageSettings:importedImageSettings,name:$("card-name").value.trim()||Session.getDraft(draftId)?.name||"カード1",size,cells:cells.slice(),locked:[...locked],filters:filters(),songs:cells.filter(Number.isInteger).map(id=>byId.get(id)),createdAt:new Date().toISOString(),attempt:Session.attempt(),history:[]};if(editOf&&!confirm("編集を適用し、以前の挑戦を履歴に残して進捗をリセットしますか？"))return;const saved=BingoStorage.finishDraft(draftId,draftRevision,card);location.href="play.html?id="+encodeURIComponent(saved.id);}catch(e){$("finish-status").textContent=e.message;}};
let sourceBusy=false,sourceGeneration=0;
const saySource=m=>$("source-status").textContent=m;
function resetSourceFilters(){
 $("units").querySelectorAll("input").forEach(x=>x.checked=true);$("music-type").value="all";$("year").value="";$("query").value="";
}
function applyScope(scope,{replace=false}={}){
 if(!ready)return false;
 const next=ChallengeLink.cleanScope(scope);
 const invalid=cells.filter(id=>Number.isInteger(id)&&!validCandidate(id,next));
 if(invalid.length&&!confirm("候補から外れる配置済み楽曲 "+invalid.length+"曲を盤面から外しますか？（固定曲も含む）"))return false;
 const excluded=new Set(invalid);
 cells=cells.map((id,i)=>{if(excluded.has(id)){locked.delete(i);return null;}return id;});
 selectionScope=next;target=null;stopSwap();
 if(replace)resetSourceFilters();
 updateFilters();render();return true;
}
function option(select,value,label){const o=document.createElement("option");o.value=value;o.textContent=label;select.append(o);}
function options(select,rows,label){
 const previous=select.value;select.replaceChildren();option(select,"","選択してください");
 for(const r of rows)option(select,r.id,label(r));
 if(rows.some(r=>r.id===previous))select.value=previous;
}
async function refreshSources(){
 if(!ready)return;
 const g=++sourceGeneration;
 const [rs,cs]=await Promise.allSettled([Promise.resolve().then(()=>MusicSelectionStorage.list()),Promise.resolve().then(()=>ChallengeStorage.list())]);
 if(g!==sourceGeneration)return;
 options($("source-selection"),rs.status==="fulfilled"?rs.value.filter(r=>r.status==="completed"):[],r=>r.name+"（"+r.counts.selected+"曲）");
 $("source-load").disabled=sourceBusy||$("source-selection").options.length<=1;
 options($("source-challenge"),cs.status==="fulfilled"?cs.value:[],r=>r.name);
 $("source-intersect").disabled=sourceBusy||$("source-challenge").options.length<=1;
 if(rs.status==="rejected"||cs.status==="rejected")saySource("一部の保存データを読み込めませんでした。通常のビンゴ作成は利用可能です。");
}
async function sourceAction(fn){
 if(!ready||sourceBusy)return;sourceBusy=true;
 $("source-load").disabled=$("source-intersect").disabled=true;
 try{await fn();}catch(e){saySource(e.message||"候補を読み込めませんでした。");}
 finally{sourceBusy=false;$("source-load").disabled=$("source-selection").options.length<=1;$("source-intersect").disabled=$("source-challenge").options.length<=1;}
}
$("source-load").onclick=()=>sourceAction(async()=>{
 const key=$("source-selection").value;if(!ChallengeState.validKey(key))throw Error("完成済みセレクションを選択してください。");
 const revision=draftRevision;const next=SelectionLink.selection(await MusicSelectionStorage.get(key));
 if(draftRevision!==revision)throw Error("読み込み中に編集されました。もう一度操作してください。");
 if(!SelectionLink.eligibleIds(next,allMusic).length)throw Error("現在の選曲対象に該当曲がありません。候補は変更していません。");
 if(selectionScope&&!confirm("現在の候補制限を選択したセレクションに置き換えますか？"))return;
 if(applyScope(next,{replace:true}))saySource("選曲候補を読み込みました。元データは変更していません。");
});
$("source-intersect").onclick=()=>sourceAction(async()=>{
 if(!selectionScope)throw Error("先に選曲候補を読み込んでください。");
 const key=$("source-challenge").value;if(!ChallengeState.validKey(key))throw Error("全曲チャレンジを選択してください。");
 const base=selectionScope,revision=draftRevision;
 const other=SelectionLink.challenge(await ChallengeStorage.get(key),$("source-kind").value);
 if(draftRevision!==revision)throw Error("読み込み中に編集されました。もう一度操作してください。");
 const next=SelectionLink.intersect(base,other);
 if(!SelectionLink.eligibleIds(next,allMusic).length)throw Error("現在の選曲対象に共通曲がありません。候補は変更していません。");
 if(applyScope(next,{replace:true}))saySource("共通曲に限定しました。元データは変更していません。");
});
function renderAddSongs(){
 const select=$("source-add-song"),previous=select.value,allowed=new Set(selectionScope?.ids||[]);
 const rows=MusicData.sort(MusicData.filter(eligibleMusic,{query:$("source-query").value}).filter(m=>!allowed.has(m.id)),"reading");
 select.replaceChildren();option(select,"","選択してください");
 for(const m of rows.slice(0,100))option(select,String(m.id),m.title+" / "+m.unit);
 if(rows.slice(0,100).some(m=>String(m.id)===previous))select.value=previous;
 $("source-add").disabled=!ready||!rows.length;
}
$("source-query").oninput=renderAddSongs;
$("source-add").onclick=()=>{try{
 if(!selectionScope||!ready)return;
 const mid=Number($("source-add-song").value);if(!mid)throw Error("追加する楽曲を選択してください。");
 if(applyScope(SelectionLink.extend(selectionScope,[mid],allMusic),{replace:true}))saySource("候補に1曲追加しました。");
 }catch(e){saySource(e.message);}};
$("source-supplement").onclick=()=>{try{
 if(!selectionScope||!ready)return;const required=cells.filter(x=>x!=="FREE").length;
 const next=SelectionLink.supplement(selectionScope,allMusic,required),added=next.ids.length-selectionScope.ids.length;
 if(!added)return;
 if(confirm("元の候補外からランダムに "+added+"曲を候補へ追加しますか？"))if(applyScope(next,{replace:true}))saySource(added+"曲を候補に追加しました。空きマスを自動補完できます。");
 }catch(e){saySource(e.message);}};
$("source-release").onclick=()=>{if(selectionScope&&confirm("候補制限を解除し、現在の選曲対象全曲から選べるようにしますか？"))if(applyScope(null,{replace:true}))saySource("候補制限を解除しました。");};
window.addEventListener("focus",refreshSources);window.addEventListener("selection-data-changed",refreshSources);
reset();
MusicData.load({includeUnavailable:true}).then(async data=>{allMusic=data;byId=new Map(data.map(m=>[m.id,m]));eligibleIds=SelectionLink.available(data);eligibleMusic=data.filter(m=>eligibleIds.has(m.id));for(const year of [...new Set(data.map(m=>String(m.publishedDate).slice(0,4)))].sort()){const option=document.createElement("option");option.value=year;option.textContent=year+"年";$("year").append(option);}const params=new URLSearchParams(location.search);const d=params.has("id")?Session.getDraft(params.get("id")):params.has("new")||params.has("challenge")||params.has("selection")||params.has("selectionTransfer")?null:Session.getDraft();
if(params.has("id")&&!d)throw Error("作成途中カードが見つかりません。マイビンゴを確認してください。");
if(d){selectionScope=ChallengeLink.cleanScope(d.selectionScope);if(!Session.validBoard(d,true))throw Error("保存された盤面が不正です。");draftSongs=new Map((d.songs||[]).map(m=>[m.id,m]));draftId=d.id;draftRevision=d.revision;draftExists=true;editOf=d.editOf;draftCreatedAt=d.createdAt;draftFavorite=!!d.favorite;importedImageSettings=d.imageSettings;$("card-name").value=d.name||"マイビンゴ";size=d.size;cells=d.cells.slice();locked=new Set(d.locked||[]);$("units").querySelectorAll("input").forEach(x=>x.checked=(d.filters?.units||MusicData.UNITS.map(u=>u.name)).includes(x.value));$("music-type").value=d.filters?.musicType||"all";$("year").value=d.filters?.years?.[0]||"";$("query").value=d.filters?.query||"";$("sort").value=d.sort||"reading";syncSettings();}
else if(BingoStorage.usedSlots()>=BingoStorage.LIMIT)throw Error("保存上限50件です。マイビンゴで不要なカードを削除してください。");
if(!d&&(params.has("selection")||params.has("selectionTransfer"))){
  if(!params.has("new")||params.has("challenge")||params.has("selection")&&params.has("selectionTransfer"))throw Error("引き継ぎの指定が不正です。");
  if(params.has("selection")){
      const id=params.get("selection");if(!ChallengeState.validKey(id))throw Error("セレクションの指定が不正です。");
      selectionScope=SelectionLink.selection(await MusicSelectionStorage.get(id));
  }else selectionScope=SelectionLink.receive(params.get("selectionTransfer"));
  selectionScope=ChallengeLink.cleanScope(selectionScope);
  $("card-name").value=Array.from(selectionScope.name).slice(0,72).join("")+" ビンゴ";
}
if(!d&&params.has("challenge")){
  if(!params.has("new")||!ChallengeState.validKey(params.get("challenge")))throw Error("チャレンジの指定が不正です。");
  // The saved scope is an immutable snapshot; later challenge progress cannot silently expand it.
  const bundle=await ChallengeStorage.get(params.get("challenge"));
  selectionScope=ChallengeLink.makeScope(bundle,params.get("scope"),allMusic);
  $("card-name").value=Array.from(bundle.record.name).slice(0,65).join("")+(selectionScope.kind==="achieved"?"（達成済み）":"（未達成）");
 }
if(!d&&selectionScope&&!selectionScope.ids.some(id=>eligibleIds.has(id)))throw Error("現在の選曲対象に該当曲がありません。元の画面から候補を見直してください。");
if(editOf)$("edit-notice").hidden=false;
past.length=0;future.length=0;last=snapshot();ready=true;updateFilters();render();
if(draftExists&&params.has("selectionTransfer"))try{SelectionLink.consume(params.get("selectionTransfer"));}catch{}
refreshSources();
}).catch(e=>{$("load-status").textContent=e.message||"楽曲データを読み込めませんでした。";$("save-status").textContent="保存できません。マイビンゴをご確認ください。";});
})();
