(()=>{
"use strict";
const prefix="prosekaBingoV1:", KEY=prefix+"workspace", LIMIT=50, HISTORY_LIMIT=100;
const uid=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
const stamp=()=>new Date().toISOString();
function read(k,fallback){const raw=localStorage.getItem(prefix+k);return raw===null?fallback:JSON.parse(raw);}
function write(k,v){localStorage.setItem(prefix+k,JSON.stringify(v));}
function state(){
    const raw=localStorage.getItem(KEY);
    const s=raw===null?{cards:read("cards",[]),drafts:[read("draft",null)].filter(Boolean)}:JSON.parse(raw);
    if(!s||!Array.isArray(s.cards)||!Array.isArray(s.drafts))throw Error("保存データが不正です。バックアップを確認してください。");
    return s;
}
function slots(s){const ids=new Set(s.cards.map(c=>c.id));return s.cards.length+s.drafts.filter(d=>!ids.has(d.editOf)).length;}
function persist(s){
    // The legacy keys are removed only after the new combined state was written successfully.
    localStorage.setItem(KEY,JSON.stringify(s));
    try{localStorage.removeItem(prefix+"cards");localStorage.removeItem(prefix+"draft");}catch{}
}
function ensureCapacity(old,next){
    if(slots(next)>LIMIT&&slots(next)>slots(old))throw Error("保存上限50件です。不要なカードを削除してください。");
}
function getCards(){return state().cards;}
function getDrafts(){return state().drafts;}
function getCard(id){return getCards().find(c=>c.id===id)||null;}
function getDraft(id){const ds=getDrafts();return id===undefined?[...ds].sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt)))[0]||null:ds.find(d=>d.id===id)||null;}
function checkRevision(old,revision){if(old.revision!==revision)throw Error("別のタブで保存内容が変わりました。ページを再読み込みしてください。");}
function saveCard(c,{existing=false}={}){
    if(!c||typeof c.id!=="string"||!c.id)throw Error("カードIDが不正です");
    const old=state(),next={...old,cards:old.cards.slice()},i=next.cards.findIndex(x=>x.id===c.id);
    if(i>=0)checkRevision(next.cards[i],c.revision);
    else if(existing)throw Error("カードが削除されています。");
    else if(old.drafts.some(d=>d.id===c.id))throw Error("作成途中カードは完成処理を使用してください。");
    const saved={...c,revision:uid(),updatedAt:stamp()};
    if(i<0)next.cards.push(saved);else next.cards[i]=saved;
    ensureCapacity(old,next);persist(next);return saved;
}
function saveDraft(d,{existing=false}={}){
    if(!d||typeof d.id!=="string"||!d.id)throw Error("カードIDが不正です");
    const old=state(),next={...old,drafts:old.drafts.slice()},i=next.drafts.findIndex(x=>x.id===d.id);
    if(i>=0)checkRevision(next.drafts[i],d.revision);
    else if(existing)throw Error("作成途中カードが削除されています。");
    if(old.cards.some(c=>c.id===d.id))throw Error("カードIDが重複しています。");
    let name=String(d.name??"").trim();
    if(!name){
        const used=new Set([...old.cards,...old.drafts].filter(x=>x.id!==d.id&&x.id!==d.editOf).map(x=>String(x.name||"").trim()));
        const previous=i>=0?next.drafts[i].name:"";
        if(/^カード[1-9][0-9]*$/.test(previous)&&!used.has(previous))name=previous;
        else{let n=1;while(used.has("カード"+n))n++;name="カード"+n;}
    }
    const saved={...d,name,revision:uid(),createdAt:d.createdAt||stamp(),updatedAt:stamp()};
    if(saved.editOf&&(!old.cards.some(c=>c.id===saved.editOf)||next.drafts.some(x=>x.id!==saved.id&&x.editOf===saved.editOf)))throw Error("編集元カードの状態が変更されました。");
    if(i<0)next.drafts.push(saved);else next.drafts[i]=saved;
    ensureCapacity(old,next);persist(next);return saved;
}
function deleteDraft(id,revision){
    const old=state(),d=old.drafts.find(x=>x.id===id);
    if(!d)return;
    if(arguments.length>1)checkRevision(d,revision);
    persist({...old,drafts:old.drafts.filter(x=>x.id!==id)});
}
function guardPending(c){if(c?.attempt?.challengeLink?.pending)throw Error("未解決の連携操作があります。プレイ画面で再送・未連携確定を行ってください。");}
function deleteCard(id,revision){
    const old=state(),c=old.cards.find(x=>x.id===id);
    if(!c)return;
    if(arguments.length>1)checkRevision(c,revision);
    guardPending(c);
    // An unfinished edit remains as a standalone draft, rather than being lost.
    persist({cards:old.cards.filter(x=>x.id!==id),drafts:old.drafts.map(d=>d.editOf===id?{...d,editOf:undefined,revision:uid()}:d)});
}
function beginEdit(id){
    const old=state(),c=old.cards.find(x=>x.id===id);
    if(!c)throw Error("カードが見つかりません。");
    guardPending(c);
    const existing=old.drafts.find(d=>d.editOf===id);
    if(existing)return existing;
    if((c.history||[]).length>=HISTORY_LIMIT)throw Error("挑戦履歴が100件あります。JSON保存後、不要な履歴を削除してください。");
    return saveDraft({id:uid(),editOf:id,name:c.name,size:c.size,cells:c.cells.slice(),locked:[...(c.locked||[])],songs:c.songs,filters:c.filters||{},imageSettings:c.imageSettings,selectionScope:c.selectionScope});
}
function archivedAttempt(c){
    if((c.history||[]).length>=HISTORY_LIMIT)throw Error("挑戦履歴が100件あります。JSON保存後、不要な履歴を削除してください。");
    const {challengeLink,...attempt}=c.attempt;return {...attempt,undo:[],board:{size:c.size,cells:c.cells.slice(),songs:c.songs}};
}
function retry(c){
    guardPending(c);
    return saveCard({...c,history:[...(c.history||[]),archivedAttempt(c)],attempt:Session.attempt()},{existing:true});
}
function finishDraft(draftId,revision,card){
    const old=state(),d=old.drafts.find(x=>x.id===draftId);
    if(!d)throw Error("作成途中カードが見つかりません。");
    checkRevision(d,revision);
    if(!Session.validBoard(card))throw Error("完成前の盤面が不正です。");
    if(d.selectionScope&&(!Array.isArray(d.selectionScope.ids)||card.cells.some(mid=>Number.isInteger(mid)&&!d.selectionScope.ids.includes(mid))))throw Error("保存した選曲候補の範囲外です。");
    let saved={...card,selectionScope:d.selectionScope??null,id:d.id,favorite:!!d.favorite,createdAt:d.createdAt||stamp(),updatedAt:stamp(),revision:uid(),attempt:Session.attempt(),history:[]};
    const cards=old.cards.slice();
    if(d.editOf){
        const i=cards.findIndex(c=>c.id===d.editOf);
        if(i<0)throw Error("編集元カードが見つかりません。");
        const c=cards[i];
        guardPending(c);
        // Store each historical attempt with its own board, including legacy attempts.
        const previous=(c.history||[]).map(h=>h.board?h:{...h,board:{size:c.size,cells:c.cells.slice(),songs:c.songs}});
        saved={...c,...saved,id:c.id,createdAt:c.createdAt||saved.createdAt,favorite:!!c.favorite,history:[...previous,archivedAttempt(c)]};
        cards[i]=saved;
    }else cards.push(saved);
    if(saved.selectionScope===null)delete saved.selectionScope;
    const next={cards,drafts:old.drafts.filter(x=>x.id!==draftId)};
    ensureCapacity(old,next);persist(next);return saved;
}
function importWorkspace(cards,drafts){
    const old=state(),next={cards:[...old.cards,...cards],drafts:[...old.drafts,...drafts]};
    ensureCapacity(old,next);
    const ids=[...next.cards,...next.drafts].map(c=>c.id);
    if(new Set(ids).size!==ids.length)throw Error("カードIDが重複しています。");
    persist(next);
}
window.BingoStorage=Object.freeze({KEY,LIMIT,HISTORY_LIMIT,getCards,getDrafts,getCard,getDraft,saveCard,saveDraft,deleteCard,deleteDraft,beginEdit,finishDraft,retry,importWorkspace,usedSlots:()=>slots(state()),getPreferences:()=>read("preferences",{}),savePreferences:p=>write("preferences",p)});
})();
