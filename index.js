(() => {
"use strict";
const $=id=>document.getElementById(id);
function notify(message){const el=$("notice");el.textContent=message;el.hidden=false;el.scrollIntoView({block:"nearest"});}
$("share-form").addEventListener("submit",event=>{
    event.preventDefault();$("notice").hidden=true;
    try{
        const input=$("share-input").value.trim();
        if(!input||input.length>502048)throw Error("共有URL・コードが不正です。");
        let code=input,expected=null;
        if(/^https?:\/\//i.test(input)){
            const u=new URL(input);
            if(u.username||u.password)throw Error("共有URLが不正です。");
            const page=u.pathname.split("/").pop();
            expected={"share.html":"PB1.","challenge-share.html":"PC1.","selection-share.html":"PS1."}[page];
            if(typeof expected!=="string")throw Error("対応する共有ページのURLを入力してください。");
            code=u.hash.slice(1);
            if(!code.startsWith(expected))throw Error("共有URLとコードの種類が一致しません。");
        }
        // Always navigate to this site's own receiver, never a pasted host.
        if(code.startsWith("PS1.")){
            if(code.length>500000||!/^PS1\.[zj][A-Za-z0-9_-]+$/.test(code))throw Error("セレクション共有コードが不正です。");
            if(code.length>7000){
                try{sessionStorage.setItem("prosekaSelectionIncomingV1",code);location.href="selection-share.html?incoming=1";}
                catch{throw Error("長いコードは推し曲の共有画面から直接入力してください。");}
            }else location.href="selection-share.html#"+code;
            return;
        }
        if(code.startsWith("PC1.")){
            if(code.length>180000||!/^PC1\.[zj][A-Za-z0-9_-]+$/.test(code))throw Error("チャレンジ共有コードが不正です。");
            if(code.length>7000){
                try{sessionStorage.setItem("prosekaChallengeIncomingV1",code);location.href="challenge-share.html?incoming=1";}
                catch{throw Error("長いコードはチャレンジの共有画面から直接入力してください。");}
            }else location.href="challenge-share.html#"+code;
            return;
        }
        if(!code.startsWith("PB1."))throw Error("対応する共有コードを入力してください。");
        const p=BingoShare.decode(input);location.href=BingoShare.url(BingoShare.encode(p));
    }catch(e){notify(e.message||"共有データを開けませんでした。");}
});
$("share-input").addEventListener("input",()=>{$("notice").hidden=true;});

// The three storage areas are independent. A problem in a single area affects only its own card.
const byDate=(a,b)=>String(b.updatedAt||b.createdAt||"").localeCompare(String(a.updatedAt||a.createdAt||""));
function refreshBingo(){
    const resume=$("resume");resume.disabled=true;resume.onclick=null;resume.textContent="続きから";
    $("bingo-home-detail").textContent="";
    try{
        const cards=BingoStorage.getCards(),drafts=Session.getDrafts();
        const active=[...drafts.map(d=>({row:d,draft:true})),...cards.filter(c=>!c.attempt?.completedAt).map(c=>({row:c,draft:false}))].sort((a,b)=>byDate(a.row,b.row));
        const recent=active[0]||cards.slice().sort(byDate).map(c=>({row:c,draft:false}))[0];
        $("saved-count").textContent=BingoStorage.usedSlots()+" / "+BingoStorage.LIMIT+"件（完成 "+cards.length+"件・編集中 "+drafts.length+"件）";
        if(!recent){$("resume-label").textContent="保存カードはありません";return;}
        const {row,draft}=recent;
        if(typeof row.id!=="string"||!row.id||!Array.isArray(row.cells))throw Error("カード情報が不正です。");
        $("resume-label").textContent=row.name||"マイビンゴ";
        const total=row.cells.filter(c=>c!=="FREE").length,placed=row.cells.filter(Number.isInteger).length;
        $("bingo-home-detail").textContent=draft?(row.editOf?"再編集中":"作成途中")+" · "+placed+" / "+total+"曲配置":(row.attempt?.completedAt?"達成済み":"プレイ中")+" · "+(row.attempt?.marked?.length||0)+" / "+placed+"曲達成";
        resume.textContent=!draft&&row.attempt?.completedAt?"カードを見る":"続きから";resume.disabled=false;
        resume.onclick=()=>location.href=(draft?"create.html?id=":"play.html?id=")+encodeURIComponent(row.id);
    }catch{
        $("saved-count").textContent="保存状況を読み込めません";
        $("resume-label").textContent="マイビンゴから保存状況を確認してください。";
    }
}
window.addEventListener("pageshow",refreshBingo);window.addEventListener("focus",refreshBingo);
window.addEventListener("storage",e=>{if(e.key===null||e.key===window.BingoStorage?.KEY||e.key==="prosekaBingoV1:cards"||e.key==="prosekaBingoV1:draft")refreshBingo();});
window.addEventListener("bingo-settings-restored",refreshBingo);refreshBingo();

async function load(){
    try{
        const songs=await MusicData.load({includeUnavailable:true}),mode=MusicData.eligibilityMode();
        const unknown=songs.filter(m=>m.isAvailable!==false&&m.isCheerfulEligible==null).length;
        $("music-count").textContent=songs.length+"曲";
        $("pool-count").textContent=MusicData.filter(songs).length+"曲";
        $("pool-label").textContent=mode==="confirmed"?"確認済み抽選対象":mode==="provisional"?"暫定抽選対象":"仮の抽選対象";
        $("music-status").textContent=mode==="provisional"?
            "先行公開：管理者が対象外と判断した曲を除いた暫定候補です。チアフルライブの正式な抽選範囲は未確認です（未確認 "+unknown+"曲）。":
            "選曲対象未確認："+unknown+"曲（"+(mode==="confirmed"?"抽選から除外":"開発用データ")+"）";
    }catch(error){$("music-status").textContent="楽曲データを読み込めません。ページを再読み込みしてください。";console.error(error);}
}
load();
fetch("./data/metadata.json",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(m=>{if(m&&typeof m.updatedAt==="string"){const d=new Date(m.updatedAt);if(Number.isFinite(d.getTime()))$("updated").textContent=d.toLocaleString("ja-JP",{timeZone:"Asia/Tokyo"})+" JST";}}).catch(()=>{});
})();
