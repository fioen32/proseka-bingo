(() => {
"use strict";
// Independent of index.js: a storage failure never blocks the existing bingo.
const $=id=>document.getElementById(id);
let generation=0;
async function refresh(){
    const g=++generation;
    try{
        const all=await ChallengeStorage.list();if(g!==generation)return;
        const active=all.filter(r=>!r.endedAt), recent=ChallengeState.mostRecent(all);
        $("challenge-home-count").textContent=active.length+"件の未終了チャレンジ";
        const resume=$("challenge-home-resume");
        if(!recent){resume.hidden=true;$("challenge-home-recent").hidden=true;return;}
        $("challenge-home-recent").hidden=false;
        $("challenge-home-name").textContent=recent.name;
        $("challenge-home-progress").textContent=recent.counts.achieved+" / "+recent.counts.total+"曲・"+(recent.counts.rate*100).toFixed(1)+"%";
        const bar=$("challenge-home-bar");bar.max=Math.max(1,recent.counts.total);bar.value=recent.counts.achieved;
        resume.href="challenge-play.html?id="+encodeURIComponent(recent.id);resume.hidden=false;
    }catch(error){if(g!==generation)return;$("challenge-home-count").textContent="チャレンジ保存領域を読み込めません";$("challenge-home-recent").hidden=true;$("challenge-home-resume").hidden=true;}
}
window.addEventListener("challenge-data-changed",refresh);window.addEventListener("focus",refresh);window.addEventListener("pageshow",refresh);
refresh();
})();
