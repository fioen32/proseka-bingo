(() => {
"use strict";
const $=id=>document.getElementById(id);
let generation=0;
async function refresh(){
    const g=++generation,link=$("selection-home-resume"),title=$("selection-home-name"),progress=$("selection-home-progress");
    try{
        const rows=await MusicSelectionStorage.list();if(g!==generation)return;
        const byDate=(a,b)=>String(b.updatedAt||b.createdAt).localeCompare(String(a.updatedAt||a.createdAt));
        const active=rows.filter(r=>r.status==="draft"||r.editing).sort(byDate);
        const recent=active[0]||rows.filter(r=>r.status==="completed").sort(byDate)[0];
        $("selection-home-count").textContent=rows.length+" / 50件（作成途中 "+rows.filter(r=>r.status==="draft").length+"件・完成 "+rows.filter(r=>r.status==="completed").length+"件）";
        if(!recent){link.hidden=true;link.removeAttribute("href");title.textContent="保存セレクションはありません";progress.textContent="";return;}
        title.textContent=recent.name;
        if(recent.status==="draft"){progress.textContent="作成途中 · "+recent.counts.selected+" / "+recent.goalCount+"曲";link.textContent="続きから";}
        else if(recent.editing){progress.textContent="再編集中（完成版 "+recent.counts.selected+"曲）";link.textContent="続きから";}
        else{progress.textContent="完成済み · "+recent.counts.selected+"曲";link.textContent="結果を見る";}
        link.href=(recent.status==="draft"||recent.editing?"selection-edit.html?id=":"selection-result.html?id=")+encodeURIComponent(recent.id);
        link.hidden=false;
    }catch(e){
        if(g!==generation)return;
        $("selection-home-count").textContent="保存状況を読み込めません";
        title.textContent="マイセレクションから保存状況を確認してください。";progress.textContent="";link.hidden=true;link.removeAttribute("href");
    }
}
window.addEventListener("selection-data-changed",refresh);window.addEventListener("pageshow",refresh);window.addEventListener("focus",refresh);refresh();
})();
