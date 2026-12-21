(()=>{
"use strict";
const $=id=>document.getElementById(id),L=ChallengeLink,DB=ChallengeStorage,S=ChallengeState;
let card,locked=false,busy=false,linkBundle=null,linkRecords=[],linkedLimit=50,refreshGeneration=0,linkError="",celebrationText="",celebrationTimer=null;
const fmt=t=>t?new Date(t).toLocaleString("ja-JP"):"—";
const norm=t=>String(t??"").normalize("NFKC").toLowerCase().replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96));
const status=message=>$("status").textContent=message;
const linkStatus=message=>$("link-status").textContent=message;
const selected=()=>L.selection(card.attempt),pending=()=>L.pending(card.attempt);
const blocked=()=>locked||busy||!!pending();
const linkReady=()=>!!selected()&&linkBundle?.record.id===selected()&&!linkBundle.record.endedAt&&!S.playPreferences(linkBundle.record.preferences?.play).locked;
const stats=()=>Bingo.analyze(card.size,card.cells,card.attempt.marked);
function saveAttempt(attempt){card=BingoStorage.saveCard({...card,attempt},{existing:true});}
function song(id){return card.songs.find(m=>m.id===id)||{id,title:"楽曲 "+id,unit:"不明"};}
function list(el,items){el.replaceChildren(...items.map(t=>{const li=document.createElement("li");li.textContent=t;return li;}));}
function time(){if(!card)return;const a=card.attempt,seconds=Math.max(0,Math.floor((new Date(a.completedAt||Date.now())-new Date(a.startedAt))/1000));$("time").textContent="開始："+fmt(a.startedAt)+" ／ 全達成："+fmt(a.completedAt)+" ／ 経過："+Math.floor(seconds/3600)+"時間"+Math.floor(seconds/60)%60+"分"+seconds%60+"秒";}
function celebrate(before){const after=stats();if(after.completed.length>before.completed.length||after.allComplete&&!before.allComplete){celebrationText=after.allComplete?"全楽曲達成！おめでとう！":"BINGO！";$("celebrate").textContent=celebrationText;clearTimeout(celebrationTimer);celebrationTimer=setTimeout(()=>{celebrationText="";$("celebrate").textContent=stats().allComplete?"全楽曲達成！おめでとう！":"";},2500);$("board").classList.remove("celebration");void $("board").offsetWidth;$("board").classList.add("celebration");}}
/* Serialize same-card actions on browsers with Web Locks. The saved revision is
   checked again inside the lock; unsupported browsers keep the existing revision guard. */
async function run(action,{allowPending=false}={}){
    if(busy||locked||(!allowPending&&pending()))return;
    busy=true;status("");render();
    try{
        const work=async()=>{
            const latest=BingoStorage.getCard(card.id);
            if(!latest)throw Error("カードが削除されました。");
            if(latest.revision!==card.revision){card=latest;throw Error("別の画面でカードが更新されました。最新状態を確認してやり直してください。");}
            await action();
        };
        if(globalThis.navigator?.locks?.request)await navigator.locks.request("proseka-bingo-workspace",work);
        else await work();
    }catch(e){status(e.message||"操作に失敗しました。");if(pending())linkStatus("連携未解決："+(e.message||"保存処理に失敗しました。"));}
    finally{busy=false;render();refreshLinks();}
}
async function settle(skip=false){
    const op=L.verifyPending(card),result=await DB.linkedOperation(op,{skip});
    if(result==="missing"&&!skip)throw Error("連携先が削除されました。ビンゴのみで確定してください。");
    // If acknowledgement fails, keep the exact pending operation for a safe retry.
    saveAttempt(L.resolve(card,result));
    if(result==="applied")linkStatus(op.kind==="undo"?"ビンゴ操作と対応するライブ記録を取り消しました。":"ビンゴとチャレンジに保存しました。");
    else if(result==="already-corrected")linkStatus("対応するチャレンジ記録はすでに取り消されています。二重訂正は行いません。");
    else linkStatus("チャレンジは変更せず、ビンゴ側だけで確定しました。");
}
function activeTarget(mid){return linkBundle?.targets.some(t=>t.id===mid&&!t.removedAt);}
function change(mid){
    run(async()=>{
        const before=stats(),marked=card.attempt.marked.includes(mid);
        if(selected()&&!marked){
            if(!linkReady())throw Error("連携先が利用できません。連携先を確認するかOFFにしてください。");
            const hit=activeTarget(mid);
            if(!hit&&!confirm("この曲は連携先の対象外です。ビンゴを達成し、チャレンジの総プレイ回数だけ1回増やしますか？"))return;
            saveAttempt(L.toggle(card,mid,{linked:true,challengeMusicId:hit?mid:null}));
            render();celebrate(before);
            await settle();
        }else{
            saveAttempt(L.toggle(card,mid));render();celebrate(before);
            if(selected()&&marked)linkStatus("マスを解除しました。チャレンジのプレイ記録は変更していません。");
        }
    });
}
function record(mid,{outside=false}={}){
    run(async()=>{
        if(!linkReady())throw Error("連携先が利用できません。");
        if(!outside&&!activeTarget(mid))throw Error("連携先の対象楽曲が変更されました。");
        if(outside&&!confirm("チャレンジの総プレイ回数だけ1回増やしますか？"))return;
        const before=stats();
        saveAttempt(L.toggle(card,mid,{linked:true,challengeMusicId:outside?null:mid,recordOnly:true}));
        render();celebrate(before);await settle();
    });
}
function undo(){
    run(async()=>{
        const last=card.attempt.undo.at(-1);if(!last)return;
        if(last.linked&&!confirm("直前のビンゴ操作と、対応するチャレンジのライブ記録1件を取り消しますか？"))return;
        const next=L.undo(card);if(!next)return;saveAttempt(next);render();
        if(pending())await settle();
    });
}
function renderLink(){
    const id=selected(),p=pending(),bundle=linkBundle?.record.id===id?linkBundle:null;
    const ready=linkReady(),select=$("link-choice");
    $("link-indicator").textContent=p?"未解決":id?"ON":"OFF";
    const list=[new Option("連携しない（OFF）","")];
    for(const r of linkRecords.filter(r=>!r.endedAt||r.id===id))list.push(new Option(r.name+(r.endedAt?"（終了済み）":S.playPreferences(r.preferences?.play).locked?"（ロック中）":""),r.id));
    if(id&&!list.some(o=>o.value===id))list.push(new Option("現在の連携先（利用不可）",id));
    select.replaceChildren(...list);select.value=id||"";select.disabled=blocked();
    $("link-info").textContent=id?(bundle?bundle.record.name+"："+bundle.record.counts.achieved+"/"+bundle.record.counts.total+"曲 · 総"+bundle.record.counts.plays+"回"+(bundle.record.endedAt?"（終了済み）":S.playPreferences(bundle.record.preferences?.play).locked?"（ロック中）":""):linkError||"連携先を確認中…"):(linkError||"連携OFF：通常ビンゴのみ記録します。");
    $("link-search-open").disabled=blocked()||!ready;$("link-outside").disabled=blocked()||!ready;
    $("link-view").href=id?"challenge-play.html?id="+encodeURIComponent(id):"challenge.html";
    $("link-view").textContent=id?"連携先の記録を見る":"マイチャレンジ";
    $("link-pending").hidden=!p;
    if(p){
        $("link-panel").open=true;
        $("link-pending-message").textContent=(p.kind==="undo"?"ライブ記録の取り消し":p.musicId===null?"対象外ライブ登録":"ライブ登録")+"が未解決です。";
        $("link-pending-view").href="challenge-play.html?id="+encodeURIComponent(p.challengeId);
    }
    $("link-retry").disabled=busy||locked||!p;$("link-skip").disabled=busy||locked||!p;
}
async function refreshLinks(){
    const token=++refreshGeneration,id=selected();
    try{
        const records=await DB.list();
        let bundle=null,error="";
        if(id){try{bundle=await DB.get(id);}catch(e){error=e.message;}}
        if(token!==refreshGeneration||selected()!==id)return;
        linkRecords=records;linkBundle=bundle;linkError=error;
    }catch(e){if(token!==refreshGeneration)return;linkBundle=null;linkRecords=[];linkError="チャレンジの保存領域を利用できません。通常ビンゴはOFFで使えます。";}
    render();
}
function linkedResults(){
    if(!$("link-search").open)return;
    const q=norm($("link-query").value).trim(),rows=linkBundle?.targets.filter(t=>!t.removedAt)||[];
    const matches=rows.filter(m=>[m.title,m.reading,m.lyricist,m.composer].some(v=>norm(v).includes(q)));
    $("link-results-count").textContent=Math.min(matches.length,linkedLimit)+" / "+matches.length+"曲";
    $("link-results").replaceChildren(...matches.slice(0,linkedLimit).map(m=>{
        const b=document.createElement("button");b.type="button";b.className="btn";b.disabled=blocked()||!linkReady();
        const img=document.createElement("img");img.loading="lazy";img.alt="";img.src=MusicData.jacketUrl(m);img.onerror=()=>img.hidden=true;
        const label=document.createElement("span");label.textContent=m.title+" ｜ "+(card.cells.includes(m.id)?card.attempt.marked.includes(m.id)?"達成済み・再出現":"カード内・達成＋登録":"カード外・出現登録");
        b.append(img,label);b.onclick=()=>{$("link-search").close();record(m.id);};return b;
    }));
    $("link-more").hidden=matches.length<=linkedLimit;
}
function results(){
    const q=norm($("query").value);
    $("results").replaceChildren(...card.cells.filter(Number.isInteger).map(song).filter(m=>[m.title,m.reading,m.lyricist,m.composer].some(v=>norm(v).includes(q))).map(m=>{
        const b=document.createElement("button");b.className="btn";b.textContent=(card.attempt.marked.includes(m.id)?"✓ ":"")+m.title;b.disabled=blocked();b.onclick=()=>change(m.id);return b;
    }));
}
function render(){
    if(!card)return;
    const s=stats(),a=card.attempt,reach=new Set(s.reach.map(r=>r.index)),bingo=new Set(s.completed.flat());
    $("stats").textContent="達成 "+s.achieved+"/"+s.total+"曲 ("+Math.round(s.rate*100)+"%) ｜ 残り "+s.remaining+" ｜ リーチ "+s.reach.length+" ｜ ビンゴ "+s.completed.length;
    $("undo").disabled=blocked()||!a.undo.length;$("undo").textContent=a.undo.at(-1)?.linked?"取り消し（連携あり）":"取り消し";
    $("lock").disabled=busy;$("retry").disabled=blocked();$("edit-card").disabled=blocked();$("board").style.setProperty("--size",card.size);
    $("board").replaceChildren(...card.cells.map((id,i)=>{
        const c=document.createElement("div");c.className="play-cell";c.classList.toggle("reach",reach.has(i));c.classList.toggle("bingo",bingo.has(i));
        const b=document.createElement("button");b.className="hit-button";b.disabled=blocked()||id==="FREE";
        const art=document.createElement("div");art.className="art";const m=song(id);
        if(id==="FREE")art.textContent="FREE";else if(m.jacket){const img=document.createElement("img");img.src=MusicData.jacketUrl(m);img.alt="";img.loading="lazy";img.addEventListener("error",()=>{img.remove();art.append(document.createTextNode("画像なし"));},{once:true});art.append(img);}
        if(id==="FREE"||a.marked.includes(id)){const mark=document.createElement("span");mark.className="mark";mark.textContent=id==="FREE"?"FREE ✓":"✓";art.append(mark);}
        b.append(art);
        if(id!=="FREE"){for(const [cl,text,show] of [["song-title",m.title,$("titles").checked],["song-unit",m.unit,$("units").checked]]){const t=document.createElement("div");t.className=cl;t.textContent=text;t.hidden=!show;b.append(t);}b.setAttribute("aria-label",m.title);b.setAttribute("aria-pressed",String(a.marked.includes(id)));b.onclick=()=>change(id);}
        c.append(b);
        if(id!=="FREE"){
            const z=document.createElement("button");z.className="zoom-btn";z.textContent="拡大";z.onclick=()=>{$("zoom-title").textContent=m.title;$("zoom-img").src=MusicData.jacketUrl(m);$("zoom").showModal();};c.append(z);
            if(selected()&&a.marked.includes(id)){const more=document.createElement("button");more.className="link-repeat";more.textContent="＋再出現";more.setAttribute("aria-label",m.title+" 再出現を登録");more.disabled=blocked()||!linkReady();more.onclick=()=>record(id,{outside:!activeTarget(id)});c.append(more);}
        }
        return c;
    }));
    list($("remaining"),card.cells.filter(id=>id!=="FREE"&&!a.marked.includes(id)).map(id=>song(id).title));
    list($("events"),a.events.slice().reverse().map(e=>fmt(e.at)+" "+song(e.id).title+" "+(e.hit?"達成":"解除")));
    list($("history"),(card.history||[]).map(h=>fmt(h.startedAt)+"："+h.marked.length+"曲達成"));
    $("celebrate").textContent=s.allComplete?"全楽曲達成！おめでとう！":celebrationText;time();results();renderLink();linkedResults();
}
try{
    card=BingoStorage.getCard(new URLSearchParams(location.search).get("id"));
    if(!Session.validBoard(card)||!card.attempt||!Array.isArray(card.songs))throw Error("カードが見つからないか、保存データが不正です。");
    $("name").textContent=card.name;$("game").hidden=false;
    $("undo").onclick=undo;
    $("lock").onclick=()=>{if(busy)return;locked=!locked;$("lock").setAttribute("aria-pressed",String(locked));$("lock").textContent=locked?"ロック解除":"操作ロック";render();};
    $("retry").onclick=()=>run(async()=>{if(!confirm("現在の挑戦を履歴に残して再挑戦しますか？連携はOFFになります。"))return;card=BingoStorage.retry(card);linkBundle=null;celebrationText="";clearTimeout(celebrationTimer);linkStatus("");});
    $("selection-from-bingo").href="selection.html?new=1&bingo="+encodeURIComponent(card.id);
    $("edit-card").onclick=()=>run(async()=>{if(!confirm("編集後に適用すると進捗がリセットされます。元の挑戦は履歴に残ります。編集しますか？"))return;const d=BingoStorage.beginEdit(card.id);location.href="create.html?id="+encodeURIComponent(d.id);});
    $("fullscreen").onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{status("この端末では全画面表示を利用できません。");}};
    try{const prefs=BingoStorage.getPreferences();if(typeof prefs.playTitles==="boolean")$("titles").checked=prefs.playTitles;if(typeof prefs.playUnits==="boolean")$("units").checked=prefs.playUnits;}catch{}
    $("titles").onchange=$("units").onchange=()=>{try{BingoStorage.savePreferences({...BingoStorage.getPreferences(),playTitles:$("titles").checked,playUnits:$("units").checked});}catch(e){status("表示設定の保存失敗："+e.message);}render();};
    $("search-open").onclick=()=>{$("search").showModal();$("query").focus();};$("search-close").onclick=()=>$("search").close();
    $("zoom-close").onclick=()=>$("zoom").close();$("query").oninput=results;
    $("link-choice").onchange=()=>{const choice=$("link-choice").value||null;run(async()=>{
        if(choice){const bundle=await DB.get(choice);if(bundle.record.endedAt||S.playPreferences(bundle.record.preferences?.play).locked)throw Error("終了済み・ロック中のチャレンジには連携できません。");linkBundle=bundle;}
        saveAttempt(L.setSelection(card.attempt,choice));linkStatus(choice?"連携をONにしました。ライブ登録時だけチャレンジに反映します。":"連携をOFFにしました。過去の記録は変更しません。");
    });};
    $("link-search-open").onclick=()=>{if(blocked()||!linkReady())return;$("link-search").showModal();linkedLimit=50;linkedResults();$("link-query").focus();};
    $("link-query").oninput=()=>{linkedLimit=50;linkedResults();};$("link-more").onclick=()=>{linkedLimit+=50;linkedResults();};$("link-search-close").onclick=()=>$("link-search").close();
    $("link-outside").onclick=()=>record(null,{outside:true});
    $("link-retry").onclick=()=>run(()=>settle(),{allowPending:true});
    $("link-skip").onclick=()=>run(async()=>{if(confirm("未反映の場合はチャレンジを変更せず、ビンゴのみで確定します。すでに反映済みならその結果を確認します。続けますか？"))await settle(true);},{allowPending:true});
    if(selected()||pending())$("link-panel").open=true;
    render();refreshLinks();
    window.addEventListener("storage",e=>{if(e.key===BingoStorage.KEY){const latest=BingoStorage.getCard(card.id);if(!latest||latest.revision!==card.revision)status("別タブでカードが更新されました。次の操作前に最新内容を確認してください。");}});
    window.addEventListener("challenge-data-changed",()=>refreshLinks());
    setInterval(time,1000);
}catch(e){status(e.message);}
})();
