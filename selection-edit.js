(() => {
"use strict";
const S=MusicSelectionState,DB=MusicSelectionStorage,U=MusicSelectionUI,{$,element:el}=U;
const id=new URLSearchParams(location.search).get("id");
const LABEL={unselected:"未確認",selected:"✓ 選択",held:"？ 保留",excluded:"− 除外"};
let b=null,view=null,catalog=null,plan=null,catalogReady=false,catalogGen=0,stale=false,limit=48;
let rows=[],cards=new Map(),rendered=[],roundCards=new Map(),roundRendered=[],preloadKey="",preloaded=[],jobs=[],running=false,activeJob=null,pendingBulk=null,saveError=false,finalizing=false;
const say=(msg,error=false)=>U.message("status",msg,error);
const easy=()=>b?.workspace.mode==="easy";
const deep=()=>b?.workspace.mode==="deep";
const stage=()=>b?.workspace.stage;
const inRound=()=>deep()&&stage()==="deep";
const roundSetup=()=>deep()&&(!b.workspace.round||b.workspace.round.dirty);
const listVisible=()=>!!b&&(easy()||["round-review","adjust"].includes(stage())||view?.deepList===true);
const boardVisible=()=>inRound()&&!listVisible();
const listEditable=()=>!!b&&listVisible();
const currentBlocked=()=>plan?.remove.map(t=>t.id)||[];
const actualBlocked=()=>new Set([...(b?.targets||[]).filter(t=>t.removedAt).map(t=>t.id),...currentBlocked()]);
const actionBlocked=()=>catalogReady?currentBlocked():b.targets.map(t=>t.id);
const settingsBusy=()=>finalizing||!!(activeJob&&activeJob.kind!=="view")||jobs.some(j=>j.kind!=="view");
const allow=()=>b&&!stale&&!finalizing&&S.editable(b);
function refreshControls({cardsUpdated=false}={}){
    const locked=!allow(),waiting=settingsBusy();
    document.querySelectorAll("[data-setting]").forEach(x=>x.disabled=locked||waiting);
    $("review-open").disabled=locked||waiting||!catalogReady||!plan||!(plan.add.length||plan.restore.length||plan.remove.length);
    $("review-cancel").disabled=waiting;$("review-confirm").disabled=locked||waiting||!catalogReady;
    for(const tag of ["song-query","song-unit","song-type","song-year","song-sort","grid-view","list-view","selected-list","held-list","reset-view","search-open","review-selected","more"])$(tag).disabled=locked;
    document.querySelectorAll("[data-status]").forEach(x=>x.disabled=locked);
    const blocked=actualBlocked(),w=b?.workspace;
    $("bulk-select").disabled=locked||!listEditable()||waiting||!catalogReady||!rows.some(m=>!blocked.has(m.id)&&S.songState(w,m.id)!=="selected");
    $("bulk-clear").disabled=locked||!listEditable()||waiting||!rows.some(m=>!w.fixed.includes(m.id)&&S.songState(w,m.id)!=="unselected");
    $("clear-selected").disabled=locked||!listEditable()||waiting||!w?.selectedOrder.some(id=>!w.fixed.includes(id));
    $("undo").disabled=locked||waiting||!w?.undo.length;
    $("redo").disabled=locked||waiting||!w?.redo.length;
    $("bulk-tools").hidden=!listEditable();
    $("edit-dock").hidden=!b;
    if(b){
        const fixed=new Set(b.workspace.fixed);
        if(!cardsUpdated)for(const entry of cards.values())updateCard(entry,blocked,fixed);
        for(const entry of roundCards.values())updateCard(entry,blocked,fixed);
    }
    refreshRoundControls(locked,waiting,blocked);
    renderFinal();
}
function fillOptions(){
    const unit=$("song-unit"),year=$("song-year");
    unit.replaceChildren(el("option","すべて"));unit.firstChild.value="all";
    for(const u of MusicData.UNITS){const e=el("option",u.name);e.value=u.name;unit.append(e);}
    year.replaceChildren(el("option","すべて"));year.firstChild.value="all";
    const years=new Set(b.targets.map(t=>t.publishedDate.slice(0,4)));
    if(view.year!=="all")years.add(view.year);
    for(const y of [...years].sort().reverse()){const e=el("option",y+"年");e.value=y;year.append(e);}
}
function renderSettings(){
    const {record:r,workspace:w}=b,g=w.goal,c=S.counts(b.targets,w);
    $("selection-title").textContent=r.name;
    $("mode-note").textContent=S.modeLabel(w.mode)+"・"+ChallengeState.labelMode(r.eligibilityMode)+(r.eligibilityMode==="confirmed"?"":"（開始時の候補は暫定）");
    $("total").textContent=c.total+"曲";$("goal").textContent=g.count+"曲";
    const f=r.creationFilters;
    $("creation-conditions").textContent="作成時条件："+(f.units.length===MusicData.UNITS.length?"全ユニット":f.units.join("・"))+" / "+({all:"すべて",original:"書き下ろし",cover:"既存曲"}[f.musicType])+" / "+(f.years===null?"全実装年":f.years.join("・")+"年");
    $("edit-mode").value=w.mode;$("mode-switch").textContent=easy()?"じっくりに切替":"かんたんに切替";$("deep-note").hidden=easy();$("edit-order").value=w.order;$("edit-order-row").hidden=easy();
    $("edit-goal-kind").value=g.kind;$("edit-bingo").hidden=g.kind!=="bingo";$("edit-custom-row").hidden=g.kind!=="custom";
    $("edit-bingo-size").value=String(g.size||3);$("edit-bingo-free").checked=g.free??true;
    $("edit-custom-goal").max=String(Math.max(1,c.total));$("edit-custom-goal").value=String(g.count);
    $("reedit-tools").hidden=!r.editing;
    $("original-result").href=U.resultUrl(r.id);
    for(const tag of ["overview","selection-progress","setting-panel","catalog-panel","songs-panel"])$(tag).hidden=false;
}
function renderSummary(){
    if(!b)return;
    const p=S.progress(b,currentBlocked()),r=b.record;
    $("selected-count").textContent=p.count+" / "+p.goal+"曲";
    $("remaining-count").textContent=p.remaining?"残り "+p.remaining+"曲":p.over?"目標達成・"+p.over+"曲超過":"目標達成";
    $("held-count").textContent="保留 "+p.held;$("fixed-count").textContent="固定 "+p.fixed;$("excluded-count").textContent="除外 "+S.counts(b.targets,b.workspace).excluded;
    $("selected-bar").max=p.goal;$("selected-bar").value=Math.min(p.active,p.goal);
    $("save-status").textContent=stale?"再読み込みが必要":running?"保存中…":saveError?"保存失敗（再操作）":"最終保存 "+U.fmt(r.updatedAt);
    $("archived-note").hidden=!p.archived;
    $("archived-note").textContent=p.archived?"選択済みのうち "+p.archived+"曲は現在対象外です。残り曲数には現在有効な選択曲だけを数えます。":"";
}
function setViewControls(){
    $("song-query").value=view.query;$("song-unit").value=view.unit;$("song-type").value=view.musicType;$("song-year").value=view.year;$("song-sort").value=view.order;
    $("grid-view").setAttribute("aria-pressed",String(view.layout==="grid"));$("list-view").setAttribute("aria-pressed",String(view.layout==="list"));
    document.querySelectorAll("[data-status]").forEach(e=>e.setAttribute("aria-pressed",String(e.dataset.status===view.status)));
}
function makeCard(m,scope="list"){
    const card=el("article",undefined,"ms-pick-card");card.dataset.songId=String(m.id);card.dataset.scope=scope;
    const main=el("button",undefined,"ms-pick-main");main.type="button";main.dataset.op="toggle";main.onclick=()=>songAction("toggle",m.id,scope);
    const art=el("div",undefined,"ms-pick-art"),image=el("img"),fallback=el("span","画像なし","ms-img-fallback"),badge=el("span",undefined,"ms-pick-state");
    fallback.hidden=true;image.alt="";image.loading="lazy";image.decoding="async";image.onerror=()=>{image.hidden=true;fallback.hidden=false;};image.src=MusicData.jacketUrl(m);
    art.append(image,fallback,badge);
    const words=el("span",undefined,"ms-pick-text"),note=el("small",undefined,"ms-pick-note");note.hidden=true;
    words.append(el("span",m.title,"ms-pick-title"),el("small",m.unit,"ms-pick-unit"),note);main.append(art,words);
    const actions=el("div",undefined,"ms-pick-actions"),buttons={};
    for(const [kind,label] of [["hold","保留"],["exclude","除外"],["fix","固定"]]){
        const button=el("button",label,"btn");button.type="button";button.dataset.op=kind;button.onclick=()=>songAction(kind,m.id,scope);buttons[kind]=button;actions.append(button);
    }
    card.append(main,actions);
    return {m,scope,card,main,art,badge,note,actions,buttons};
}
function updateCard(entry,blocked,fixedSet=new Set(b.workspace.fixed)){
    const {m,scope,card,main,badge,note,actions,buttons}=entry,id=m.id,w=b.workspace;
    const state=S.songState(w,id),fixed=fixedSet.has(id),archived=blocked.has(id),canEdit=allow()&&(scope==="page"?boardVisible():listEditable())&&!["settings","catalog","round"].includes(activeJob?.kind),canAdd=catalogReady&&!archived;
    card.dataset.state=state;card.dataset.fixed=String(fixed);card.dataset.archived=String(archived);
    badge.textContent=fixed?"🔒 固定":LABEL[state];note.hidden=!archived;note.textContent=archived?"現在の対象外":"";
    const pressed=state==="selected";
    main.setAttribute("aria-pressed",String(pressed));main.setAttribute("aria-label",m.title+"・"+LABEL[state]+(fixed?"・固定中":pressed?"・選択解除":"・選択"));
    main.title=fixed?"固定を解除してから変更してください。":archived&&!pressed?"現在の選曲対象外です。":"ジャケットをタップして選択・解除";
    main.disabled=!canEdit||fixed||(!pressed&&!canAdd);
    actions.hidden=!(scope==="page"?boardVisible():listEditable());
    for(const [kind,active] of [["hold",state==="held"],["exclude",state==="excluded"],["fix",fixed]]){
        const btn=buttons[kind],label={hold:"保留",exclude:"除外",fix:"固定"}[kind];
        btn.textContent=active?"解除":label;btn.setAttribute("aria-pressed",String(active));btn.setAttribute("aria-label",m.title+"・"+label+(active?"解除":""));btn.title=btn.getAttribute("aria-label");
        btn.disabled=!canEdit||(kind==="fix"?!fixed&&(!pressed||!canAdd):fixed||(!active&&!canAdd));
    }
}
function refreshRoundControls(locked,waiting,blocked){
    const r=b?.workspace.round,w=b?.workspace,board=boardVisible(),round=deep()&&!!r&&!r.dirty;
    const stats=b&&deep()?S.roundStats(b,currentBlocked()):null;
    const disabled=locked||waiting;
    $("round-start").disabled=disabled||!roundSetup()||!catalogReady;
    $("round-list-toggle").disabled=locked||!deep();
    $("round-revive").disabled=locked||!deep();
    $("round-prev").disabled=disabled||!board||r.page===0;
    $("round-next").disabled=disabled||!board||!catalogReady;
    $("page-shuffle").disabled=disabled||!board||S.pageIds(r).length<2;
    const ids=board?S.pageIds(r):[],fixed=new Set(w?.fixed||[]);
    const canSet=state=>ids.some(id=>!fixed.has(id)&&!blocked.has(id)&&S.songState(w,id)!==state);
    $("page-select").disabled=disabled||!board||!catalogReady||!canSet("selected");
    $("page-hold").disabled=disabled||!board||!catalogReady||!canSet("held");
    $("page-clear").disabled=disabled||!board||!ids.some(id=>!fixed.has(id)&&S.songState(w,id)!=="unselected");
    $("round-return").disabled=disabled||!round||!r.ids.length;
    $("round-finish").disabled=disabled||!round||r.phase==="adjust";
    $("round-advance").disabled=disabled||!round||r.phase!=="review"||!catalogReady||!!(stats?.stop&&stats.stop!=="limit");
    const pair=b?S.pairPlan(b,currentBlocked(),true):null;
    $("round-pair").disabled=disabled||!round||r.phase==="adjust"||!catalogReady||!!pair?.reason;
    $("round-pair").title=pair?.reason||"選択・保留曲を比較して目標まで絞ります。";
}
const stopText={
    empty:"候補が0曲です。除外曲からの敗者復活や一覧での追加ができます。",
    fixed:"再出題できる未固定曲がありません。固定曲を維持して最終調整へ進みましょう。",
    threshold:"候補曲数が目標の2倍以下になりました。これ以上ラウンドを繰り返さず最終調整へ進みましょう。",
    stalled:"候補曲数が前のラウンドから減っていません。2択比較または一覧で最終調整しましょう。",
    limit:"2ラウンド以上確認しました。これ以上の繰り返しは不要です。2択比較または一覧で最終調整しましょう。"
};
function renderRound(){
    $("round-panel").hidden=!deep();
    if(!deep())return;
    const r=b.workspace.round,setup=roundSetup(),board=boardVisible(),review=stage()==="round-review",adjust=stage()==="adjust",stats=S.roundStats(b,currentBlocked());
    $("round-heading").textContent=setup?"じっくりモード":review?"第"+r.number+"ラウンドの結果確認":adjust?"最終調整（選曲確認）":"第"+r.number+"ラウンド";
    $("round-description").textContent=setup?(r?.dirty?"候補に変更があったため、選曲状態を保ったまま新しい出題順を作成します。":"9曲ずつ好きな楽曲を選びます。選択・保留を残して、未確認曲を絞り込みます。"):
        review?"選択・保留曲を2択比較へ進められます。必要な場合だけ次ラウンドへ。除外曲も復活できます。":
        adjust?"一覧で選曲状態を調整できます。未確認の曲はそのまま残っています。「最終選曲」で抽選や完成保存ができます。":
        listVisible()?"一覧確認中です。出題に戻るまでページは進みません。":"未確認の曲は次へ進むと除外されます。保留・選択曲は残ります。";
    $("round-list-toggle").hidden=review||adjust;
    $("round-list-toggle").textContent=listVisible()?"出題画面に戻る":"一覧で確認・修正";
    $("round-metrics").hidden=setup;
    $("round-start-tools").hidden=!setup;
    $("round-start").textContent=r?.dirty?"ラウンドを再構成":"ラウンド開始";
    $("round-board").hidden=!board;
    $("round-return").hidden=!(review||adjust)||!r?.ids.length;
    $("round-finish").hidden=!(inRound()||review);
    $("round-finish").textContent=review?"最終調整へ":"途中で最終調整へ";
    $("round-advance").hidden=!review||!!(stats.stop&&stats.stop!=="limit");
    $("round-pair").hidden=!(inRound()||review);
    const pair=S.pairPlan(b,currentBlocked(),true);
    $("round-pair").textContent=!pair.reason&&S.pairBound(pair.ids.length,pair.need)===0?"選択・保留曲を確定":"選択・保留曲を2択で絞る";
    $("round-page").textContent=stats.pages?stats.page+" / "+stats.pages+"ページ":"出題なし";
    $("round-remain").textContent="未確認ページ "+stats.remainingPages;
    $("round-progress").max=Math.max(1,stats.total);$("round-progress").value=stats.checked;
    $("round-percent").textContent=stats.checked+" / "+stats.total+"曲のページを確認済み（"+stats.percent+"%）";
    $("round-candidates").textContent="候補 "+stats.candidates+"曲";
    $("round-selected").textContent="選択 "+stats.selected+"曲（固定 "+stats.fixed+"）";
    $("round-held").textContent="保留 "+stats.held+"曲";
    $("round-unconfirmed").textContent="未確認 "+stats.unconfirmed+"曲";
    const notes=[];
    if(!catalogReady)notes.push("楽曲データ確認後に出題を進められます。");
    if(review&&stats.stop)notes.push(stopText[stats.stop]);
    if(review&&!stats.stop)notes.push("次のラウンドは任意です。選択・保留状態は維持し、固定曲は出題免除です。");
    if((review||inRound())&&!pair.reason)notes.push("選択・保留の計"+(pair.ids.length+pair.fixed.length)+"曲を対象に、今すぐ最終選曲へ進めます。未確認・除外曲は含みません。");
    if((review||adjust)&&stats.shortage)notes.push("候補が目標より"+stats.shortage+"曲不足しています。敗者復活や目標変更ができます。");
    if(adjust)notes.push("完成ボタンを押すまで作成途中として自動保存されています。");
    $("round-notice").hidden=!notes.length;$("round-notice").textContent=notes.join(" ");
    $("round-next").textContent=stats.pages&&stats.page===stats.pages?"ページを確定・結果確認":"次のページ →";
    if(!board)return;
    const ids=S.pageIds(r),grid=$("round-grid"),targetMap=new Map(b.targets.map(t=>[t.id,t]));
    const same=ids.length===roundRendered.length&&ids.every((id,i)=>id===roundRendered[i]);
    if(!same){
        const focused=document.activeElement,focusCard=focused?.closest?.("[data-song-id][data-scope=page]"),focusId=Number(focusCard?.dataset.songId),focusOp=focused?.dataset.op;
        const next=new Map(),nodes=[];
        ids.forEach((id,i)=>{
            const entry=roundCards.get(id)||makeCard(targetMap.get(id),"page");
            if(!entry.number){entry.number=el("span",undefined,"ms-round-number");entry.art.append(entry.number);}
            entry.number.textContent=String(i+1);next.set(id,entry);nodes.push(entry.card);
        });
        roundCards=next;roundRendered=ids;grid.replaceChildren(...nodes);
        if(focusOp){
            const entry=roundCards.get(focusId),target=entry&&(focusOp==="toggle"?entry.main:entry.buttons[focusOp]);
            if(target&&!target.disabled)target.focus({preventScroll:true});
        }
    }
    const blocked=actualBlocked(),fixed=new Set(b.workspace.fixed);
    for(const entry of roundCards.values())updateCard(entry,blocked,fixed);
    // At most nine low-priority jacket requests for the immediately following page.
    const upcoming=r.ids.slice((r.page+1)*S.PAGE_SIZE,(r.page+2)*S.PAGE_SIZE),key=upcoming.join(",");
    if(key!==preloadKey){
        preloadKey=key;preloaded=upcoming.map(id=>{const image=new Image();image.decoding="async";image.fetchPriority="low";image.src=MusicData.jacketUrl(targetMap.get(id));return image;});
    }
}
function renderSongs(){
    if(!b)return;
    renderRound();
    $("songs-panel").hidden=!listVisible();
    $("list-heading").textContent=deep()&&stage()==="adjust"?"最終調整の候補一覧":deep()&&view?.status==="excluded"?"敗者復活・除外曲一覧":"楽曲一覧";
    if(!listVisible()){rows=[];refreshControls();return;}
    rows=S.visibleRows(b.targets,b.workspace,view);
    const grid=$("song-grid"),visible=rows.slice(0,limit),nextIds=visible.map(m=>m.id),blocked=actualBlocked(),fixed=new Set(b.workspace.fixed);
    grid.classList.toggle("ms-list-layout",view.layout==="list");
    const focused=document.activeElement,focusCard=focused?.closest?.("[data-song-id]"),focusId=Number(focusCard?.dataset.songId),focusOp=focused?.dataset.op;
    const same=nextIds.length===rendered.length&&nextIds.every((id,i)=>id===rendered[i]);
    if(!same){
        const next=new Map(),nodes=[];
        for(const m of visible){const e=cards.get(m.id)||makeCard(m);next.set(m.id,e);nodes.push(e.card);}
        cards=next;grid.replaceChildren(...nodes);rendered=nextIds;
    }
    for(const entry of cards.values())updateCard(entry,blocked,fixed);
    if(!same&&focusOp){const entry=cards.get(focusId);if(entry){const target=focusOp==="toggle"?entry.main:entry.buttons[focusOp];if(target&&!target.disabled)target.focus({preventScroll:true});}else{
        const next=cards.values().next().value?.main; if(next&&!next.disabled)next.focus({preventScroll:true});else $("song-query").focus({preventScroll:true});
    }}
    $("song-count").textContent=rows.length+"曲に一致・"+visible.length+"曲表示"+(rows.some(t=>blocked.has(t.id))?"（対象外の履歴を含む）":"");
    $("empty-songs").hidden=rows.length!==0;$("more").hidden=rows.length<=limit;
    refreshControls({cardsUpdated:true});
}
function renderCatalog(){
    if(!b||!catalog)return;
    try{
        plan=S.catalogPlan(b,catalog.songs,catalog.mode);catalogReady=true;
        const n=plan.add.length+plan.restore.length+plan.remove.length;
        $("catalog-badge").textContent=n?"（"+n+"件の変更）":"（変更なし）";
        $("catalog-note").textContent=ChallengeState.labelMode(catalog.mode)+"：新規 "+plan.add.length+"曲・復帰候補 "+plan.restore.length+"曲・対象外 "+plan.remove.length+"曲";
    }catch(e){plan=null;catalogReady=false;$("catalog-badge").textContent="（確認失敗）";$("catalog-note").textContent=U.errorText(e);}
}
async function loadCatalog(){
    if(!allow()||settingsBusy())return;
    const gen=++catalogGen;catalogReady=false;catalog=null;$("catalog-badge").textContent="（確認中）";$("catalog-note").textContent="楽曲データを確認しています…";renderSongs();renderSummary();
    try{
        const fresh=await MusicSelectionCatalog.load();if(gen!==catalogGen||stale)return;catalog=fresh;renderCatalog();
    }catch(e){
        if(gen!==catalogGen||stale)return;
        $("catalog-badge").textContent="（確認失敗）";$("catalog-note").textContent="現在の楽曲データを確認できません："+U.errorText(e)+"。保存済み情報は保持しています。新規選択には再確認が必要です。";
        say("楽曲データを確認できません。対象楽曲の更新から再確認してください。",true);
    }
    renderSongs();renderSummary();
}
// One ordered queue for selection and view saves. Revision is read just before
// each transaction, not when the user clicks; view input remains responsive.
function enqueue(kind,fn,notice="自動保存しました。"){
    if(!allow())return Promise.resolve(false);
    return new Promise(resolve=>{
        const job={kind,fn,notice,resolve};
        if(kind==="view"&&jobs.at(-1)?.kind==="view")jobs.pop().resolve(true);
        jobs.push(job);drain();
    });
}
function warnBeforeLeave(e){e.preventDefault();e.returnValue="";}
async function drain(){
    if(running)return;
    running=true;window.addEventListener("beforeunload",warnBeforeLeave);renderSummary();
    while(jobs.length&&!stale){
        const job=jobs.shift();activeJob=job;refreshControls();
        try{
            const old=b;b=await job.fn(b);saveError=false;
            if(job.kind!=="view"){
                renderSettings();
                if(job.kind==="catalog"){fillOptions();setViewControls();renderCatalog();}
                renderSongs();
            }
            renderSummary();say(old.record.revision===b.record.revision?"変更はありません。":job.notice);job.resolve(true);
        }catch(e){
            const msg=U.errorText(e);saveError=true;
            if(msg.includes("別の画面")||msg.includes("見つかりません"))stale=true;
            job.resolve(false);
            // Failed transactions cannot silently apply later queued operations.
            for(const next of jobs.splice(0))next.resolve(false);
            view=S.viewOptions(b.workspace.view);setViewControls();renderSettings();renderSongs();
            say(msg+(stale?" ページを再読み込みしてください。":" 保存されていない操作は反映されません。もう一度操作してください。"),true);
        }
    }
    activeJob=null;running=false;window.removeEventListener("beforeunload",warnBeforeLeave);renderSummary();refreshControls();
}
function changeView(patch,{resetLimit=true}={}){
    if(!allow())return;
    view=S.viewOptions({...view,...patch});if(resetLimit)limit=48;
    setViewControls();renderSongs();
    const snapshot=structuredClone(view);
    enqueue("view",current=>DB.configure(current.record.id,current.record.revision,{view:snapshot}));
}
function setQuery(){
    // Reapply controls without disturbing typing/caret on each input event.
    if(!allow())return;view=S.viewOptions({...view,query:$("song-query").value});limit=48;renderSongs();
    const snapshot=structuredClone(view);enqueue("view",current=>DB.configure(current.record.id,current.record.revision,{view:snapshot}));
}
function allOf(status){changeView({status,query:"",unit:"all",year:"all",musicType:"all"});}
function songAction(kind,id,scope="list"){
    if(!allow()||(scope==="page"?!boardVisible():!listEditable()))return;
    enqueue("action",current=>DB.operate(current.record.id,current.record.revision,{kind,id,scope},{unavailable:actionBlocked()}));
}
function undoRedo(kind){
    if(!allow()||settingsBusy())return;
    enqueue("action",current=>DB.operate(current.record.id,current.record.revision,{kind,scope:deep()?"round":"list"}),kind==="undo"?"操作を取り消しました。":"操作をやり直しました。");
}
function settings(patch){
    if(!allow()||settingsBusy())return;
    enqueue("settings",current=>DB.configure(current.record.id,current.record.revision,patch));
}
const rawGoal=()=> $("edit-goal-kind").value==="bingo"?{kind:"bingo",size:Number($("edit-bingo-size").value),free:$("edit-bingo-free").checked}:{kind:"custom",count:$("edit-custom-goal").valueAsNumber};
for(const tag of ["edit-mode","edit-order","edit-goal-kind","edit-bingo-size","edit-bingo-free","edit-custom-goal"])$(tag).addEventListener("change",()=>{
    const patch=tag==="edit-mode"?{mode:$("edit-mode").value}:tag==="edit-order"?{order:$("edit-order").value}:{goal:rawGoal()};settings(patch);
});
$("mode-switch").onclick=()=>settings({mode:easy()?"deep":"easy"});
$("song-query").addEventListener("input",setQuery);
for(const [tag,key] of [["song-unit","unit"],["song-year","year"],["song-type","musicType"],["song-sort","order"]])$(tag).addEventListener("change",()=>changeView({[key]:$(tag).value}));
$("grid-view").onclick=()=>changeView({layout:"grid"},{resetLimit:false});$("list-view").onclick=()=>changeView({layout:"list"},{resetLimit:false});
document.querySelectorAll("[data-status]").forEach(e=>e.onclick=()=>changeView({status:e.dataset.status}));
$("selected-list").onclick=()=>allOf("selected");$("held-list").onclick=()=>allOf("held");$("reset-view").onclick=()=>allOf("all");
$("more").onclick=()=>{limit+=48;renderSongs();};
$("undo").onclick=()=>undoRedo("undo");$("redo").onclick=()=>undoRedo("redo");
function showList(status=null){
    const patch=deep()?{deepList:true}:{};
    if(status!==null)Object.assign(patch,{status,query:"",unit:"all",year:"all",musicType:"all"});
    if(Object.keys(patch).length)changeView(patch);
}
function focusSearch(){if(!allow())return;showList();$("song-query").focus({preventScroll:true});$("songs-panel").scrollIntoView({block:"start"});}
$("search-open").onclick=focusSearch;
$("review-selected").onclick=()=>{showList("selected");$("songs-panel").scrollIntoView({block:"start"});};
function confirmBulk(kind){
    if(!allow()||!listEditable()||settingsBusy())return;
    const w=b.workspace,blocked=actualBlocked(),fixed=new Set(w.fixed);
    let ids,state,scope;
    if(kind==="select"){
        if(!catalogReady)return;
        ids=rows.filter(t=>!blocked.has(t.id)&&!fixed.has(t.id)&&S.songState(w,t.id)!=="selected").map(t=>t.id);state="selected";
        scope="現在の検索・絞り込みに一致する全"+rows.length+"曲（未表示分を含む）のうち、"+ids.length+"曲を選択します。";
    }else if(kind==="clear"){
        ids=rows.filter(t=>!fixed.has(t.id)&&S.songState(w,t.id)!=="unselected").map(t=>t.id);state="unselected";
        scope="現在の検索・絞り込みに一致する全"+rows.length+"曲（未表示分を含む）のうち、"+ids.length+"曲を未確認に戻します。";
    }else{
        ids=w.selectedOrder.filter(id=>!fixed.has(id));state="unselected";
        scope="検索条件に関係なく、選択済み"+w.selectedOrder.length+"曲のうち、"+ids.length+"曲の選択を解除します。保留・除外は変更しません。";
    }
    if(!ids.length){say("変更できる楽曲がありません。");return;}
    pendingBulk={kind:"bulk",ids,state,scope:"list"};$("bulk-message").textContent=scope;$("bulk-dialog").showModal();
}
$("bulk-select").onclick=()=>confirmBulk("select");$("bulk-clear").onclick=()=>confirmBulk("clear");$("clear-selected").onclick=()=>confirmBulk("all");
$("bulk-cancel").onclick=()=>$("bulk-dialog").close();
$("bulk-dialog").addEventListener("close",()=>{pendingBulk=null;});
$("bulk-form").onsubmit=e=>{
    e.preventDefault();const action=pendingBulk;if(!action||!allow()||!listEditable())return;$("bulk-dialog").close();
    enqueue("action",current=>DB.operate(current.record.id,current.record.revision,action,{unavailable:actionBlocked()}),"一括操作を保存しました。");
};
async function roundAction(kind,{scroll=true,extra=false}={}){
    if(!allow()||!deep()||settingsBusy())return;
    if(["start","next","next-round"].includes(kind)&&!catalogReady)return;
    if(["start","next-round","return"].includes(kind)&&view.deepList)changeView({deepList:false},{resetLimit:false});
    const ok=await enqueue("round",current=>DB.operate(current.record.id,current.record.revision,{kind,scope:"round",extra},{unavailable:actionBlocked()}),
        kind==="finish"?"最終調整へ進みました。":kind==="next-round"?"次ラウンドを開始しました。":"ラウンドを保存しました。");
    if(ok&&scroll)$(kind==="finish"?"final-panel":"round-panel").scrollIntoView({block:"start"});
    return ok;
}
function pageBulk(state){
    if(!allow()||!boardVisible()||settingsBusy()||state!=="unselected"&&!catalogReady)return;
    if(state==="unselected"&&!window.confirm("このページの固定曲以外を未確認に戻しますか？"))return;
    const ids=S.pageIds(b.workspace.round);
    enqueue("action",current=>DB.operate(current.record.id,current.record.revision,{kind:"bulk",state,ids,scope:"page"},{unavailable:actionBlocked()}),"ページ内の操作を保存しました。");
}
$("round-start").onclick=()=>roundAction("start");
$("round-prev").onclick=()=>roundAction("prev");
$("round-next").onclick=()=>roundAction("next");
$("page-shuffle").onclick=()=>roundAction("shuffle",{scroll:false});
$("page-select").onclick=()=>pageBulk("selected");
$("page-hold").onclick=()=>pageBulk("held");
$("page-clear").onclick=()=>pageBulk("unselected");
$("round-advance").onclick=()=>{
    const extra=S.roundStats(b,currentBlocked()).stop==="limit";
    if(extra&&!confirm("2ラウンド以上確認済みです。最終調整ではなく、さらに1ラウンド進みますか？"))return;
    roundAction("next-round",{extra});
};
$("round-pair").onclick=async()=>{
    if(!allow()||running||!catalogReady)return;
    if(inRound()&&!confirm("今までの選択・保留曲だけを比較しますか？ 未確認・除外曲は比較に含まれませんが、後から戻せます。"))return;
    if(await roundAction("finish",{scroll:false})){
        $("pair-include-held").checked=true;renderFinal();
        $("final-panel").scrollIntoView({block:"start"});
        openPair();
    }
};
$("round-return").onclick=()=>roundAction("return");
$("round-finish").onclick=()=>{
    if(inRound()&&!window.confirm("現在までの選択状態で最終調整に進みますか？ 未確認曲は除外されません。"))return;
    roundAction("finish");
};
$("round-list-toggle").onclick=()=>changeView({deepList:!listVisible()},{resetLimit:false});
$("round-revive").onclick=()=>{showList("excluded");$("songs-panel").scrollIntoView({block:"start"});};
$("refresh-catalog").onclick=loadCatalog;
$("review-open").onclick=()=>{
    if(!plan||!allow()||settingsBusy())return;
    $("review-summary").textContent="新規 "+plan.add.length+"曲・復帰候補 "+plan.restore.length+"曲・対象外 "+plan.remove.length+"曲";
    $("review-list").replaceChildren();
    for(const [list,label] of [[plan.add,"新規"],[plan.restore,"復帰候補"],[plan.remove,"対象外"]])for(const m of list)$("review-list").append(el("li",label+"："+m.title));
    $("include-new").checked=false;$("include-new").disabled=!plan.add.length&&!plan.restore.length;U.message("review-error","");$("review-dialog").showModal();
};
$("review-cancel").onclick=()=>$("review-dialog").close();
$("review-dialog").addEventListener("cancel",e=>{if(settingsBusy())e.preventDefault();});
$("review-form").onsubmit=async e=>{
    e.preventDefault();if(!catalog||!allow()||settingsBusy()||!plan)return;U.message("review-error","");
    const opts={songs:catalog.songs,mode:catalog.mode,includeNew:$("include-new").checked,sourceMetadata:catalog.metadata};
    if(await enqueue("catalog",current=>DB.updateCatalog(current.record.id,current.record.revision,opts), "対象楽曲の変更を保存しました。"))$("review-dialog").close();
    else U.message("review-error",$("status").textContent,true);
};
// Final adjustment uses the same selection list, histories and catalog snapshot.
function renderFinal(){
    const available=!!b&&(easy()||stage()==="adjust"),panel=$("final-panel");
    panel.hidden=!available;
    $("final-jump").hidden=!b||!(available||stage()==="deep"||stage()==="round-review");
    $("final-jump").disabled=!allow()||running||settingsBusy();
    if(!b)return;
    const info=S.completionInfo(b,currentBlocked());
    $("final-count").textContent=info.count+"曲 / 目標 "+info.goal+"曲";
    const messages=[];
    if(!catalogReady)messages.push("楽曲データ確認後に抽選・完成できます。");
    if(info.excess)messages.push(info.excess+"曲超過しています。2択で絞り込む、手動で減らす、目標曲数を変更する方法があります。");
    else if(!info.count)messages.push("1曲以上を選択してください。");
    else if(info.missing)messages.push("目標まで"+info.missing+"曲不足していますが、完成可能です。");
    else messages.push("目標曲数に達しました。");
    if(info.archived)messages.push("現在対象外の"+info.archived+"曲は過去の情報として保持します。新規ビンゴには利用できません。2択比較を使う場合は先に対象外の選択曲を解除してください。");
    if(b.workspace.fixed.length>b.workspace.goal.count)messages.push("固定曲が目標を超えています。固定を解除するか目標を変更してください。");
    $("final-note").textContent=messages.join(" ");
    const waiting=!allow()||running||settingsBusy();
    $("final-selected").disabled=waiting;$("final-goal").disabled=waiting;$("final-revive").disabled=waiting;
    $("final-draw").disabled=waiting||!catalogReady;
    const pair=S.pairPlan(b,currentBlocked(),$("pair-include-held").checked);
    $("pair-include-held").disabled=waiting;
    const total=pair.ids.length+pair.fixed.length,max=S.pairBound(pair.ids.length,pair.need);
    const summary="選択 "+pair.selected+"曲"+(pair.includeHeld?" ＋ 保留 "+pair.held+"曲":"")+"（固定 "+pair.fixed.length+"曲を含む）／ 目標 "+pair.goal+"曲";
    $("pair-summary").textContent=summary+"。"+(pair.reason|| (total>pair.goal?(max?"最大 "+max+"回の比較で目標に絞れます。":"固定曲を残して比較なしで確定できます。"):total===pair.goal?"比較なしで候補をすべて確定できます。":"候補をすべて確定します（目標より "+(pair.goal-total)+"曲不足）。"))+(pair.includeHeld&&pair.ignoredHeld?" 対象外の保留 "+pair.ignoredHeld+"曲は比較しません。":"");
    $("final-pair").disabled=waiting||!catalogReady||!!pair.reason;
    $("final-pair").textContent=!pair.reason&&!max?"候補を確定（比較なし）":"2択で絞り込む";
    $("final-pair").title=pair.reason||"未確認・除外曲を除き、固定曲を残します。";
    $("final-complete").disabled=waiting||!catalogReady||!info.canComplete;
    $("final-complete").textContent=b.record.editing?"再編集を完成・保存":"選曲を完成させる";
    $("cancel-reedit").disabled=waiting;
}
$("final-jump").onclick=()=>{if(easy()||stage()==="adjust")$("final-panel").scrollIntoView({block:"start"});else $("round-finish").click();};
$("final-selected").onclick=()=>{showList("selected");$("songs-panel").scrollIntoView({block:"start"});};
$("final-revive").onclick=()=>{showList("excluded");$("songs-panel").scrollIntoView({block:"start"});};
$("final-goal").onclick=()=>{$("setting-panel").open=true;$("setting-panel").scrollIntoView({block:"center"});$("edit-goal-kind").focus({preventScroll:true});};
function renderDraw(){
    if(!b)return;
    const p=S.drawPlan(b,{includeHeld:$("draw-held").checked,unavailable:currentBlocked()});
    $("draw-info").textContent="固定 "+p.fixed.length+"曲 ＋ 抽選候補 "+p.candidates.length+"曲から "+Math.min(p.need,p.candidates.length)+"曲選択"
        +(p.over?"。固定曲が目標を超えています。":p.shortage?"。候補不足のため "+p.shortage+"曲少なくなります。":"。")+(p.archivedFixed?" 現在対象外の固定曲 "+p.archivedFixed+"曲も保持します。":"");
    $("draw-confirm").disabled=!allow()||running||!catalogReady||!!p.over||(!p.fixed.length&&!p.candidates.length);
}
$("final-draw").onclick=()=>{if(!allow()||running||!catalogReady)return;$("draw-held").checked=false;renderDraw();$("draw-dialog").showModal();};
$("draw-held").onchange=renderDraw;
$("draw-cancel").onclick=()=>$("draw-dialog").close();
$("draw-form").onsubmit=async e=>{
    e.preventDefault();if($("draw-confirm").disabled)return;
    const includeHeld=$("draw-held").checked;$("draw-dialog").close();
    if(await enqueue("random",current=>DB.randomFinal(current.record.id,current.record.revision,{includeHeld,unavailable:currentBlocked()}),"ランダム抽選を保存しました。"))showList("selected");
};
// Comparison answers are a compact separately saved draft. Apply to the
// actual selection only once, via the same revision-checked undoable operation.
let pairSession=null,pairState=null,pairBusy=false;
const pairKey="prosekaSelectionV1:pair:"+id;
const pairSignature=p=>JSON.stringify(p.includeHeld?[p.ids,p.need,p.fixed,true,p.goal]:[p.ids,p.need,p.fixed]);
function readPairDraft(){try{return JSON.parse(localStorage.getItem(pairKey)||"null");}catch{return null;}}
function initPairScope(){
    const saved=readPairDraft();
    if(saved?.v===1&&saved.includeHeld!==true&&saved.signature===pairSignature(S.pairPlan(b,[],false)))$("pair-include-held").checked=false;
}
function clearPairStorage(){try{localStorage.removeItem(pairKey);}catch{}}
function savePair(){
    try{localStorage.setItem(pairKey,JSON.stringify(pairSession));$("pair-storage-note").textContent="比較の途中経過を自動保存しました。";}
    catch{$("pair-storage-note").textContent="比較の途中経過を保存できません。ページを閉じると回答が失われます。";}
}
function renderPair(){
    const p=pairState,answers=pairSession.answers,q=S.pairQuestion(p),max=S.pairBound(p.ids.length,p.k);
    $("pair-progress").textContent="比較 "+answers.length+"回"+(q?"（最大 "+max+"回）":"・完了")+" ／ 固定 "+pairSession.fixed.length+"曲";
    $("pair-bar").max=Math.max(1,max);$("pair-bar").value=q?answers.length:Math.max(1,max);
    $("pair-description").textContent=q?"より好きな曲を選んでください。迷ったら直感でOK（PC：1・2キー）。":
        (p.k+pairSession.fixed.length)+"曲を確定できます。"+(p.k+pairSession.fixed.length<pairSession.goal?"目標より "+(pairSession.goal-p.k-pairSession.fixed.length)+"曲不足しています。":"")+"結果を反映すると選外曲は保留になります。";
    $("pair-grid").replaceChildren();
    if(q)q.forEach((songId,i)=>{
        const m=b.targets.find(t=>t.id===songId),button=el("button",undefined,"ms-pair-choice"),art=el("span",undefined,"ms-pair-art"),img=el("img");
        button.type="button";button.disabled=pairBusy;button.setAttribute("aria-label",(i+1)+"： "+m.title+" を選択");
        img.alt="";img.src=MusicData.jacketUrl(m);img.onerror=()=>art.replaceChildren(el("span","画像なし"));
        art.append(img);button.append(art,el("strong",m.title),el("small",m.unit));button.onclick=()=>answerPair(i);$("pair-grid").append(button);
    });
    $("pair-undo").disabled=pairBusy||!answers.length;
    $("pair-apply").hidden=!!q;$("pair-apply").disabled=pairBusy||stale;
    $("pair-close").disabled=pairBusy;$("pair-discard").disabled=pairBusy;
}
function answerPair(choice){
    if(pairBusy||stale||!pairState||!S.pairQuestion(pairState))return;
    pairState=S.pairAnswer(pairState,choice);pairSession.answers.push(choice);
    savePair();renderPair();
}
$("pair-include-held").onchange=renderFinal;
$("final-pair").onclick=openPair;
function openPair(){
    if(!allow()||running||!catalogReady)return;
    const p=S.pairPlan(b,currentBlocked(),$("pair-include-held").checked);if(p.reason)return;
    const sig=pairSignature(p),saved=readPairDraft();
    if(saved?.v===1&&saved.signature!==sig&&saved.answers?.length&&!confirm("比較対象が変わりました。前回の途中回答を破棄し、新しく比較しますか？ 元の選曲は維持されます。"))return;
    pairSession={v:1,signature:sig,fixed:p.fixed,answers:[],includeHeld:p.includeHeld,goal:p.goal};
    pairState=S.pairCreate(p.ids,p.need);
    try{
        if(saved?.v===1&&saved.signature===sig&&Array.isArray(saved.answers)){
            pairState=S.pairRestore(p.ids,p.need,saved.answers);pairSession.answers=saved.answers;
        }
    }catch{/* Broken or stale comparison draft cannot affect selection. */}
    savePair();renderPair();$("pair-dialog").showModal();
}
$("pair-undo").onclick=()=>{
    if(pairBusy||!pairSession.answers.length)return;
    pairSession.answers.pop();pairState=S.pairRestore(pairState.ids,pairState.k,pairSession.answers);savePair();renderPair();
};
$("pair-close").onclick=()=>$("pair-dialog").close();
$("pair-discard").onclick=()=>{
    if(pairBusy||!confirm("比較回答だけを破棄しますか？ 元の選曲は変わりません。"))return;
    clearPairStorage();$("pair-dialog").close();
};
$("pair-dialog").addEventListener("cancel",e=>{if(pairBusy)e.preventDefault();});
$("pair-dialog").addEventListener("keydown",e=>{
    if(!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&["1","2"].includes(e.key)){e.preventDefault();answerPair(Number(e.key)-1);}
});
$("pair-apply").onclick=async()=>{
    if(pairBusy||running||!allow()||!pairState?.done)return;
    if(!confirm("比較結果を反映しますか？ 選外曲は保留になり、取り消しもできます。"))return;
    pairBusy=true;renderPair();
    const action={kind:"pair-final",scope:"list",ids:pairState.ids,need:pairState.k,fixed:pairSession.fixed,answers:pairSession.answers.slice(),includeHeld:pairSession.includeHeld};
    try{
        if(await enqueue("action",current=>DB.operate(current.record.id,current.record.revision,action,{unavailable:currentBlocked()}),"2択比較の結果を保存しました。")){
            clearPairStorage();$("pair-dialog").close();showList("selected");
        }else $("pair-storage-note").textContent=$("status").textContent;
    }finally{pairBusy=false;renderPair();}
};
function saveMethod(){return $("finish-form").querySelector('input[name="save-method"]:checked').value;}
function renderSaveMethod(){
    const copy=b?.record.editing&&saveMethod()==="copy";
    $("copy-name-row").hidden=!copy;$("copy-name").required=!!copy;
}
$("finish-form").addEventListener("change",renderSaveMethod);
$("final-complete").onclick=()=>{
    if(!allow()||running||!catalogReady)return;
    const p=S.completionInfo(b,currentBlocked());if(!p.canComplete)return;
    $("finish-info").textContent=p.count+"曲を完成結果として保存します。"+(p.missing?" 目標より"+p.missing+"曲少ない状態です。":"")+(p.archived?" うち"+p.archived+"曲は現在対象外の履歴です。":"")+" 保留・除外曲は完成一覧に含まれません。";
    $("save-choice").hidden=!b.record.editing;
    $("finish-form").querySelector('input[value="overwrite"]').checked=true;
    $("copy-name").value=ChallengeState.derivedName(b.record.name,"（再編集）");
    renderSaveMethod();U.message("finish-error","");$("finish-dialog").showModal();
};
$("finish-cancel").onclick=()=>$("finish-dialog").close();
$("finish-dialog").addEventListener("cancel",e=>{if(finalizing)e.preventDefault();});
async function finalizeJob(fn,onSuccess,errorId="status"){
    if(!allow()||running||settingsBusy())return;
    finalizing=true;window.addEventListener("beforeunload",warnBeforeLeave);
    $("finish-confirm").disabled=true;$("finish-cancel").disabled=true;refreshControls();say("保存しています…");
    try{
        const result=await fn();
        window.removeEventListener("beforeunload",warnBeforeLeave);onSuccess(result);
    }catch(e){
        const message=U.errorText(e);
        if(message.includes("別の画面")||message.includes("見つかりません"))stale=true;
        U.message(errorId,message,true);
        if(errorId!=="status")say(message,true);
    }finally{finalizing=false;window.removeEventListener("beforeunload",warnBeforeLeave);$("finish-confirm").disabled=stale;$("finish-cancel").disabled=false;refreshControls();}
}
$("finish-form").onsubmit=e=>{
    e.preventDefault();if(!allow()||running||!catalogReady||!S.completionInfo(b,currentBlocked()).canComplete)return;
    const copy=b.record.editing&&saveMethod()==="copy";
    const opts={unavailable:currentBlocked(),...(copy?{name:$("copy-name").value}:{})};
    const fn=()=>copy?DB.completeCopy(b.record.id,b.record.revision,opts):DB.complete(b.record.id,b.record.revision,opts);
    finalizeJob(fn,value=>{location.href=U.resultUrl(copy?value.id:value.record.id)+"&completed=1";},"finish-error");
};
$("cancel-reedit").onclick=()=>{
    if(!b?.record.editing||!allow()||running||!window.confirm("再編集の作業内容を破棄し、元の完成結果に戻しますか？"))return;
    finalizeJob(()=>DB.cancelEdit(b.record.id,b.record.revision),value=>{location.href=U.resultUrl(value.record.id);});
};
document.addEventListener("keydown",e=>{
    if(!allow()||e.isComposing||document.querySelector("dialog[open]")||e.target?.closest?.("input,textarea,select,[contenteditable]"))return;
    if(boardVisible()&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.repeat){
        if(/^[1-9]$/.test(e.key)){
            const songId=S.pageIds(b.workspace.round)[Number(e.key)-1],entry=roundCards.get(songId);
            if(entry&&!entry.main.disabled){e.preventDefault();songAction("toggle",songId,"page");}
            return;
        }
        if(e.key==="ArrowLeft"&&!$("round-prev").disabled){e.preventDefault();roundAction("prev");return;}
        if(e.key==="ArrowRight"&&!$("round-next").disabled){e.preventDefault();roundAction("next");return;}
    }
    if(e.key==="/"&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();focusSearch();}
    else if((e.ctrlKey||e.metaKey)&&!e.altKey){
        const key=e.key.toLowerCase();if(key==="z"){e.preventDefault();undoRedo(e.shiftKey?"redo":"undo");}
        else if(key==="y"){e.preventDefault();undoRedo("redo");}
    }
});
async function checkRevision(){
    if(!b||running||finalizing||stale)return;const rev=b.record.revision;
    try{
        const current=await DB.get(id);
        if(!running&&b.record.revision===rev&&current.record.revision!==rev){stale=true;renderSummary();refreshControls();say("別の画面で更新されています。ページを再読み込みしてください。",true);}
    }catch(e){if(!running&&b.record.revision===rev){stale=true;renderSummary();refreshControls();say(U.errorText(e)+"。ページを再読み込みしてください。",true);}}
}
window.addEventListener("selection-data-changed",checkRevision);window.addEventListener("focus",checkRevision);window.addEventListener("pageshow",e=>{if(e.persisted)checkRevision();});
(async()=>{
    try{
        b=await DB.get(id);if(!S.editable(b)){location.replace(U.resultUrl(id));return;}view=S.viewOptions(b.workspace.view);initPairScope();fillOptions();setViewControls();renderSettings();renderSummary();renderSongs();say("保存したセレクションを読み込みました。");await loadCatalog();
    }catch(e){say(U.errorText(e)+"。マイセレクションに戻ってください。",true);refreshControls();}
})();
})();
