(() => {
"use strict";
const S=MusicSelectionState,I=MusicSelectionImage,T=MusicSelectionTransfer,DB=MusicSelectionStorage,U=MusicSelectionUI,R=MusicSelectionResultUI,E=ChallengeExportUI,{$}=U;
let model=null,eligible=null,limit=60,busy=false,generation=0,saved=false;
const say=(m,e=false)=>U.message("status",m,e);
function buttons(){for(const k of ["open","input","file"])$(k).disabled=busy;$("save").disabled=busy||saved||!model;$("create-bingo").disabled=busy||!model;}
function songs(){
    if(!model)return;const rows=I.ordered(S.resultRows(model),I.settings(model.record.imageSettings)),shown=rows.slice(0,limit);
    $("grid").replaceChildren(...shown.map(t=>R.songCard(t,eligible)));$("count").textContent=shown.length+" / "+rows.length+"曲";$("more").hidden=rows.length<=limit;
}
function render(){
    const r=model.record,s=I.settings(r.imageSettings),rows=S.resultRows(model);
    $("name").textContent=r.name;$("info").textContent=rows.length+"曲・作成 "+U.fmt(r.createdAt);
    $("filters").textContent="作成時条件："+r.creationFilters.units.join("・")+" / "+({all:"全種類",original:"書き下ろし",cover:"既存曲"}[r.creationFilters.musicType])+" / "+(r.creationFilters.years===null?"全実装年":r.creationFilters.years.join("・")+"年");
    $("image-settings").textContent="画像設定："+(s.title||r.name)+(s.subtitle?" / "+s.subtitle:"")+"・"+I.TYPES[s.type]+"・"+(s.ratio==="square"?"正方形":"縦長")+"・"+(s.theme.startsWith("unit:")?s.theme.slice(5):{white:"ホワイト",dark:"ダーク",pink:"ピンク",blue:"ブルー",purple:"パープル",mint:"ミント",gradient:"グラデーション",custom:"自由指定"}[s.theme]);
    $("eligibility").textContent=eligible?"現在の選曲対象外："+rows.filter(t=>!eligible.has(t.id)).length+"曲。過去の選曲は保持します。":"現在の選曲対象は未確認です。";
    $("preview").hidden=false;songs();buttons();
}
async function open(get){
    if(busy)return;busy=true;buttons();const g=++generation;model=null;saved=false;$("preview").hidden=true;$("saved").textContent="";$("copy-fallback-row").hidden=true;$("result-link").hidden=true;say("共有情報を読み込み中…");
    try{
        model=await get();if(g!==generation)return;limit=60;render();say("共有時点の選曲結果です。保存するまでマイセレクションには追加されません。");
    }catch(e){if(g===generation){model=null;say("読み込み失敗："+U.errorText(e),true);}}
    finally{if(g===generation){busy=false;buttons();}}
}
$("form").onsubmit=e=>{e.preventDefault();open(()=>T.decode($("input").value));};
$("file").onchange=()=>{const f=$("file").files[0];if(!f)return;open(async()=>{if(f.size>T.MAX_BYTES)throw Error("ファイルが大きすぎます。");const p=JSON.parse(await f.text());if(p?.format!=="proseka-selection-share"||p.version!==1)throw Error("共有用JSONの形式ではありません。");return T.fromPayload(p.payload);});$("file").value="";};
$("more").onclick=()=>{limit+=60;songs();};
$("copy").onclick=async()=>{if(!model)return;try{await E.copy(T.shareText(model));$("saved").textContent="楽曲名をコピーしました。";$("copy-fallback-row").hidden=true;}catch(e){$("saved").textContent="下のテキストを手動でコピーしてください。";$("copy-fallback").value=T.shareText(model);$("copy-fallback-row").hidden=false;$("copy-fallback").focus();$("copy-fallback").select();}};
$("create-bingo").onclick=()=>{if(!model||busy)return;try{location.href=SelectionLink.handoff(SelectionLink.selection(model));}catch(e){say("引き継ぎ失敗："+U.errorText(e),true);}};
$("save").onclick=async()=>{
    if(!model||busy||saved)return;busy=true;buttons();
    try{const [r]=await DB.importBundles([model]);saved=true;$("saved").textContent="新しいセレクションとして保存しました。";$("result-link").href=U.resultUrl(r.id);$("result-link").hidden=false;}
    catch(e){say(U.errorText(e),true);}finally{busy=false;buttons();}
};
(async()=>{
    let incoming=location.hash.slice(1);
    if(!incoming&&new URLSearchParams(location.search).get("incoming")==="1"){
        try{incoming=sessionStorage.getItem("prosekaSelectionIncomingV1")||"";sessionStorage.removeItem("prosekaSelectionIncomingV1");}catch{}
        history.replaceState(null,"",location.pathname);
        if(!incoming)say("共有コードを入力してください。");
    }
    if(incoming){$("input").value=incoming;await open(()=>T.decode(incoming));}
    try{const c=await MusicSelectionCatalog.load();eligible=new Set(c.targets.map(t=>t.id));if(model)render();}catch{}
})();
})();
