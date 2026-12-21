(() => {
"use strict";
const S=MusicSelectionState,I=MusicSelectionImage,T=MusicSelectionTransfer,DB=MusicSelectionStorage,U=MusicSelectionUI,E=ChallengeExportUI,{$,element:el}=U;
const q=new URLSearchParams(location.search),id=q.get("id"),a=q.get("a"),b=q.get("b"),comparison=!!(a&&b);
let bundle=null,other=null,prefs=null,plan=null,page=0,blob=null,token=0,timer=null,saving=false,queued=false,saveError=false,stale=false,codeGen=0,shareUrl="",codeBusy=false;
const fields=["type","title","subtitle","theme","color","color2","ratio","order"];
const say=(v,error=false)=>U.message("status",v,error);
function options(id,items){$(id).replaceChildren(...Object.entries(items).map(([v,t])=>{const o=el("option",t);o.value=v;return o;}));}
options("type",I.TYPES);options("theme",{white:"ホワイト",dark:"ダーク",pink:"ピンク",blue:"ブルー",purple:"パープル",mint:"ミント",custom:"自由指定",gradient:"グラデーション",...Object.fromEntries(MusicData.UNITS.map(u=>["unit:"+u.name,u.name]))});
for(const [key,label] of Object.entries(I.FLAGS)){const l=el("label",undefined,"ms-option"),i=el("input");i.type="checkbox";i.id="flag-"+key;l.append(i,el("span",label));$("flags").append(l);}
function read(){return I.settings({...Object.fromEntries(fields.map(k=>[k,$(k).value])),flags:Object.fromEntries(Object.keys(I.FLAGS).map(k=>[k,$("flag-"+k).checked]))});}
function controls(){
    for(const k of fields)$(k).value=prefs[k];for(const k of Object.keys(I.FLAGS))$("flag-"+k).checked=prefs.flags[k];
    details();
}
function details(){
    $("colors").hidden=!["gradient","custom"].includes(prefs.theme);$("color2-row").hidden=prefs.theme!=="gradient";
    const only=prefs.type==="jackets"&&!comparison;
    $("type-note").textContent=only?"ジャケットだけの種類では楽曲名・内訳・サイト名などを省略します。任意のタイトルとページ番号は表示できます。":prefs.type==="summary"&&!comparison?"サマリーでは統計のみ表示します。":"内訳は必要に応じて別ページに分割します。";
    for(const k of Object.keys(I.FLAGS))$("flag-"+k).disabled=only||(!comparison&&prefs.type==="summary"&&["song","unit","credits","kind","year"].includes(k));
}
function setReady(){const ready=!!blob;$("download").disabled=!ready;$("native-image").disabled=!ready||typeof navigator.share!=="function";}
function invalidateCode(){
    codeGen++;shareUrl="";$("copy-fallback-row").hidden=true;$("code").value="";$("url").value="";$("copy-code").disabled=true;$("copy-url").disabled=true;
    $("share-info").textContent="最新の設定で共有コードを作成できます。";
}
async function save(){
    if(saving||stale||!bundle)return;
    saving=true;saveError=false;$("retry-save").hidden=true;
    try{
        while(queued){queued=false;const value=structuredClone(prefs);$("save-status").textContent="設定保存中…";
            if(comparison)await DB.saveSettings("compare-image",value);else bundle=await DB.saveImageSettings(bundle.record.id,bundle.record.revision,value);
        }
        $("save-status").textContent="画像設定を保存しました。";
    }catch(e){saveError=true;queued=true;const m=U.errorText(e);stale=m.includes("別の画面")||m.includes("見つかりません");$("save-status").textContent=m+(stale?" ページを再読み込みしてください。":"");$("retry-save").hidden=stale;}
    finally{saving=false;}
}
function schedule(reset=false){
    if(reset)page=0;const g=++token;blob=null;setReady();clearTimeout(timer);
    timer=setTimeout(async()=>{
        try{
            plan=I.plan(bundle,prefs,other);page=Math.min(page,plan.pages.length-1);
            $("page").textContent=(page+1)+" / "+plan.pages.length+"ページ";$("prev").disabled=page===0;$("next").disabled=page>=plan.pages.length-1;
            $("image-info").textContent=plan.width+" × "+plan.height+" px"+(plan.pages.length>1?"・自動分割":"");
            say("画像を生成中…");
            const result=await MusicSelectionRender.render($("canvas"),plan,page,bundle,other,{isCurrent:()=>g===token});
            if(g!==token||!result)return;
            blob=result.blob;setReady();say(result.missing?result.missing+"曲のジャケットを読み込めず代替表示しています。":"",!!result.missing);
        }catch(e){if(g===token){say(U.errorText(e),true);setReady();}}
    },100);
}
function changed(){
    if(!bundle)return;
    const old=prefs;prefs=read();
    if(old.type!==prefs.type&&prefs.type==="summary"&&!["units","types","years"].some(k=>prefs.flags[k])){for(const k of ["units","types","years"])prefs.flags[k]=true;controls();}
    details();if(!comparison)invalidateCode();
    queued=true;save();schedule(old.type!==prefs.type||old.ratio!==prefs.ratio||old.order!==prefs.order);
}
for(const k of fields)$(k).addEventListener("input",changed);$("flags").addEventListener("change",changed);
$("retry-save").onclick=save;
$("prev").onclick=()=>{if(plan&&page>0){page--;schedule();}};$("next").onclick=()=>{if(plan&&page+1<plan.pages.length){page++;schedule();}};
function filename(){return E.safeName(prefs.title||(comparison?"セレクション比較":bundle.record.name))+"-"+(page+1)+".png";}
$("download").onclick=()=>{if(blob)E.download(blob,filename());};
$("native-image").onclick=async()=>{if(!blob)return;try{const file=new File([blob],filename(),{type:"image/png"});if(!navigator.canShare?.({files:[file]}))throw Error("この端末は画像ファイル共有に対応していません。PNG保存を利用してください。");await navigator.share({files:[file],title:prefs.title||bundle.record.name});}catch(e){if(e.name!=="AbortError")say(U.errorText(e),true);}};
async function copy(value){try{await E.copy(value);$("share-info").textContent="コピーしました。";$("copy-fallback-row").hidden=true;}catch(e){$("share-info").textContent="自動コピーできません。下のテキストを手動でコピーしてください。";$("copy-fallback").value=value;$("copy-fallback-row").hidden=false;$("copy-fallback").focus();$("copy-fallback").select();}}
$("generate").onclick=async()=>{
    if(!bundle||codeBusy)return;const gen=++codeGen;codeBusy=true;$("generate").disabled=true;$("share-info").textContent="共有コード作成中…";
    try{const code=await T.encode(T.payload(bundle,prefs));if(gen!==codeGen)return;
        shareUrl=T.url(code,location.href);$("code").value=code;$("url").value=shareUrl;$("copy-code").disabled=false;$("copy-url").disabled=!shareUrl;
        $("share-info").textContent=shareUrl?"共有URL・コードを作成しました。":"URLが長いため共有コードまたはJSONを利用してください。";
    }catch(e){if(gen===codeGen)$("share-info").textContent=U.errorText(e);}finally{codeBusy=false;$("generate").disabled=false;}
};
$("share-json").onclick=()=>{try{const data=JSON.stringify({format:"proseka-selection-share",version:1,payload:T.payload(bundle,prefs)},null,2),file=new Blob([data],{type:"application/json"});if(file.size>T.MAX_BYTES)throw Error("共有用JSONが大きすぎます。");E.download(file,E.safeName(bundle.record.name)+"-share.json");}catch(e){$("share-info").textContent=U.errorText(e);}};
$("copy-code").onclick=()=>copy($("code").value);$("copy-url").onclick=()=>copy(shareUrl);
const site=()=>new URL("index.html",location.href).href;
const shareModel=()=>({...bundle,record:{...bundle.record,imageSettings:prefs}});
$("copy-text").onclick=()=>copy(T.shareText(shareModel(),shareUrl||site()));
$("share-x").onclick=()=>{const u=new URL("https://twitter.com/intent/tweet");u.searchParams.set("text",T.shareText(shareModel(),shareUrl&&shareUrl.length<1600?shareUrl:site(),true));window.open(u.href,"_blank","noopener,noreferrer");};
$("native-text").onclick=async()=>{const text=T.shareText(shareModel(),shareUrl||site());if(typeof navigator.share!=="function"){copy(text);return;}try{await navigator.share({text});}catch(e){if(e.name!=="AbortError")$("share-info").textContent=U.errorText(e);}};
window.addEventListener("beforeunload",e=>{if(saving||queued||saveError){e.preventDefault();e.returnValue="";}});
$("back").addEventListener("click",e=>{if(saving){e.preventDefault();$("save-status").textContent="設定の保存完了後に戻ってください。";}});
(async()=>{try{
    bundle=await DB.get(comparison?a:id);S.resultRows(bundle);
    if(comparison){other=a===b?bundle:await DB.get(b);S.resultRows(other);$("heading").textContent="セレクション比較画像";$("back").href="selection-compare.html?a="+encodeURIComponent(a)+"&b="+encodeURIComponent(b);$("share-panel").hidden=true;$("type-row").hidden=true;const stored=await DB.getSettings("compare-image");prefs=I.settings({...stored,type:"titles",flags:stored?.flags??{units:true,types:true,years:true}});}
    else{$("back").href=U.resultUrl(id);prefs=I.settings(bundle.record.imageSettings);}
    controls();$("body").hidden=false;schedule(true);
}catch(e){say(U.errorText(e),true);}})();
})();
