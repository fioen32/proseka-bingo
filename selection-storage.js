(() => {
"use strict";
const S=MusicSelectionState, DB_NAME="prosekaSelectionV1", DB_VERSION=1;
const STORES=["selections","targets","workspaces","results","settings"];
let connection=null;
const channel=typeof BroadcastChannel==="function"?new BroadcastChannel("prosekaSelectionV1:changed"):null;
function broadcast() {
    window.dispatchEvent(new Event("selection-data-changed"));
    try { channel?.postMessage("changed"); } catch {}
}
if(channel) channel.onmessage=()=>window.dispatchEvent(new Event("selection-data-changed"));
function open() {
    if (connection) return connection;
    const promise = new Promise((resolve,reject)=>{
        if(!globalThis.indexedDB){reject(Error("このブラウザではセレクションの保存機能を利用できません。"));return;}
        let finished=false;
        const req=indexedDB.open(DB_NAME,DB_VERSION);
        req.onupgradeneeded=event=>{
            const db=req.result;
            if(event.oldVersion!==0) return;
            const records=db.createObjectStore("selections",{keyPath:"id"});
            records.createIndex("updatedAt","updatedAt");
            for(const store of ["targets","workspaces","results"])db.createObjectStore(store,{keyPath:"id"});
            db.createObjectStore("settings",{keyPath:"key"});
        };
        req.onerror=()=>{finished=true;reject(req.error||Error("保存領域を開けません。"));};
        req.onblocked=()=>{finished=true;reject(Error("別のタブが保存領域を使用しています。タブを閉じて再読み込みしてください。"));};
        req.onsuccess=()=>{
            const db=req.result;
            if(finished){db.close();return;}
            finished=true;
            db.onversionchange=()=>{db.close();connection=null;};
            db.onclose=()=>{connection=null;};
            resolve(db);
        };
    });
    connection=promise;
    promise.catch(()=>{if(connection===promise)connection=null;});
    return promise;
}
function req(r) {return new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error||Error("保存処理に失敗しました。"));});}
async function transaction(stores, mode, work, notify=true) {
    const db=await open(), tx=db.transaction(stores,mode);
    const done=new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error("保存を中止しました。"));});
    done.catch(()=>{});
    const t={get:(s,k)=>req(tx.objectStore(s).get(k)),all:(s)=>req(tx.objectStore(s).getAll()),
        count:s=>req(tx.objectStore(s).count()),put:(s,v)=>req(tx.objectStore(s).put(v)),
        add:(s,v)=>req(tx.objectStore(s).add(v)),del:(s,k)=>req(tx.objectStore(s).delete(k))};
    try {
        const result=await work(t);
        await done; // UI success is permitted only after the whole transaction commits.
        if(mode==="readwrite"&&notify)broadcast();
        return result;
    }catch(error){
        try{tx.abort();}catch{}
        try{await done;}catch{}
        if(error?.name==="QuotaExceededError"||tx.error?.name==="QuotaExceededError")throw Error("保存容量が不足しています。不要なデータを整理してください。既存データは変更していません。");
        throw error;
    }
}
const D=ChallengeState;
const BUNDLE=["selections","targets","workspaces","results"];
function checkId(id){if(!D.validKey(id))throw Error("セレクションIDが不正です。");}
async function record(t,id){checkId(id);const r=await t.get("selections",id);if(!r)throw Error("セレクションが見つかりません。");if(r.schemaVersion!==S.VERSION)throw Error("保存データのバージョンに対応していません。");return r;}
function checkRevision(r,expected){if(r.revision!==expected)throw Error("別の画面で更新されています。最新の内容を確認して、操作し直してください。");}
async function bundle(t,id){
    const r=await record(t,id),targets=(await t.get("targets",id))?.rows,workspace=(await t.get("workspaces",id))?.value;
    const result=(await t.get("results",id))?.value;
    return S.validateBundle({record:r,targets,workspace,...(result?{result}:{})});
}
async function insert(t,b){
    S.capacity(await t.count("selections"));S.validateBundle(b);
    await t.add("selections",b.record);
    await t.add("targets",{id:b.record.id,rows:b.targets});
    await t.add("workspaces",{id:b.record.id,value:b.workspace});
    if(b.result)await t.add("results",{id:b.record.id,value:b.result});
    return b.record;
}
async function save(t,b,{targets=false,result=false}={}){
    S.validateBundle(b);
    await t.put("selections",b.record);
    if(targets)await t.put("targets",{id:b.record.id,rows:b.targets});
    await t.put("workspaces",{id:b.record.id,value:b.workspace});
    if(result&&b.result)await t.put("results",{id:b.record.id,value:b.result});
    return b;
}
const list=()=>transaction(["selections"],"readonly",t=>t.all("selections"));
const get=id=>transaction(BUNDLE,"readonly",t=>bundle(t,id));
function create(opts){return transaction(BUNDLE,"readwrite",async t=>{
    const label=ChallengeState.automaticName(opts.name??"",await t.all("selections"),"セレクション");
    return insert(t,S.create({...opts,name:label}));
});}
function edit(id,revision,patch){
    return transaction(BUNDLE,"readwrite",async t=>{
        const b=await bundle(t,id);checkRevision(b.record,revision);
        const r={};
        if(Object.hasOwn(patch,"name"))r.name=S.name(patch.name);
        if(Object.hasOwn(patch,"favorite")){if(typeof patch.favorite!=="boolean")throw Error("お気に入り状態が不正です。");r.favorite=patch.favorite;}
        return (await save(t,S.revise(b,{record:r}))).record;
    });
}
function configure(id,revision,patch){
    return transaction(BUNDLE,"readwrite",async t=>{
        const b=await bundle(t,id);checkRevision(b.record,revision);
        return save(t,S.configure(b,patch));
    });
}
function operate(id,revision,action,opts={}){
    return transaction(BUNDLE,"readwrite",async t=>{
        const b=await bundle(t,id);checkRevision(b.record,revision);
        const next=S.operate(b,action,opts);
        return next===b?b:save(t,next);
    });
}
function updateCatalog(id,revision,opts){
    return transaction(BUNDLE,"readwrite",async t=>{
        const b=await bundle(t,id);checkRevision(b.record,revision);
        return save(t,S.reviewCatalog(b,opts),{targets:true});
    });
}
function duplicate(id,revision,{name}={}){
    return transaction(BUNDLE,"readwrite",async t=>{
        const b=await bundle(t,id);checkRevision(b.record,revision);
        return insert(t,S.copyBundle(b,{name}));
    });
}
function randomFinal(id,revision,opts={}){
    return transaction(BUNDLE,"readwrite",async t=>{
        const b=await bundle(t,id);checkRevision(b.record,revision);
        const next=S.randomFinal(b,opts);
        return next===b?b:save(t,next);
    });
}
function beginEdit(id,revision){
    return transaction(BUNDLE,"readwrite",async t=>{
        const b=await bundle(t,id);checkRevision(b.record,revision);
        const next=S.beginEdit(b);return next===b?b:save(t,next);
    });
}
function cancelEdit(id,revision){
    return transaction(BUNDLE,"readwrite",async t=>{
        const b=await bundle(t,id);checkRevision(b.record,revision);
        return save(t,S.cancelEdit(b),{targets:true});
    });
}
function complete(id,revision,opts={}){
    return transaction(BUNDLE,"readwrite",async t=>{
        const b=await bundle(t,id);checkRevision(b.record,revision);
        return save(t,S.finish(b,opts),{targets:true,result:true});
    });
}
function completeCopy(id,revision,opts={}){
    return transaction(BUNDLE,"readwrite",async t=>{
        const b=await bundle(t,id);checkRevision(b.record,revision);
        const next=S.finishCopy(b,opts);
        const record=await insert(t,next.copy);
        await save(t,next.original,{targets:true});
        return record;
    });
}
function saveImageSettings(id,revision,raw){
    return transaction(BUNDLE,"readwrite",async t=>{
        const b=await bundle(t,id);checkRevision(b.record,revision);
        if(b.record.status!=="completed")throw Error("完成済みセレクションのみ画像設定を保存できます。");
        const next=S.revise(b,{record:{imageSettings:MusicSelectionImage.settings(raw)}});
        await t.put("selections",next.record);return next;
    });
}
function exportBundles(id=null){
    return transaction(BUNDLE,"readonly",async t=>{
        if(id!==null)return [await bundle(t,id)];
        const records=await t.all("selections"),out=[];
        for(const r of records)out.push(await bundle(t,r.id));
        return out;
    });
}
function importBundles(raw){
    // Validate all input and assign new identities before opening the write transaction.
    if(!Array.isArray(raw)||!raw.length||raw.length>S.LIMIT)return Promise.reject(Error("復元件数が不正です。"));
    const T=MusicSelectionTransfer;
    let rows;
    try{
        const validated=raw.map(T.validate);
        if(new Set(validated.map(b=>b.record.id)).size!==validated.length)throw Error("復元IDが重複しています。");
        rows=validated.map(b=>T.reidentify(b));
    }catch(e){return Promise.reject(e);}
    return transaction(BUNDLE,"readwrite",async t=>{
        if(await t.count("selections")+rows.length>S.LIMIT)throw Error("保存上限50件です。不要なセレクションを削除してください。");
        const out=[];for(const b of rows)out.push(await insert(t,b));return out;
    });
}
function remove(id,revision){
    return transaction(BUNDLE,"readwrite",async t=>{
        const r=await record(t,id);checkRevision(r,revision);
        for(const table of BUNDLE)await t.del(table,id);
    }).then(value=>{try{localStorage.removeItem("prosekaSelectionV1:pair:"+id);}catch{}return value;});
}
function getSettings(key){return transaction(["settings"],"readonly",async t=>(await t.get("settings",key))?.value??null);}
function saveSettings(key,value){if(!D.validKey(key))return Promise.reject(Error("設定キーが不正です。"));return transaction(["settings"],"readwrite",t=>t.put("settings",{key,value}),false);}
window.MusicSelectionStorage=Object.freeze({DB_NAME,LIMIT:S.LIMIT,list,get,create,edit,configure,operate,updateCatalog,duplicate,randomFinal,beginEdit,cancelEdit,complete,completeCopy,saveImageSettings,exportBundles,importBundles,remove,getSettings,saveSettings});
})();
