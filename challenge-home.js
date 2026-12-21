(() => {
"use strict";
const $=id=>document.getElementById(id);
let generation=0;
async function refresh(){
    const g=++generation;
    const resume=$("challenge-home-resume"),recentPanel=$("challenge-home-recent"),empty=$("challenge-home-empty");
    try{
        const all=await ChallengeStorage.list();if(g!==generation)return;
        const active=all.filter(r=>!r.endedAt);
        const recent=ChallengeState.mostRecent(all)||all.slice().sort((a,b)=>String(b.updatedAt||b.createdAt).localeCompare(String(a.updatedAt||a.createdAt)))[0];
        $("challenge-home-count").textContent=all.length+" / 50件（未終了 "+active.length+"件）";
        if(!recent){resume.hidden=true;resume.removeAttribute("href");recentPanel.hidden=true;empty.hidden=false;empty.textContent="保存チャレンジはありません";return;}
        recentPanel.hidden=false;empty.hidden=true;
        $("challenge-home-name").textContent=recent.name;
        $("challenge-home-progress").textContent=(recent.endedAt?"終了済み · ":"")+recent.counts.achieved+" / "+recent.counts.total+"曲・"+(recent.counts.rate*100).toFixed(1)+"%";
        const bar=$("challenge-home-bar");bar.max=Math.max(1,recent.counts.total);bar.value=recent.counts.achieved;
        resume.href="challenge-play.html?id="+encodeURIComponent(recent.id);resume.textContent=recent.endedAt?"記録を見る":"続きから";resume.hidden=false;
    }catch(error){
        if(g!==generation)return;
        $("challenge-home-count").textContent="保存状況を読み込めません";
        recentPanel.hidden=true;resume.hidden=true;resume.removeAttribute("href");empty.hidden=false;empty.textContent="マイチャレンジから保存状況を確認してください。";
    }
}
window.addEventListener("challenge-data-changed",refresh);window.addEventListener("focus",refresh);window.addEventListener("pageshow",refresh);
refresh();
})();
