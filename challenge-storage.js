(() => {
"use strict";
const S=ChallengeState, DB_NAME="prosekaChallengeV1", DB_VERSION=1;
const STORES=["challenges","targets","summaries","events","settings"];
let connection=null;
const channel=typeof BroadcastChannel==="function"?new BroadcastChannel("prosekaChallengeV1:changed"):null;
function broadcast() {
    window.dispatchEvent(new Event("challenge-data-changed"));
    try { channel?.postMessage("changed"); } catch {}
}
if(channel) channel.onmessage=()=>window.dispatchEvent(new Event("challenge-data-changed"));
function open() {
    if (connection) return connection;
    const promise = new Promise((resolve,reject)=>{
        if(!globalThis.indexedDB){reject(Error("このブラウザではチャレンジの保存機能を利用できません。"));return;}
        let finished=false;
        const req=indexedDB.open(DB_NAME,DB_VERSION);
        req.onupgradeneeded=event=>{
            const db=req.result;
            if(event.oldVersion!==0) return;
            const records=db.createObjectStore("challenges",{keyPath:"id"});
            records.createIndex("updatedAt","updatedAt");
            db.createObjectStore("targets",{keyPath:"id"});
            db.createObjectStore("summaries",{keyPath:"id"});
            const events=db.createObjectStore("events",{keyPath:["challengeId","id"]});
            events.createIndex("challengeId","challengeId");
            events.createIndex("sequence",["challengeId","seq"],{unique:true});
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
        add:(s,v)=>req(tx.objectStore(s).add(v)),del:(s,k)=>req(tx.objectStore(s).delete(k)),
        byChallenge:id=>req(tx.objectStore("events").index("challengeId").getAll(id)),
        deleteEvents:id=>new Promise((resolve,reject)=>{
            const cursor=tx.objectStore("events").index("challengeId").openCursor(IDBKeyRange.only(id));
            cursor.onerror=()=>reject(cursor.error);
            cursor.onsuccess=()=>{const c=cursor.result;if(!c){resolve();return;} const d=c.delete();d.onerror=()=>reject(d.error);d.onsuccess=()=>c.continue();};
        })};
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
const checkId=id=>{if(!S.validKey(id))throw Error("チャレンジIDが不正です。");};
const selectRecord=async (t,id)=>{checkId(id);const r=await t.get("challenges",id);if(!r)throw Error("チャレンジが見つかりません。");if(r.schemaVersion!==S.VERSION)throw Error("保存データのバージョンに対応していません。");return r;};
async function loadBundle(t,id){
    const record=await selectRecord(t,id);
    const targets=(await t.get("targets",id))?.rows;
    let summary=(await t.get("summaries",id))?.value;
    if(!Array.isArray(targets)||!summary)throw Error("保存データの一部が見つかりません。");
    const c=S.counts(summary);
    if(c.total!==targets.filter(x=>!x.removedAt).length || Object.keys(c).some(k=>c[k]!==record.counts[k]))throw Error("保存データの集計が一致しません。");
    // Phase 9-1 records have the same DB schema but no undo/recent cache.
    // Derive it from their events, without deleting or resetting old progress.
    if(!Array.isArray(summary.recent)||!Object.hasOwn(summary,"undoHead")||!summary.badges||!summary.archivedMarks){
        const rebuilt=S.replay(targets,await t.byChallenge(id));
        const counts=S.counts(rebuilt);
        if(Object.keys(counts).some(k=>counts[k]!==c[k])||
            JSON.stringify(rebuilt.marks)!==JSON.stringify(summary.marks)||
            JSON.stringify(rebuilt.appearances)!==JSON.stringify(summary.appearances)||
            rebuilt.firstCompletedAt!==summary.firstCompletedAt)throw Error("保存済み履歴と集計が一致しません。");
        summary=rebuilt;
    }
    return {record,targets,summary};
}
async function insert(t,bundle){
    S.requireCapacity(await t.count("challenges"));
    await t.add("challenges",bundle.record);
    await t.add("targets",{id:bundle.record.id,rows:bundle.targets});
    await t.add("summaries",{id:bundle.record.id,value:bundle.summary});
    return bundle.record;
}
function list(){return transaction(["challenges"],"readonly",t=>t.all("challenges"));}
function get(id){return transaction(["challenges","targets","summaries","events"],"readonly",t=>loadBundle(t,id));}
async function create({name,songs,mode,metadata={}}){
    const at=S.now();
    const targets=S.snapshot(songs,mode,at);
    return transaction(["challenges","targets","summaries"],"readwrite",async t=>{
        const label=S.automaticName(name??"",await t.all("challenges"),"チャレンジ");
        return insert(t,S.newRecord({name:label,targets,mode,metadata,at}));
    });
}
function edit(id,revision,patch) {
    return transaction(["challenges"],"readwrite",async t=>{
        const r=await selectRecord(t,id);S.revise(r,revision);
        const next={...r,revision:S.uid(),updatedAt:S.now()};
        if(Object.hasOwn(patch,"name"))next.name=S.name(patch.name);
        if(Object.hasOwn(patch,"favorite"))next.favorite=!!patch.favorite;
        await t.put("challenges",next);return next;
    });
}
function opened(id){
    return transaction(["challenges"],"readwrite",async t=>{
        const r=await selectRecord(t,id);
        // Visiting an ended record does not displace the most recent active challenge.
        if(!r.endedAt){r.lastOpenedAt=S.now();await t.put("challenges",r);}
        return r;
    },false);
}
function detail(id){return transaction(["challenges","targets","summaries","events"],"readonly",async t=>({...await loadBundle(t,id),events:await t.byChallenge(id)}));}
function append(id,revision,{kind,musicId=null,refEventId=null,operationId=S.uid()}){
    if(!S.validKey(operationId))throw Error("操作IDが不正です。");
    if(!["play","clearMark","finish","resume","cancel","deletePlay","resetMarks","resetCounts"].includes(kind))throw Error("操作の種類が不正です。");
    if(["cancel","deletePlay"].includes(kind)?(!S.validKey(refEventId)||musicId!==null):refEventId!==null)throw Error("取り消し対象が不正です。");
    if(["finish","resume","resetMarks","resetCounts"].includes(kind)&&musicId!==null)throw Error("操作対象が不正です。");
    return transaction(["challenges","targets","summaries","events"],"readwrite",async t=>{
        const b=await loadBundle(t,id),r=b.record;
        const prior=await t.get("events",[id,operationId]);
        if(prior){
            if(prior.kind!==kind||prior.musicId!==musicId||(prior.refEventId||null)!==refEventId)throw Error("操作IDが別の記録と重複しています。");
            return r;
        }
        S.revise(r,revision);
        const at=S.now();let summary=b.summary;
        if(kind==="resume"){if(!r.endedAt)throw Error("既に進行中です。");}
        else if(r.endedAt)throw Error("終了済みです。先に再開してください。");
        if(kind==="play")summary=S.applyPlay(summary,b.targets,musicId,at);
        if(kind==="clearMark")summary=S.clearMark(summary,musicId);
        const e={id:operationId,challengeId:id,seq:r.nextSeq,at,kind,musicId};
        if(kind==="cancel"||kind==="deletePlay"){
            if(kind==="cancel"&&summary.undoHead?.id!==refEventId)throw Error("直前の記録が変更されています。再確認してください。");
            e.refEventId=refEventId;
            summary=S.replay(b.targets,[...await t.byChallenge(id),e]);
        }else if(kind==="resetMarks"||kind==="resetCounts")S.applyReset(summary,e);
        else S.track(summary,e);
        const next={...r,updatedAt:at,revision:S.uid(),nextSeq:r.nextSeq+1,counts:S.counts(summary),
            firstCompletedAt:summary.firstCompletedAt,endedAt:kind==="finish"?at:kind==="resume"?null:r.endedAt};
        if(kind==="resume")next.lastOpenedAt=at;
        await t.add("events",e);
        await t.put("summaries",{id,value:summary});
        await t.put("challenges",next);
        return next;
    });
}
// A bingo operation is committed after the originating card's pending marker is saved.
// IDB serializes writes; both retries and an explicit discard are idempotent.
function linkedOperation(raw,{skip=false}={}){
    const op=ChallengeLink.validateOperation(raw),id=op.challengeId,receipt="bingo-skip:"+id+":"+op.id;
    const source={cardId:op.cardId,attemptId:op.attemptId};
    const own=e=>e?.bingoSource?.cardId===source.cardId&&e.bingoSource.attemptId===source.attemptId;
    return transaction(["challenges","targets","summaries","events","settings"],"readwrite",async t=>{
        const record=await t.get("challenges",id);
        if(!record)return "missing";
        const b=await loadBundle(t,id),r=b.record,prior=await t.get("events",[id,op.id]);
        const expectedKind=op.kind==="play"?"play":"deletePlay";
        if(prior){
            if(!own(prior)||prior.kind!==expectedKind||prior.musicId!==op.musicId||(prior.refEventId||null)!==op.refEventId)throw Error("連携操作IDが重複しています。");
            if(op.kind==="play"&&S.effectiveLog(await t.byChallenge(id)).cancelled.has(prior.id))return "already-corrected";
            return "applied";
        }
        const savedSkip=await t.get("settings",receipt);
        if(savedSkip){
            if(JSON.stringify(savedSkip.value)!==JSON.stringify(op))throw Error("連携操作IDが重複しています。");
            return "skipped";
        }
        if(op.kind==="undo"){
            const ref=await t.get("events",[id,op.refEventId]);
            if(!ref||ref.kind!=="play"||!own(ref)){
                if(skip){await t.put("settings",{key:receipt,value:op});return "skipped";}
                throw Error("連携元のプレイ記録が見つかりません。");
            }
            if(S.effectiveLog(await t.byChallenge(id)).cancelled.has(ref.id))return "already-corrected";
        }
        if(skip){await t.put("settings",{key:receipt,value:op});return "skipped";}
        if(r.endedAt)throw Error("連携先は終了済みです。再開してから再送してください。");
        if(S.playPreferences(r.preferences?.play).locked)throw Error("連携先が操作ロック中です。解除してから再送してください。");
        const at=S.now();
        const e={id:op.id,challengeId:id,seq:r.nextSeq,at,kind:expectedKind,musicId:op.musicId,bingoSource:source};
        let summary;
        if(op.kind==="play")summary=S.track(S.applyPlay(b.summary,b.targets,op.musicId,at),e);
        else{e.refEventId=op.refEventId;summary=S.replay(b.targets,[...await t.byChallenge(id),e]);}
        const next={...r,updatedAt:at,revision:S.uid(),nextSeq:r.nextSeq+1,counts:S.counts(summary),firstCompletedAt:summary.firstCompletedAt};
        await t.add("events",e);await t.put("summaries",{id,value:summary});await t.put("challenges",next);
        return "applied";
    });
}
function updateCatalog(id,revision,{songs,mode,addIds=[],removeIds=[],metadata={}}){
    return transaction(["challenges","targets","summaries","events"],"readwrite",async t=>{
        const b=await loadBundle(t,id),r=b.record;S.revise(r,revision);
        if(r.endedAt)throw Error("終了済みです。先に再開してください。");
        const at=S.now(),plan=S.catalogPlan(b.targets,songs,mode,at);
        if(!Array.isArray(addIds)||!Array.isArray(removeIds)||new Set(addIds).size!==addIds.length||new Set(removeIds).size!==removeIds.length||
            !addIds.every(id=>plan.add.some(x=>x.id===id))||!removeIds.every(id=>plan.remove.some(x=>x.id===id)))throw Error("対象変更内容が不正です。再確認してください。");
        if(!addIds.length&&!removeIds.length)throw Error("変更する楽曲を選んでください。");
        const targets=structuredClone(b.targets),map=new Map(targets.map(x=>[x.id,x])),newIds=[];
        for(const mid of removeIds)map.get(mid).removedAt=at;
        for(const mid of addIds){
            if(map.has(mid))map.get(mid).removedAt=null;
            else {const row=plan.add.find(x=>x.id===mid);targets.push(row);newIds.push(mid);}
        }
        if(!targets.some(x=>!x.removedAt))throw Error("対象楽曲を0曲にすることはできません。");
        targets.sort((a,b)=>a.id-b.id);
        const event={id:S.uid(),challengeId:id,seq:r.nextSeq,at,kind:"catalog",musicId:null,addIds,removeIds,newIds};
        const summary=S.replay(targets,[...await t.byChallenge(id),event]);
        const next={...r,updatedAt:at,revision:S.uid(),nextSeq:r.nextSeq+1,counts:S.counts(summary),firstCompletedAt:summary.firstCompletedAt,
            lastCatalogReview:{at,mode,updatedAt:metadata.updatedAt||null}};
        await t.add("events",event);await t.put("targets",{id,rows:targets});
        await t.put("summaries",{id,value:summary});await t.put("challenges",next);return next;
    });
}
function duplicate(id,revision,{withHistory=false,name}={}){
    return transaction(["challenges","targets","summaries","events"],"readwrite",async t=>{
        const b=await loadBundle(t,id),r=b.record;S.revise(r,revision);
        S.requireCapacity(await t.count("challenges"));
        const label=name===undefined?S.derivedName(r.name,withHistory?"（複製）":"（再挑戦）"):S.name(name);
        // A new attempt uses the same active target set, not a silently updated catalog.
        const targets=withHistory?b.targets:b.targets.filter(x=>!x.removedAt);
        const next=S.newRecord({name:label,targets,mode:r.eligibilityMode,metadata:r.sourceMetadata,originId:id});
        if(withHistory){
            const events=await t.byChallenge(id),ids=new Map(events.map(e=>[e.id,S.uid()]));
            next.record={...next.record,startedAt:r.startedAt,endedAt:r.endedAt,firstCompletedAt:r.firstCompletedAt,
                counts:structuredClone(r.counts),nextSeq:r.nextSeq,
                preferences:structuredClone(r.preferences),imageSettings:structuredClone(r.imageSettings),
                ...(r.lastCatalogReview?{lastCatalogReview:structuredClone(r.lastCatalogReview)}:{})};
            // Undo references and recent event IDs must belong to the copied challenge.
            const copies=events.map(e=>{const {bingoSource,...data}=structuredClone(e);return {...data,id:ids.get(e.id),challengeId:next.record.id,
                ...(["cancel","deletePlay"].includes(e.kind)?{refEventId:ids.get(e.refEventId)}:{})};});
            next.summary=S.replay(next.targets,copies);
            next.record.counts=S.counts(next.summary);
            next.record.firstCompletedAt=next.summary.firstCompletedAt;
            // Only clone understood history fields, never carry a pending bingo link.
            await insert(t,next);
            for(const copy of copies)await t.add("events",copy);
            return next.record;
        }
        next.record.preferences=structuredClone(r.preferences);
        next.record.imageSettings=structuredClone(r.imageSettings);
        return insert(t,next);
    });
}
function remove(id,revision){
    return transaction(["challenges","targets","summaries","events","settings"],"readwrite",async t=>{
        S.revise(await selectRecord(t,id),revision);
        await t.deleteEvents(id);
        for(const s of ["challenges","targets","summaries"])await t.del(s,id);
        for(const x of await t.all("settings"))if(typeof x.key==="string"&&x.key.startsWith("bingo-skip:"+id+":"))await t.del("settings",x.key);
    });
}
function savePlayPreferences(id,preferences){
    const value=S.playPreferences(preferences);
    return transaction(["challenges"],"readwrite",async t=>{
        const r=await selectRecord(t,id);
        // Presentation preferences never overwrite event data or advance its revision.
        r.preferences={...r.preferences,play:value};
        await t.put("challenges",r);
        return value;
    },false);
}
function saveCelebration(id,enabled){
    return transaction(["challenges"],"readwrite",async t=>{
        const r=await selectRecord(t,id);
        const play=S.playPreferences({...r.preferences?.play,celebrate:enabled===true});
        r.preferences={...r.preferences,play};await t.put("challenges",r);return play;
    },false);
}
function exportAll(id=null){
    return transaction(["challenges","targets","summaries","events"],"readonly",async t=>{
        const records=id?[await selectRecord(t,id)]:await t.all("challenges"),out=[];
        for(const r of records)out.push({...await loadBundle(t,r.id),events:await t.byChallenge(r.id)});
        return out;
    });
}
function importBundles(bundles){
    if(!Array.isArray(bundles)||!bundles.length||bundles.length>S.LIMIT)throw Error("復元件数が不正です。");
    const clean=bundles.map(ChallengeTransfer.validate),ids=new Map(clean.map(b=>[b.record.id,S.uid()]));
    if(ids.size!==clean.length)throw Error("復元IDが重複しています。");
    return transaction(["challenges","targets","summaries","events"],"readwrite",async t=>{
        if(await t.count("challenges")+clean.length>S.LIMIT)throw Error("保存上限50件を超えます。不要なチャレンジを手動で削除してください。");
        const out=[];
        for(const b of clean){
            const r=b.record,newId=ids.get(r.id),events=new Map(b.events.map(e=>[e.id,S.uid()]));
            b.record={...r,id:newId,originId:ids.get(r.originId)||null,revision:S.uid()};
            b.events=b.events.map(e=>({...e,id:events.get(e.id),challengeId:newId,...(e.refEventId?{refEventId:events.get(e.refEventId)}:{})}));
            b.summary=S.replay(b.targets,b.events);
            await insert(t,b);for(const e of b.events)await t.add("events",e);out.push(b.record);
        }
        return out;
    });
}
function saveImageSettings(id,settings){
    const value=ChallengeImage.settings(settings);
    return transaction(["challenges"],"readwrite",async t=>{
        const r=await selectRecord(t,id);r.imageSettings=value;await t.put("challenges",r);return value;
    },false);
}
function getSettings(key){
    return transaction(["settings"],"readonly",async t=>(await t.get("settings",key))?.value||null);
}
function saveSettings(key,value){
    return transaction(["settings"],"readwrite",t=>t.put("settings",{key,value}),false);
}
window.ChallengeStorage=Object.freeze({DB_NAME,LIMIT:S.LIMIT,list,get,detail,create,edit,opened,append,updateCatalog,duplicate,remove,getSettings,saveSettings,savePlayPreferences,saveCelebration,exportAll,importBundles,saveImageSettings,linkedOperation});
})();
