(() => {
"use strict";
const $ = id => document.getElementById(id);
function notify(message){const el=$("notice");el.textContent=message;el.hidden=false;el.scrollIntoView({block:"nearest"});}
document.querySelectorAll("[data-pending]").forEach(button=>button.addEventListener("click",()=>notify(`${button.dataset.pending}機能は今後実装します。`)));
$("share-form").addEventListener("submit",event=>{event.preventDefault();try{const p=BingoShare.decode($("share-input").value);location.href=BingoShare.url(BingoShare.encode(p));}catch(e){notify(e.message);}});
document.querySelectorAll("[data-create]").forEach(b=>b.onclick=()=>location.href="create.html?new=1");
try{const cards=BingoStorage.getCards().sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt)));const draft=Session.getDraft();$("saved-count").textContent=`${BingoStorage.usedSlots()} / ${BingoStorage.LIMIT}件`;const recent=cards[0];const useDraft=draft&&(!recent||draft.updatedAt>=recent.updatedAt);$("resume").disabled=!draft&&!recent;$("resume-label").textContent=useDraft?"作成途中："+draft.name:recent?"プレイ："+recent.name:"保存カードはありません";$("resume").onclick=()=>location.href=useDraft?"create.html?id="+encodeURIComponent(draft.id):"play.html?id="+encodeURIComponent(recent.id);$("my-bingo").onclick=()=>location.href="history.html";}catch(e){$("saved-count").textContent="保存データを読み込めません";$("resume-label").textContent=e.message;}
async function load(){try{const songs=await MusicData.load({includeUnavailable:true});$("music-count").textContent=`${songs.length}曲`;$("pool-count").textContent=`${MusicData.filter(songs).length}曲`;const unknown=songs.filter(m=>m.isCheerfulEligible==null).length;const confirmed=MusicData.eligibilityMode()==="confirmed";$("pool-label").textContent=confirmed?"確認済み抽選対象":"仮の抽選対象";$("music-status").textContent=`選曲対象未確認：${unknown}曲（${confirmed?"抽選から除外":"開発用データ"}）`;}catch(error){$("music-status").textContent="楽曲データを読み込めません。ローカルサーバーから開いてください。";console.error(error);}}
load();
fetch("./data/metadata.json",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(m=>{if(m&&typeof m.updatedAt==="string"){const d=new Date(m.updatedAt);if(Number.isFinite(d.getTime()))$("updated").textContent=d.toLocaleString("ja-JP",{timeZone:"Asia/Tokyo"})+" JST";}}).catch(()=>{});
})();
