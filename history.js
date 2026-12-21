(()=>{
"use strict";
const $=id=>document.getElementById(id),el=(tag,t)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=t;return e;};
const status=t=>$("status").textContent=t,fmt=t=>t?new Date(t).toLocaleString("ja-JP"):"—",norm=t=>String(t||"").normalize("NFKC").toLowerCase().replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96));
let catalog=new Map();
function download(data,name){const u=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"})),a=el("a");a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),30000);}
function action(parent,t,fn){const b=el("button",t);b.className="btn";b.onclick=()=>{try{fn();}catch(e){status(e.message);}};parent.append(b);}
function link(parent,t,url){const a=el("a",t);a.className="btn";a.href=url;parent.append(a);}
function titles(c){const snapshots=new Map((c.songs||[]).map(m=>[m.id,m]));return c.cells.filter(Number.isInteger).flatMap(id=>{const m=catalog.get(id)||snapshots.get(id);return m?[m.title,m.reading]:[];});}
function update(c,d,changes){
    const current=d?Session.getDraft(c.id):BingoStorage.getCard(c.id);
    if(!current)throw Error("カードがありません。");
    if(d)Session.saveDraft({...current,...changes},{existing:true});
    else BingoStorage.saveCard({...current,...changes},{existing:true});
    render();
}
function render(){
    try{
        const cards=BingoStorage.getCards(),drafts=Session.getDrafts(),q=norm($("query").value),filter=$("filter").value,sort=$("sort").value;
        $("count").textContent=`保存 ${BingoStorage.usedSlots()}/50件 ｜ 完成 ${cards.length}件 ｜ 作成途中・編集中 ${drafts.length}件`;
        $("list").replaceChildren();
        const rows=[...cards.map(c=>({c,d:false,s:Bingo.analyze(c.size,c.cells,c.attempt.marked)})),...drafts.map(c=>({c,d:true,s:{rate:0}}))].filter(({c,d,s})=>(!q||[c.name,...titles(c)].some(t=>norm(t).includes(q)))&&(filter==="all"||filter==="draft"&&d||filter==="playing"&&!d&&!s.allComplete||filter==="complete"&&!d&&s.allComplete||filter==="favorite"&&c.favorite)).sort((a,b)=>sort==="rate"?b.s.rate-a.s.rate:sort==="name"?String(a.c.name).localeCompare(b.c.name,"ja"):String(b.c[sort]||"").localeCompare(String(a.c[sort]||"")));
        for(const {c,d,s} of rows){
            const a=el("article");a.className="panel";
            a.append(el("h2",(c.favorite?"★ ":"")+c.name),el("p",`${c.size}×${c.size} ｜ ${d?(c.editOf?"編集中":"作成途中"):s.allComplete?"達成済み":"プレイ中"} ｜ 更新 ${fmt(c.updatedAt)}`));
            if(!d&&c.attempt?.challengeLink?.pending)a.append(el("p","未解決の連携操作：プレイ画面で確認してください。"));
            if(!d){const p=el("progress");p.max=1;p.value=s.rate;a.append(p,el("p",`${s.achieved}/${s.total}曲・${Math.round(s.rate*100)}%・ビンゴ ${s.completed.length}`));}
            const buttons=el("div");buttons.className="actions";a.append(buttons);
            const id=encodeURIComponent(c.id);
            if(d)link(buttons,"作成再開","create.html?id="+id);
            else{
                link(buttons,"プレイ","play.html?id="+id);link(buttons,"画像作成","result.html?id="+id);link(buttons,"共有","share.html?id="+id);link(buttons,"推し曲作成","selection.html?new=1&bingo="+id);
                action(buttons,"カードを編集",()=>{if(confirm("完成して適用すると進捗がリセットされ、元の挑戦は履歴に保存されます。")){const edit=BingoStorage.beginEdit(c.id);location.href="create.html?id="+encodeURIComponent(edit.id);}});
            }
            action(buttons,c.favorite?"★ 解除":"☆ お気に入り",()=>update(c,d,{favorite:!c.favorite}));
            action(buttons,"名前変更",()=>{const n=prompt("カード名",c.name);if(n===null)return;if(!n.trim()||n.length>80)throw Error("カード名を1〜80文字で入力してください。");update(c,d,{name:n.trim()});});
            action(buttons,"複製",()=>{const copy={...structuredClone(c),id:Session.id(),revision:undefined,editOf:undefined,name:c.name.slice(0,73)+"（コピー）",createdAt:new Date().toISOString(),favorite:false};if(d)Session.saveDraft(copy);else BingoStorage.saveCard({...copy,attempt:Session.attempt(),history:[]});render();});
            action(buttons,"JSON保存",()=>{if(d){const draft=BingoArchive.detached(c);delete draft.editOf;download({format:"proseka-bingo-draft",version:2,draft},"bingo-draft.json");}else download({format:"proseka-bingo-card",version:2,card:BingoArchive.detached(c)},"bingo-card.json");});
            action(buttons,"削除",()=>{if(confirm(d?"作成途中のカードを削除しますか？":"カードと挑戦履歴を削除しますか？（編集中の案があれば独立した下書きとして残します）")){if(d)BingoStorage.deleteDraft(c.id,c.revision);else BingoStorage.deleteCard(c.id,c.revision);render();}});
            if(!d){
                const details=el("details");details.append(el("summary",`過去の挑戦 ${c.history.length}件`));
                for(const h of [...c.history].reverse()){
                    const b=h.board||c,r=Bingo.analyze(b.size,b.cells,h.marked),sec=Math.max(0,Math.floor((Date.parse(h.completedAt||h.events.at(-1)?.at||h.startedAt)-Date.parse(h.startedAt))/1000));
                    const record=el("details");record.append(el("summary",`${fmt(h.startedAt)} ｜ ${b.size}×${b.size} ｜ ${r.achieved}/${r.total}曲`),el("p",`全達成 ${fmt(h.completedAt)} ｜ ${Math.floor(sec/3600)}時間${Math.floor(sec/60)%60}分`));
                    const board=el("div");board.className="history-board";board.style.gridTemplateColumns=`repeat(${b.size},minmax(0,1fr))`;
                    for(const mid of b.cells){const tile=el("div",mid==="FREE"?"FREE ✓":(h.marked.includes(mid)?"✓ ":"")+(b.songs.find(m=>m.id===mid)?.title||"楽曲 "+mid));board.append(tile);}
                    record.append(board);
                    action(record,"この挑戦履歴を削除",()=>{if(confirm("この履歴を削除しますか？必要であれば先にカードのJSONを保存してください。")){const latest=BingoStorage.getCard(c.id);if(!latest)throw Error("カードがありません。");update(latest,false,{history:latest.history.filter(x=>x.id!==h.id)});}});
                    details.append(record);
                }a.append(details);
            }
            $("list").append(a);
        }
        if(!rows.length)$("list").append(el("p","該当するカードはありません。"));
    }catch(e){status(e.message);}
}
for(const id of ["query","filter","sort"])$(id).addEventListener(id==="query"?"input":"change",render);
$("export").onclick=()=>{try{download(BingoArchive.backup(),"bingo-backup.json");}catch(e){status(e.message);}};
$("import").onchange=async()=>{try{const f=$("import").files[0];if(!f)return;if(f.size>10*1024*1024)throw Error("ファイルが大きすぎます。");const data=JSON.parse(await f.text()),parsed=BingoArchive.parse(data),restoreSettings=$("restore-settings").checked&&!!parsed.settings;if(!confirm("JSONのカードを追加しますか？"+(restoreSettings?" テーマ・共通設定も置き換えます。":"")))return;const n=BingoArchive.restore(data,{restoreSettings});if(restoreSettings)window.dispatchEvent(new Event("bingo-settings-restored"));status(`${n}件の完成カード・${parsed.drafts.length}件の作成途中カードを読み込みました。`);render();}catch(e){status("読み込み失敗："+e.message);}finally{$("import").value="";}};
window.addEventListener("storage",e=>{if(e.key===BingoStorage.KEY)render();});
render();MusicData.load({includeUnavailable:true}).then(songs=>{catalog=new Map(songs.map(m=>[m.id,m]));render();}).catch(()=>status("楽曲データを読み込めません。検索は保存済み情報のみ使用します。"));
})();
