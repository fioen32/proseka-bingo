(() => {
"use strict";
const S=ChallengeState,DB=ChallengeStorage,U=ChallengeUI,A=ChallengeAnalysis,{$,element:el,button:btn}=U;
const params=new URLSearchParams(location.search),id=params.get("id");
const tabs=["stats","history","badges","compare","catalog"];
let tab=tabs.includes(params.get("tab"))?params.get("tab"):"stats",bundle=null,analysis=null,hist=[],busy=false,loading=false,generation=0,compareGeneration=0,
    historyLimit=50,appearanceLimit=30,dailyLimit=30,catalog=null,catalogRevision=null,catalogLoading=false,compareLimit=50,compareData=null;
const percent=n=>(100*n).toFixed(1)+"%";
const canChange=()=>bundle&&!busy&&!loading&&!bundle.record.endedAt&&!bundle.record.preferences?.play?.locked;
const row=(tr,values)=>{for(const v of values)tr.append(el("td",String(v)));return tr;};
function empty(text){return el("p",text,"ch-muted ch-empty");}
function showTab(value){
    if(!tabs.includes(value))return;
    tab=value;
    for(const pane of document.querySelectorAll("[data-view]"))pane.hidden=pane.dataset.view!==tab;
    for(const button of document.querySelectorAll("[data-tab]"))button.setAttribute("aria-pressed",String(button.dataset.tab===tab));
    const url=new URL(location.href);url.searchParams.set("tab",tab);history.replaceState(null,"",url);
    if(bundle&&tab==="stats")requestAnimationFrame(drawTrend);
}
function setControls(){
    const allow=!!canChange();
    for(const key of ["reset-marks","reset-counts"])$(key).disabled=!allow;
    for(const b of document.querySelectorAll("[data-delete-play]"))b.disabled=!allow;
    $("check-catalog").disabled=!bundle||loading||busy||catalogLoading;
    $("celebration-enabled").disabled=!bundle||busy||loading;
    updateCatalogButton();
}
function renderGroups(container,groups){
    container.replaceChildren();
    if(!groups.length)container.append(empty("対象曲がありません。"));
    for(const g of groups){
        const item=el("div",undefined,"ch-group-stat"),header=el("div",undefined,"ch-section-header");
        header.append(el("strong",g.label),el("span",g.achieved+" / "+g.total+"曲 · "+percent(g.rate)));
        const bar=el("progress");bar.max=g.total||1;bar.value=g.achieved;bar.setAttribute("aria-label",g.label+" "+g.achieved+" / "+g.total+"曲");
        item.append(header,bar);container.append(item);
    }
}
function trendRows(){
    if(!analysis)return [];
    const days=analysis.days,period=$("trend-period").value;
    if(period==="all"||!days.length)return days;
    const nowDate=S.jstDay(bundle.record.endedAt||S.now());
    const cut=new Date(Date.parse(nowDate+"T00:00:00Z")-(Number(period)-1)*86400000).toISOString().slice(0,10);
    const previous=days.filter(x=>x.day<cut).at(-1),selected=days.filter(d=>d.day>=cut);
    if(previous&&(!selected.length||selected[0].day>cut))selected.unshift({day:cut,achieved:previous.achieved,newCount:0,currentCount:0});
    return selected;
}
function renderDaily(){
    const body=$("daily-table"),rows=trendRows().slice().reverse();body.replaceChildren();
    for(const d of rows.slice(0,dailyLimit))body.append(row(el("tr"),[d.day,d.newCount+"曲",d.currentCount+"曲",d.achieved+"曲"]));
    $("daily-more").hidden=dailyLimit>=rows.length;
    $("trend-summary").textContent=rows.length?rows.at(-1).day+" ～ "+rows[0].day+" · 現在 "+bundle.record.counts.achieved+"曲":"まだ記録がありません。";
    requestAnimationFrame(drawTrend);
}
function drawTrend(){
    const canvas=$("trend-chart");if(!bundle||tab!=="stats"||!canvas.clientWidth)return;
    const data=trendRows(),w=canvas.clientWidth,h=230,dpr=Math.min(2,devicePixelRatio||1);
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    const ctx=canvas.getContext("2d");if(!ctx)return;ctx.scale(dpr,dpr);
    const style=getComputedStyle(document.documentElement),fg=style.getPropertyValue("--subtext").trim()||"#607078",
        line=style.getPropertyValue("--border").trim()||"#cfdcda",accent=style.getPropertyValue("--primary-dark").trim()||"#10867e";
    const x0=39,x1=Math.max(x0+4,w-12),y0=12,y1=h-28;
    const highest=Math.max(1,...data.map(d=>d.achieved)),step=Math.max(1,Math.ceil(highest/4)),max=step*Math.ceil(highest/step);
    ctx.font="11px sans-serif";ctx.textBaseline="middle";ctx.strokeStyle=line;ctx.fillStyle=fg;ctx.lineWidth=1;
    for(let n=0;n<=max;n+=step){const y=y1-(y1-y0)*n/max;ctx.beginPath();ctx.moveTo(x0,y);ctx.lineTo(x1,y);ctx.stroke();ctx.textAlign="right";ctx.fillText(String(n),x0-5,y);}
    if(!data.length)return;
    const day=d=>Date.parse(d.day+"T00:00:00Z"),first=day(data[0]),last=day(data.at(-1)),span=Math.max(86400000,last-first);
    const px=d=>x0+(x1-x0)*(day(d)-first)/span,py=d=>y1-(y1-y0)*d.achieved/max;
    ctx.strokeStyle=accent;ctx.lineWidth=2.5;ctx.beginPath();ctx.moveTo(px(data[0]),py(data[0]));
    for(let i=1;i<data.length;i++){ctx.lineTo(px(data[i]),py(data[i-1]));ctx.lineTo(px(data[i]),py(data[i]));}
    if(data.length===1)ctx.lineTo(x1,py(data[0]));
    ctx.stroke();
    ctx.fillStyle=accent;const lastPoint=data.at(-1);ctx.beginPath();ctx.arc(data.length===1?x1:px(lastPoint),py(lastPoint),3.5,0,Math.PI*2);ctx.fill();
    ctx.fillStyle=fg;ctx.textAlign="left";ctx.fillText(data[0].day,x0,y1+15);
    if(data.length>1){ctx.textAlign="right";ctx.fillText(lastPoint.day,x1,y1+15);}
    canvas.setAttribute("aria-label","累計達成曲数の推移 "+data[0].day+" "+data[0].achieved+"曲 から "+lastPoint.day+" "+lastPoint.achieved+"曲。詳しくは日別表を参照。");
}
function renderAppearances(){
    const body=$("appearance-table"),rows=analysis.ranking;body.replaceChildren();
    for(const [i,x] of rows.slice(0,appearanceLimit).entries())body.append(row(el("tr"),[i+1,x.title+(x.removed?"（現在対象外）":""),x.count+"回",percent(x.rate)]));
    if(!rows.length)body.append(row(el("tr"),["—","まだ出現記録がありません","—","—"]));
    $("appearance-more").hidden=appearanceLimit>=rows.length;
    $("appearance-summary").textContent="対象曲の出現 "+analysis.targetHits+"回 / 総プレイ "+bundle.record.counts.plays+"回（"+percent(analysis.hitRate)+"） · 対象外記録 "+analysis.outside+"回";
}
function renderHistory(){
    const holder=$("history-list");holder.replaceChildren();
    const q=$("history-search").value.normalize("NFKC").toLowerCase().trim(),filter=$("history-filter").value;
    const rows=hist.filter(e=>(!q||e.search.includes(q))&&(filter==="all"||filter==="plays"&&e.kind==="play"||filter==="effective"&&e.counted||filter==="achievements"&&e.newAchievement||filter==="canceled"&&e.canceled));
    $("history-count").textContent=Math.min(historyLimit,rows.length)+" / "+rows.length+"件表示";
    for(const e of rows.slice(0,historyLimit)){
        const item=el("article",undefined,"ch-history-row"+(e.canceled?" is-canceled":"")),copy=el("div",undefined,"ch-history-copy");
        const status=e.canceled?"取り消し済み":e.kind==="play"?(e.counted?"集計中":"回数リセット前"):e.kindLabel;
        copy.append(el("strong",e.title),el("span",U.fmt(e.at)+" · "+e.kindLabel+" · "+status+(e.bingoSource?" · ビンゴ連携":""),"ch-muted"));
        item.append(copy);
        if(e.canDelete){const b=btn("取消",()=>correct(e),"btn ch-danger");b.dataset.deletePlay=e.id;b.setAttribute("aria-label",e.title+" の "+U.fmt(e.at)+" の記録を取り消す");item.append(b);}
        holder.append(item);
    }
    if(!rows.length)holder.append(empty("該当する履歴がありません。"));
    $("history-more").hidden=historyLimit>=rows.length;setControls();
}
function renderBadges(){
    const holder=$("badge-list");holder.replaceChildren();
    for(const item of analysis.badges){
        const card=el("article",undefined,"ch-badge-card");card.append(el("span",item.key==="full"?"🏆":item.key.startsWith("unit:")?"🎵":"★","ch-badge-symbol"),el("strong",item.label),el("span",U.fmt(item.at),"ch-muted"));holder.append(card);
    }
    if(!analysis.badges.length)holder.append(empty("まだバッジがありません。最初の記念達成を目指しましょう。"));
    const next=S.nextMilestone(bundle.summary);$("badge-next").textContent=next?"次の記念達成まであと "+next.count+"曲（"+next.label+"）":bundle.record.counts.rate===1?"全曲達成！":"";
    $("celebration-enabled").checked=S.playPreferences(bundle.record.preferences?.play).celebrate;
}
function renderCompare(){
    const holder=$("compare-output");holder.replaceChildren();
    if(!compareData)return;
    const c=compareData.value,other=compareData.record;
    const names=[bundle.record.name,other.name];
    const table=el("table"),head=el("thead"),tr=el("tr");
    for(const name of ["指標",...names])tr.append(el("th",name));
    head.append(tr);table.append(head);
    const body=el("tbody");
    for(const values of [
        ["対象楽曲",c.a.total+"曲",c.b.total+"曲"],["達成曲",c.a.achieved+"曲",c.b.achieved+"曲"],["達成率",percent(c.a.rate),percent(c.b.rate)],
        ["総プレイ",c.a.plays+"回",c.b.plays+"回"],["共通対象 "+c.common.total+"曲",c.common.a+"曲",c.common.b+"曲"],
        ["共通対象達成率",c.common.total?percent(c.common.rateA):"—",c.common.total?percent(c.common.rateB):"—"]
    ])body.append(row(el("tr"),values));table.append(body);
    const scroll=el("div",undefined,"ch-table-scroll");scroll.append(table);holder.append(scroll,el("h3","楽曲別出現回数の比較"));
    const table2=el("table"),header=el("thead"),tr2=el("tr");for(const name of ["楽曲",names[0],names[1],"差（A−B）"])tr2.append(el("th",name));header.append(tr2);table2.append(header);
    const tb=el("tbody");for(const x of c.plays.slice(0,compareLimit))tb.append(row(el("tr"),[x.title,x.a,x.b,(x.difference>0?"+":"")+x.difference]));
    if(!c.plays.length)tb.append(row(el("tr"),["記録なし","—","—","—"]));table2.append(tb);
    const sc=el("div",undefined,"ch-table-scroll");sc.append(table2);holder.append(sc);
    if(c.plays.length>compareLimit)holder.append(btn("さらに表示",()=>{compareLimit+=50;renderCompare();},"btn ch-more"));
}
async function selectCompare(){
    const selected=$("compare-select").value,g=++compareGeneration;compareData=null;compareLimit=50;
    $("compare-output").replaceChildren();
    if(!selected||!bundle)return;
    try{
        const other=await DB.get(selected);if(g!==compareGeneration)return;
        compareData={record:other.record,value:A.compare(bundle,other)};renderCompare();
    }catch(error){if(g===compareGeneration)$("compare-output").append(empty(U.errorMessage(error)));}
}
async function compareOptions(){
    const selected=$("compare-select").value;
    try{
        const list=await DB.list(),select=$("compare-select");
        select.replaceChildren();const first=el("option",list.some(x=>x.id!==id)?"選択してください":"別のチャレンジがありません");first.value="";select.append(first);
        for(const r of list.filter(r=>r.id!==id).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))){const o=el("option",r.name+" · "+U.rate(r)+" · "+U.fmt(r.createdAt));o.value=r.id;select.append(o);}
        if(list.some(r=>r.id===selected))select.value=selected;
        if(select.value)selectCompare();else{$("compare-output").replaceChildren();compareData=null;}
    }catch(error){$("compare-output").replaceChildren(empty(U.errorMessage(error)));}
}
function renderArchived(){
    $("catalog-review-date").textContent=bundle.record.lastCatalogReview?"最終反映："+U.fmt(bundle.record.lastCatalogReview.at)+"（"+S.labelMode(bundle.record.lastCatalogReview.mode)+"）":"まだ対象変更を反映していません。";
    const holder=$("archived-targets");holder.replaceChildren();
    for(const t of analysis.removed){
        const item=el("div",undefined,"ch-history-row"),copy=el("div",undefined,"ch-history-copy");
        copy.append(el("strong",t.title),el("span",t.unit+" · 除外 "+U.fmt(t.removedAt)+" · "+t.appeared+"回 · "+(t.marked?"過去の達成 "+U.fmt(t.marked):"未達成"),"ch-muted"));item.append(copy);holder.append(item);
    }
    if(!analysis.removed.length)holder.append(empty("現在、対象外に変更した楽曲はありません。"));
}
function updateCatalogButton(){
    $("apply-catalog").disabled=!canChange()||!catalog||catalogRevision!==bundle?.record.revision||!document.querySelector("[data-catalog-action]:checked");
}
function invalidateCatalog(message=""){
    catalog=null;catalogRevision=null;$("catalog-differences").hidden=true;
    $("catalog-add").replaceChildren();$("catalog-remove").replaceChildren();$("catalog-message").textContent=message;updateCatalogButton();
}
function candidateList(container,rows,kind,label){
    container.replaceChildren();
    const hd=el("div",undefined,"ch-section-header");hd.append(el("h3",label+" "+rows.length+"曲"));
    if(rows.length)hd.append(btn("全選択",()=>{for(const x of container.querySelectorAll("input"))x.checked=true;updateCatalogButton();},"btn"));
    container.append(hd);
    const list=el("div",undefined,"ch-catalog-list");
    for(const t of rows){
        const name=el("label",undefined,"ch-catalog-row"),input=el("input");input.type="checkbox";input.dataset.catalogAction=kind;input.value=String(t.id);input.onchange=updateCatalogButton;
        name.append(input,el("span",t.title+" · "+t.unit));list.append(name);
    }
    if(!rows.length)list.append(empty("該当曲なし"));container.append(list);
}
async function checkCatalog(){
    if(!bundle||catalogLoading||busy)return;
    catalogLoading=true;invalidateCatalog("最新データを確認中…");setControls();
    const revision=bundle.record.revision;
    try{
        const result=await ChallengeMusic.loadCatalog();
        if(!bundle||bundle.record.revision!==revision){invalidateCatalog("記録が更新されました。もう一度比較してください。");return;}
        const plan=S.catalogPlan(bundle.targets,result.songs,result.mode);
        catalog=result;catalogRevision=revision;
        $("catalog-message").textContent=S.labelMode(result.mode)+" · "+(plan.add.length||plan.remove.length?"変更する曲を選択してください。":"変更候補はありません。");
        $("catalog-differences").hidden=!(plan.add.length||plan.remove.length);
        candidateList($("catalog-add"),plan.add,"add","追加・再追加候補");
        candidateList($("catalog-remove"),plan.remove,"remove","対象外候補");
    }catch(error){invalidateCatalog("比較できませんでした："+U.errorMessage(error));}
    finally{catalogLoading=false;setControls();}
}
async function applyCatalog(){
    if(!canChange()||!catalog||catalogRevision!==bundle.record.revision)return;
    const selected=kind=>[...document.querySelectorAll('[data-catalog-action="'+kind+'"]:checked')].map(x=>Number(x.value));
    const addIds=selected("add"),removeIds=selected("remove");
    if(!addIds.length&&!removeIds.length)return;
    if(!confirm("追加 "+addIds.length+"曲、対象外 "+removeIds.length+"曲を反映しますか？ 過去の記録は維持されます。"))return;
    const snapshot=catalog;
    await change(()=>DB.updateCatalog(id,bundle.record.revision,{songs:snapshot.songs,mode:snapshot.mode,metadata:snapshot.metadata,addIds,removeIds}),"対象曲を変更しました。");
}
function render(){
    $("stats-title").textContent=bundle.record.name;
    const lock=bundle.record.preferences?.play?.locked;
    $("checkpoint-note").hidden=!bundle.events.some(e=>e.kind==="checkpoint");
    $("stats-subtitle").textContent=U.label(bundle.record)+" · "+S.labelMode(bundle.record.eligibilityMode)+(lock?" · ロック中（プレイ画面で解除）":"");
    const c=bundle.record.counts;
    $("stats-achieved").textContent=c.achieved+" / "+c.total+"曲";$("stats-rate").textContent=U.rate(bundle.record);$("stats-progress").replaceChildren(U.progress(bundle.record));
    $("stats-plays").textContent=c.plays+"回";$("stats-remaining").textContent=c.remaining+"曲";$("stats-badge-count").textContent=analysis.badges.length+"個";
    $("stats-body").hidden=false;
    renderGroups($("unit-stats"),analysis.units);renderGroups($("year-stats"),analysis.years);renderGroups($("type-stats"),analysis.types);
    renderDaily();renderAppearances();renderHistory();renderBadges();renderArchived();compareOptions();showTab(tab);setControls();
}
async function load(){
    const g=++generation;loading=true;setControls();
    try{
        const next=await DB.detail(id);if(g!==generation)return false;
        if(catalog&&next.record.revision!==catalogRevision)invalidateCatalog("記録が更新されました。再確認してください。");
        bundle=next;analysis=A.summarize(next);hist=A.history(next);
        loading=false;render();U.toast("");return true;
    }catch(error){
        if(g!==generation)return false;
        bundle=null;loading=false;$("stats-body").hidden=true;setControls();U.toast(U.errorMessage(error),true);return false;
    }
}
async function change(fn,message){
    if(!canChange())return;
    busy=true;setControls();
    try{await fn();if(await load())U.toast(message);}
    catch(error){await load();U.toast(U.errorMessage(error),true);}
    finally{busy=false;setControls();}
}
function correct(e){
    if(!canChange()||!confirm(e.title+"（"+U.fmt(e.at)+"）のプレイ記録を取り消しますか？ 達成・出現回数を再計算します。"))return;
    change(()=>DB.append(id,bundle.record.revision,{kind:"deletePlay",refEventId:e.id}),"プレイ記録を取り消しました。");
}
function reset(kind){
    if(!canChange())return;
    const marks=kind==="resetMarks";
    if(!confirm(marks?"現在の達成状況をリセットしますか？ 出現回数・過去の履歴・バッジは残ります。":"総プレイ回数と全楽曲の出現回数を0にしますか？ 達成状況・過去の履歴・バッジは残ります。"))return;
    change(()=>DB.append(id,bundle.record.revision,{kind}),marks?"達成状況をリセットしました。":"プレイ・出現回数をリセットしました。");
}
$("stats-back").href=id?U.url(id):"challenge.html";
$("image-link").href="challenge-result.html?id="+encodeURIComponent(id||"");
for(const b of document.querySelectorAll("[data-tab]"))b.onclick=()=>showTab(b.dataset.tab);
$("trend-period").onchange=()=>{dailyLimit=30;renderDaily();};
$("daily-more").onclick=()=>{dailyLimit+=30;renderDaily();};
$("appearance-more").onclick=()=>{appearanceLimit+=30;renderAppearances();};
for(const k of ["history-search","history-filter"])$(k).oninput=()=>{historyLimit=50;renderHistory();};
$("history-more").onclick=()=>{historyLimit+=50;renderHistory();};
$("reset-marks").onclick=()=>reset("resetMarks");$("reset-counts").onclick=()=>reset("resetCounts");
$("compare-select").onchange=selectCompare;
$("check-catalog").onclick=checkCatalog;$("apply-catalog").onclick=applyCatalog;
$("celebration-enabled").onchange=async()=>{
    if(!bundle)return;
    try{const p=await DB.saveCelebration(id,$("celebration-enabled").checked);if(bundle)bundle.record.preferences={...bundle.record.preferences,play:p};}
    catch(error){U.toast(U.errorMessage(error),true);await load();}
};
window.addEventListener("resize",drawTrend);
new MutationObserver(()=>requestAnimationFrame(drawTrend)).observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});
window.addEventListener("challenge-data-changed",()=>{if(!busy)load();});
window.addEventListener("focus",()=>{if(!busy)load();});
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&!busy)load();});
load();
})();
