(() => {
"use strict";
const T=MusicSelectionTransfer,S=MusicSelectionState,DB=MusicSelectionStorage,U=MusicSelectionUI,E=ChallengeExportUI,{$,element:el}=U;
let rows=[],pending=null,busy=false,loaded=false,gen=0;
const say=(m,e=false)=>U.message("status",m,e);
function buttons(){$("download").disabled=busy||!loaded||!rows.length;$("file").disabled=busy;$("choice").disabled=busy||!loaded;$("restore").disabled=busy||!loaded||!pending||rows.length+pending.length>S.LIMIT;}
function preview(){
    $("records").replaceChildren();
    if(!pending){$("preview").textContent="";buttons();return;}
    $("preview").textContent=pending.length+"件を追加します。現在 "+rows.length+"件 → 復元後 "+(rows.length+pending.length)+"件 / 50件"+(rows.length+pending.length>S.LIMIT?"。上限を超えるため不要なデータを削除してください。":"。");
    for(const b of pending)$("records").append(el("li",b.record.name+"（"+(b.record.status==="draft"?"作成途中":b.record.editing?"完成・再編集中":"完成済み")+"・"+b.record.counts.selected+"曲）"));
    buttons();
}
async function refresh(){
    const g=++gen;
    try{const r=await DB.list();if(g!==gen)return;rows=S.ordered(r);loaded=true;const prev=$("choice").value;$("choice").replaceChildren();
        const all=el("option","すべてのセレクション（"+rows.length+"件）");all.value="";$("choice").append(all);
        for(const r of rows){const o=el("option",r.name+"（"+r.counts.selected+"曲）");o.value=r.id;$("choice").append(o);}
        if(rows.some(r=>r.id===prev))$("choice").value=prev;
        preview();if(!pending&&!busy)say("");
    }catch(e){if(g===gen){loaded=false;buttons();say(U.errorText(e),true);}}
}
$("download").onclick=async()=>{
    if(busy)return;busy=true;buttons();say("バックアップ作成中…");
    try{const id=$("choice").value||null,bundles=await DB.exportBundles(id),packed=T.pack(bundles),file=new Blob([JSON.stringify(packed)],{type:"application/json"});
        if(file.size>T.MAX_BYTES)throw Error("バックアップが大きすぎます。個別エクスポートを利用してください。");
        E.download(file,(id?E.safeName(bundles[0].record.name):"proseka-selections")+"-"+ChallengeState.jstDay()+".json");say(bundles.length+"件のバックアップを作成しました。");
    }catch(e){say(U.errorText(e),true);}finally{busy=false;buttons();}
};
$("file").onchange=async()=>{
    const file=$("file").files[0];pending=null;preview();if(!file)return;
    busy=true;buttons();say("バックアップを検証中…");
    try{if(file.size>T.MAX_BYTES)throw Error("ファイルが大きすぎます。");pending=T.unpack(JSON.parse(await file.text()));await refresh();say("形式を検証しました。内容を確認して復元してください。");}
    catch(e){pending=null;say("復元できません："+U.errorText(e),true);}finally{$("file").value="";busy=false;preview();}
};
$("restore").onclick=async()=>{
    if(busy||!pending||!loaded)return;if(!confirm(pending.length+"件を別件として追加しますか？ 元データは上書きしません。"))return;
    busy=true;buttons();try{const added=await DB.importBundles(pending);pending=null;await refresh();say(added.length+"件の復元が完了しました。");}
    catch(e){say(U.errorText(e),true);}finally{busy=false;preview();}
};
window.addEventListener("selection-data-changed",()=>{if(!busy)refresh();});window.addEventListener("focus",()=>{if(!busy)refresh();});
refresh().then(()=>{const id=new URLSearchParams(location.search).get("id");if(rows.some(r=>r.id===id))$("choice").value=id;});
})();
