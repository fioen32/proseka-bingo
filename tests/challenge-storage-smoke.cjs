"use strict";
// Transaction contract test with an in-memory IndexedDB test double. It checks the
// application's storage protocol and rollback paths, NOT browser IndexedDB conformance.
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
global.window=global;
const local=new Map();global.localStorage={getItem:k=>local.get(k)??null,setItem:(k,v)=>local.set(k,String(v)),removeItem:k=>local.delete(k)};
const et=new EventTarget();global.dispatchEvent=e=>et.dispatchEvent(e);global.addEventListener=(...args)=>et.addEventListener(...args);global.BroadcastChannel=undefined;
const schemas=new Map(),tables=new Map(),pending=[];
let active=false,failure=null;
const keyOf=(s,value)=>Array.isArray(s.keyPath)?s.keyPath.map(k=>value[k]):value[s.keyPath];
const key=k=>JSON.stringify(k);
const clone=v=>structuredClone(v);
function err(name,message){const e=Error(message);e.name=name;return e;}
function txError(tx,e){tx.error=e;tx.abort();}
function startNext(){
    if(active||!pending.length)return;
    active=true;const tx=pending.shift();tx.started=true;
    tx.data=new Map([...tables].map(([k,v])=>[k,new Map([...v].map(([x,y])=>[x,clone(y)]))]));
    tx.flush();
}
class Tx {
    constructor(names,mode){this.names=names;this.mode=mode;this.queue=[];this.started=false;this.finished=false;this.timer=null;this.error=null;pending.push(this);setImmediate(startNext);}
    enqueue(fn,r={}){if(this.finished)throw err("TransactionInactiveError","inactive");clearTimeout(this.timer);this.queue.push([fn,r]);this.flush();return r;}
    flush(){if(!this.started||this.finished||this.running)return;
        if(!this.queue.length){clearTimeout(this.timer);this.timer=setTimeout(()=>{if(this.queue.length||this.finished)return;this.finished=true;if(this.mode==="readwrite"){tables.clear();for(const [k,v] of this.data)tables.set(k,v);}this.oncomplete?.();active=false;startNext();},0);return;}
        this.running=true;const [fn,r]=this.queue.shift();
        setImmediate(()=>{if(this.finished)return;try{r.result=fn();r.onsuccess?.();}catch(e){r.error=e;r.onerror?.();txError(this,e);}finally{this.running=false;this.flush();}});
    }
    abort(){if(this.finished)throw err("InvalidStateError","complete");clearTimeout(this.timer);this.finished=true;this.queue.length=0;setImmediate(()=>{this.onabort?.();if(this.started){active=false;startNext();}});}
    objectStore(name){
        if(!this.names.includes(name))throw Error("store missing "+name);
        const schema=schemas.get(name), table=()=>this.data.get(name), write=()=>{if(this.mode!=="readwrite")throw err("ReadOnlyError","read only");if(failure===name){failure=null;throw err("QuotaExceededError","injected quota");}};
        const store={
            get:k=>this.enqueue(()=>clone(table().get(key(k)))),
            count:()=>this.enqueue(()=>table().size),
            getAll:()=>this.enqueue(()=>[...table().values()].map(clone)),
            put:v=>this.enqueue(()=>{write();table().set(key(keyOf(schema,v)),clone(v));return keyOf(schema,v);}),
            add:v=>this.enqueue(()=>{write();const k=key(keyOf(schema,v));if(table().has(k))throw err("ConstraintError","duplicate key");table().set(k,clone(v));return keyOf(schema,v);}),
            delete:k=>this.enqueue(()=>{write();table().delete(key(k));}),
            index:index=>{
                const field=schema.indexes.get(index);
                if(!field)throw Error("index missing "+index);
                const matches=(v,k)=>JSON.stringify(v[field])===JSON.stringify(k);
                return {getAll:k=>this.enqueue(()=>[...table().values()].filter(v=>matches(v,k)).map(clone)),
                    openCursor:k=>{
                        const r={};let keys=null,pos=0;
                        const advance=()=>this.enqueue(()=>{if(!keys)keys=[...table()].filter(([,v])=>matches(v,k)).map(([k2])=>k2);if(pos>=keys.length)return null;const current=keys[pos++];
                            return {delete:()=>this.enqueue(()=>{write();table().delete(current);}),continue:advance};},r);
                        advance();return r;
                    }};
            }
        };
        return store;
    }
}
const db={createObjectStore:(name,{keyPath})=>{const s={keyPath,indexes:new Map()};schemas.set(name,s);tables.set(name,new Map());return {createIndex:(n,k)=>s.indexes.set(n,k)};},transaction:(names,mode)=>new Tx(names,mode),close(){}};
global.indexedDB={open:()=>{
    const r={result:db};setImmediate(()=>{if(!schemas.size)r.onupgradeneeded?.({oldVersion:0});r.onsuccess?.();});return r;
}};
global.IDBKeyRange={only:x=>x};
for(const f of ["music.js","challenge-state.js","challenge-storage.js","challenge-image.js","challenge-transfer.js","challenge-link.js","bingo.js","storage.js","session.js"])vm.runInThisContext(fs.readFileSync(path.join(__dirname,"..",f),"utf8"),{filename:f});
const DB=ChallengeStorage;
const rows=Array.from({length:748},(_,i)=>({id:i+1,title:"曲"+i,reading:"きょく",unit:"Leo/need",isOriginal:false,publishedDate:"2020-09-30",jacket:"fixture_"+i,isAvailable:true,isCheerfulEligible:i<7?false:null}));
let n=0;
async function test(label,fn){await fn();console.log("PASS "+label);n++;}
(async()=>{
    let a,b,c;
    await test("create persistent eligible snapshot",async()=>{a=await DB.create({name:"最初",songs:rows,mode:"provisional"});assert.equal((await DB.get(a.id)).targets.length,741);assert.equal(a.counts.achieved,0);});
    await test("multiple independent records",async()=>{b=await DB.create({name:"2件目",songs:rows,mode:"confirmed"}).catch(()=>null);assert.equal(b,null);b=await DB.create({name:"2件目",songs:rows,mode:"provisional"});assert.equal((await DB.list()).length,2);});
    await test("blank challenge names get distinct sequential defaults",async()=>{const x=await DB.create({name:"",songs:rows,mode:"provisional"}),y=await DB.create({name:" ",songs:rows,mode:"provisional"});assert.equal(x.name,"チャレンジ1");assert.equal(y.name,"チャレンジ2");await DB.remove(x.id,x.revision);await DB.remove(y.id,y.revision);});
    await test("metadata edit and optimistic revision guard",async()=>{const old=a;a=await DB.edit(a.id,a.revision,{name:"改名",favorite:true});assert.equal(a.name,"改名");assert(a.favorite);await assert.rejects(DB.edit(a.id,old.revision,{name:"stale"}));});
    await test("opened records track last use",async()=>{await DB.opened(a.id);assert((await DB.get(a.id)).record.lastOpenedAt);});
    await test("atomic play and idempotent retry, separate challenge",async()=>{
        const rev=a.revision;a=await DB.append(a.id,rev,{kind:"play",musicId:8,operationId:"event-1"});const r=await DB.append(a.id,rev,{kind:"play",musicId:8,operationId:"event-1"});assert.equal(r.counts.plays,1);
        await assert.rejects(DB.append(a.id,r.revision,{kind:"play",musicId:9,operationId:"event-1"}));a=await DB.append(a.id,a.revision,{kind:"play",musicId:8});a=await DB.append(a.id,a.revision,{kind:"play",musicId:null});
        assert.equal(a.counts.plays,3);assert.equal(a.counts.achieved,1);assert.equal((await DB.get(b.id)).record.counts.plays,0);
    });
    await test("failure in summary write rolls back event and totals",async()=>{const before=await DB.get(a.id);failure="summaries";await assert.rejects(DB.append(a.id,a.revision,{kind:"play",musicId:9,operationId:"quota"}),/保存容量/);assert.deepEqual(await DB.get(a.id),before);a=await DB.append(a.id,a.revision,{kind:"play",musicId:9,operationId:"quota"});assert.equal(a.counts.plays,4);});
    await test("finish prevents recording, resume keeps counts",async()=>{a=await DB.append(a.id,a.revision,{kind:"finish"});assert(a.endedAt);await assert.rejects(DB.append(a.id,a.revision,{kind:"play",musicId:8}));a=await DB.append(a.id,a.revision,{kind:"resume"});assert.equal(a.endedAt,null);assert.equal(a.counts.plays,4);});
    await test("clone history and reset retry independently",async()=>{c=await DB.duplicate(a.id,a.revision,{withHistory:true});assert.notEqual(c.id,a.id);assert.equal(c.counts.plays,4);const initial=await DB.duplicate(a.id,a.revision,{});assert.equal(initial.counts.plays,0);assert.equal(initial.counts.total,741);assert.equal((await DB.get(a.id)).record.counts.plays,4);});
    await test("delete only the chosen record and related events",async()=>{await DB.remove(c.id,c.revision);await assert.rejects(DB.get(c.id));assert(![...tables.get("events").values()].some(e=>e.challengeId===c.id));assert.equal((await DB.get(a.id)).record.counts.plays,4);});
    await test("manager preferences stay separate",async()=>{await DB.saveSettings("manager",{query:"お気に入り"});assert.equal((await DB.getSettings("manager")).query,"お気に入り");});
    await test("undo repeat then initial, clear and undo",async()=>{
        let r=(await DB.get(b.id)).record;
        r=await DB.append(b.id,r.revision,{kind:"play",musicId:8,operationId:"b-first"});
        r=await DB.append(b.id,r.revision,{kind:"play",musicId:8,operationId:"b-second"});
        const rev=r.revision;r=await DB.append(b.id,rev,{kind:"cancel",refEventId:"b-second",operationId:"b-undo"});
        const duplicate=await DB.append(b.id,rev,{kind:"cancel",refEventId:"b-second",operationId:"b-undo"});
        assert.equal(duplicate.counts.plays,1);assert.equal(r.counts.achieved,1);
        let v=await DB.get(b.id);assert.equal(v.summary.undoHead.id,"b-first");assert.equal(v.summary.appearances["8"],1);const firstDate=v.summary.marks["8"];
        r=await DB.append(b.id,r.revision,{kind:"clearMark",musicId:8,operationId:"b-clear"});assert.equal(r.counts.achieved,0);assert.equal(r.counts.plays,1);
        r=await DB.append(b.id,r.revision,{kind:"cancel",refEventId:"b-clear"});assert.equal((await DB.get(b.id)).summary.marks["8"],firstDate);
        r=await DB.append(b.id,r.revision,{kind:"cancel",refEventId:"b-first"});assert.equal(r.counts.plays,0);assert.equal(r.counts.achieved,0);assert.equal((await DB.get(b.id)).summary.undoHead,null);
    });
    await test("outside undo, stale undo target and rollback",async()=>{
        let r=(await DB.get(b.id)).record;r=await DB.append(b.id,r.revision,{kind:"play",operationId:"b-out"});
        await assert.rejects(DB.append(b.id,r.revision,{kind:"cancel",refEventId:"b-clear"}));
        const before=await DB.get(b.id);failure="summaries";await assert.rejects(DB.append(b.id,r.revision,{kind:"cancel",refEventId:"b-out",operationId:"b-out-undo"}),/保存容量/);
        assert.deepEqual(await DB.get(b.id),before);
        r=await DB.append(b.id,r.revision,{kind:"cancel",refEventId:"b-out",operationId:"b-out-undo"});assert.equal(r.counts.plays,0);
    });
    await test("legacy summary replay upgrades without changing counts",async()=>{
        const old=await DB.get(a.id),entry=tables.get("summaries").get(key(a.id));
        for(const k of ["recent","undoHead","badges","archivedMarks","countsResetSeq","marksResetSeq"])delete entry.value[k];
        const upgraded=await DB.get(a.id);assert.deepEqual(upgraded.summary,old.summary);assert.deepEqual(upgraded.record,old.record);
        assert.equal(upgraded.summary.undoHead.id,old.summary.undoHead.id);
    });
    await test("copy cancelled history remaps every undo reference",async()=>{
        let r=(await DB.get(b.id)).record;r=await DB.append(b.id,r.revision,{kind:"play",musicId:9});
        const copy=await DB.duplicate(b.id,r.revision,{withHistory:true});
        const bundle=await DB.get(copy.id);assert.equal(bundle.record.counts.plays,1);
        assert.notEqual(bundle.summary.undoHead.id,(await DB.get(b.id)).summary.undoHead.id);
        const undone=await DB.append(copy.id,copy.revision,{kind:"cancel",refEventId:bundle.summary.undoHead.id});assert.equal(undone.counts.plays,0);
        assert.equal((await DB.get(b.id)).record.counts.plays,1);
        await DB.remove(copy.id,undone.revision);
    });
    await test("play preferences saved separately and not overwriting new count",async()=>{
        const r=(await DB.get(b.id)).record;
        const [saved]=await Promise.all([DB.savePlayPreferences(b.id,{query:"曲",view:"list",locked:true}),DB.append(b.id,r.revision,{kind:"play",musicId:8})]);
        const loaded=await DB.get(b.id);assert.equal(saved.view,"list");assert.equal(loaded.record.preferences.play.query,"曲");assert.equal(loaded.record.counts.plays,2);
    });
    await test("celebration setting merges with existing search and lock preferences",async()=>{
        const loaded=await DB.saveCelebration(b.id,false);assert.equal(loaded.celebrate,false);assert.equal(loaded.view,"list");assert.equal(loaded.query,"曲");assert(loaded.locked);
    });
    let d;
    const small=rows.slice(7,10),changedRows=[...small.map(x=>x.id===8?{...x,isCheerfulEligible:false}:x),rows[10]];
    await test("catalog change atomic, previous marks and badges survive",async()=>{
        d=await DB.create({name:"対象変更テスト",songs:small,mode:"provisional"});
        for(const id of [8,9,10])d=await DB.append(d.id,d.revision,{kind:"play",musicId:id});
        const old=await DB.detail(d.id);failure="targets";
        await assert.rejects(DB.updateCatalog(d.id,d.revision,{songs:changedRows,mode:"provisional",addIds:[11],removeIds:[8]}),/保存容量/);
        assert.deepEqual(await DB.detail(d.id),old);
        await assert.rejects(DB.updateCatalog(d.id,d.revision,{songs:changedRows,mode:"provisional",addIds:[12]}));
        d=await DB.updateCatalog(d.id,d.revision,{songs:changedRows,mode:"provisional",addIds:[11],removeIds:[8]});
        const bundle=await DB.detail(d.id);assert.equal(bundle.record.counts.total,3);assert.equal(bundle.record.counts.achieved,2);assert.equal(bundle.summary.archivedMarks["8"],old.summary.marks["8"]);assert(bundle.summary.badges.full);assert.equal(bundle.events.length,4);
    });
    await test("catalog reactivation restores historical mark; stale preview rejected",async()=>{
        const rev=d.revision;
        d=await DB.updateCatalog(d.id,rev,{songs:[...small,rows[10]],mode:"provisional",addIds:[8]});
        assert.equal(d.counts.total,4);assert.equal(d.counts.achieved,3);assert.equal(d.counts.plays,3);
        await assert.rejects(DB.updateCatalog(d.id,rev,{songs:changedRows,mode:"provisional",removeIds:[8]}));
    });
    await test("individual history correction, idempotent and rollback",async()=>{
        let detail=await DB.detail(d.id),ref=detail.events.find(e=>e.kind==="play"&&e.musicId===9).id;
        const rev=d.revision;failure="summaries";
        await assert.rejects(DB.append(d.id,rev,{kind:"deletePlay",refEventId:ref,operationId:"delete-9"}));
        assert.deepEqual(await DB.detail(d.id),detail);
        d=await DB.append(d.id,rev,{kind:"deletePlay",refEventId:ref,operationId:"delete-9"});
        assert.equal(d.counts.achieved,2);assert.equal(d.counts.plays,2);assert.deepEqual(await DB.append(d.id,rev,{kind:"deletePlay",refEventId:ref,operationId:"delete-9"}),d);
        assert(!(await DB.get(d.id)).summary.badges.full);
    });
    await test("both resets independent, copied event history remains valid",async()=>{
        d=await DB.append(d.id,d.revision,{kind:"resetMarks"});assert.equal(d.counts.achieved,0);assert.equal(d.counts.plays,2);
        d=await DB.append(d.id,d.revision,{kind:"play",musicId:11});
        d=await DB.append(d.id,d.revision,{kind:"resetCounts"});assert.equal(d.counts.achieved,1);assert.equal(d.counts.plays,0);
        const copy=await DB.duplicate(d.id,d.revision,{withHistory:true});
        const a=await DB.detail(d.id),b=await DB.detail(copy.id);
        assert.deepEqual(b.record.counts,a.record.counts);assert.deepEqual(b.summary.badges,a.summary.badges);
        assert.equal(b.events.length,a.events.length);assert.notEqual(b.events.find(e=>e.kind==="deletePlay").refEventId,a.events.find(e=>e.kind==="deletePlay").refEventId);
        await DB.remove(copy.id,copy.revision);
    });
    await test("ended challenge rejects corrections and changes; remove isolated test",async()=>{
        d=await DB.append(d.id,d.revision,{kind:"finish"});
        await assert.rejects(DB.append(d.id,d.revision,{kind:"resetMarks"}));
        await assert.rejects(DB.updateCatalog(d.id,d.revision,{songs:changedRows,mode:"provisional",removeIds:[8]}));
        await DB.remove(d.id,d.revision);
    });
    await test("backup exports and restores exact effective history without overwriting original",async()=>{
        const before=await DB.detail(a.id);await DB.saveImageSettings(a.id,{type:"ranking",theme:"dark",title:"保存テスト"});
        const full=await DB.detail(a.id),data=ChallengeTransfer.unpack(JSON.parse(JSON.stringify(ChallengeTransfer.pack([full]))));
        const [r]=await DB.importBundles(data);const restored=await DB.detail(r.id);
        assert.notEqual(r.id,a.id);assert.deepEqual(restored.record.counts,before.record.counts);
        assert.deepEqual(restored.summary.marks,before.summary.marks);assert.equal(restored.events.length,before.events.length);
        assert.equal(restored.record.imageSettings.title,"保存テスト");assert.equal(restored.record.favorite,full.record.favorite);
        assert.equal((await DB.get(a.id)).record.counts.plays,before.record.counts.plays);await DB.remove(r.id,r.revision);
    });
    await test("backup rejects inconsistent events and quota failure is atomic",async()=>{
        const b=await DB.detail(a.id),before=await DB.list();
        const bad=structuredClone(b);bad.record.counts.plays++;
        assert.throws(()=>ChallengeTransfer.validate(bad));
        failure="summaries";await assert.rejects(DB.importBundles([b]),/保存容量/);assert.deepEqual(await DB.list(),before);
    });
    await test("shared checkpoint import, new play undo, catalog change, backup and retry",async()=>{
        const source=await DB.detail(a.id),T=ChallengeTransfer,code=await T.encode(T.payload(source,rows));
        assert(code.length<8000);const shared=T.fromPayload(await T.decode(code),rows);
        const [r]=await DB.importBundles([shared]);let loaded=await DB.detail(r.id);
        assert.deepEqual(loaded.record.counts,source.record.counts);assert.equal(loaded.events.length,1);assert.equal(loaded.summary.undoHead,null);
        let updated=await DB.append(r.id,r.revision,{kind:"play",musicId:8});
        loaded=await DB.detail(r.id);updated=await DB.append(r.id,updated.revision,{kind:"cancel",refEventId:loaded.summary.undoHead.id});
        assert.deepEqual(updated.counts,source.record.counts);
        const changed=rows.map(row=>row.id===8?{...row,isCheerfulEligible:false}:row);
        updated=await DB.updateCatalog(r.id,updated.revision,{songs:changed,mode:"provisional",removeIds:[8]});
        loaded=await DB.detail(r.id);assert.equal(ChallengeTransfer.validate(loaded).record.counts.total,740);
        const copy=await DB.duplicate(r.id,updated.revision,{withHistory:true});assert.deepEqual(copy.counts,updated.counts);
        await DB.remove(copy.id,copy.revision);await DB.remove(r.id,updated.revision);
    });
    const L=ChallengeLink;
    const linkOp=(challengeId,kind="play",musicId=8,refEventId=null,cardId="link-card")=>({id:"bingo-"+ChallengeState.uid(),challengeId,kind,musicId,refEventId,cardId,attemptId:"attempt-one"});
    await test("linked play retries are exactly once, two different IDs count twice",async()=>{
        let r=await DB.create({name:"リンク検証",songs:rows,mode:"provisional"});
        const op=linkOp(r.id);
        assert.deepEqual(await Promise.all([DB.linkedOperation(op),DB.linkedOperation(op)]),["applied","applied"]);
        assert.equal((await DB.get(r.id)).record.counts.plays,1);
        await assert.rejects(DB.linkedOperation({...op,musicId:9}),/重複/);
        await assert.rejects(DB.linkedOperation({...op,cardId:"wrong"}),/重複/);
        await DB.linkedOperation(linkOp(r.id));
        await DB.linkedOperation(linkOp(r.id,"play",null));
        let bundle=await DB.detail(r.id);assert.equal(bundle.record.counts.plays,3);assert.equal(bundle.summary.appearances[8],2);assert.equal(bundle.events.find(e=>e.id===op.id).bingoSource.cardId,"link-card");
        // Cancel one specific linked play even if later events exist.
        const undo=linkOp(r.id,"undo",null,op.id);
        await assert.rejects(DB.linkedOperation({...undo,cardId:"wrong"}),/見つかりません/);
        await DB.linkedOperation(undo);await DB.linkedOperation(undo);
        assert.equal(await DB.linkedOperation(linkOp(r.id,"undo",null,op.id)),"already-corrected");
        assert.equal(await DB.linkedOperation(op),"already-corrected");
        bundle=await DB.detail(r.id);assert.equal(bundle.record.counts.plays,2);assert.equal(bundle.summary.appearances[8],1);
        // Copies and restored backups never own the original bingo linkage.
        const copy=await DB.duplicate(r.id,bundle.record.revision,{withHistory:true});
        assert(!(await DB.detail(copy.id)).events.some(e=>e.bingoSource));
        await DB.remove(copy.id,copy.revision);await DB.remove(r.id,bundle.record.revision);
    });
    await test("ended, locked, missing or newly excluded target cannot silently count",async()=>{
        let r=await DB.create({name:"連携停止",songs:rows,mode:"provisional"});
        const op=linkOp(r.id);
        r=await DB.append(r.id,r.revision,{kind:"finish"});await assert.rejects(DB.linkedOperation(op),/終了済み/);
        r=await DB.append(r.id,r.revision,{kind:"resume"});
        await DB.savePlayPreferences(r.id,{locked:true});await assert.rejects(DB.linkedOperation(op),/ロック/);
        await DB.savePlayPreferences(r.id,{locked:false});
        const revised=rows.map(m=>m.id===8?{...m,isCheerfulEligible:false}:m);
        r=await DB.updateCatalog(r.id,r.revision,{songs:revised,mode:"provisional",removeIds:[8]});
        await assert.rejects(DB.linkedOperation(op),/対象曲/);
        assert.equal((await DB.get(r.id)).record.counts.plays,0);
        await DB.remove(r.id,r.revision);assert.equal(await DB.linkedOperation(op),"missing");
    });
    await test("explicit skip durable against delayed retry or race; already committed is kept",async()=>{
        const r=await DB.create({name:"連携取消",songs:rows,mode:"provisional"}),op=linkOp(r.id);
        assert.equal(await DB.linkedOperation(op,{skip:true}),"skipped");assert.equal(await DB.linkedOperation(op),"skipped");
        assert.equal((await DB.get(r.id)).record.counts.plays,0);
        const sent=linkOp(r.id);await DB.linkedOperation(sent);assert.equal(await DB.linkedOperation(sent,{skip:true}),"applied");
        const undo=linkOp(r.id,"undo",null,sent.id);assert.equal(await DB.linkedOperation(undo,{skip:true}),"skipped");assert.equal(await DB.linkedOperation(undo),"skipped");
        assert.equal((await DB.get(r.id)).record.counts.plays,1);
        const race=linkOp(r.id);const results=await Promise.all([DB.linkedOperation(race,{skip:true}),DB.linkedOperation(race)]);
        assert.deepEqual(results,["skipped","skipped"]);
        await DB.remove(r.id,(await DB.get(r.id)).record.revision);
    });
    await test("two-storage recovery: failed bingo write never sends, failed IDB write pending; ack failure retry safe",async()=>{
        local.clear();const r=await DB.create({name:"復旧テスト",songs:rows,mode:"provisional"});
        const cols=Bingo.fill(Bingo.create(3,true),[8,9,10,11,12,13,14,15]);
        let card=BingoStorage.saveCard({id:"card-recovery",name:"カード",size:3,cells:cols,locked:[],songs:rows.filter(x=>cols.includes(x.id)),attempt:Session.attempt(),history:[]});
        const save=attempt=>card=BingoStorage.saveCard({...card,attempt},{existing:true});
        save(L.setSelection(card.attempt,r.id));
        const init=card,write=localStorage.setItem;
        localStorage.setItem=(k,v)=>{if(k===BingoStorage.KEY)throw Error("quota");write(k,v);};
        try{assert.throws(()=>save(L.toggle(card,8,{linked:true,challengeMusicId:8})));assert.deepEqual(BingoStorage.getCard(card.id),init);}finally{localStorage.setItem=write;}
        assert.equal((await DB.get(r.id)).record.counts.plays,0);
        save(L.toggle(card,8,{linked:true,challengeMusicId:8}));const op=L.verifyPending(card);
        failure="summaries";await assert.rejects(DB.linkedOperation(op),/保存容量/);
        assert.equal((await DB.get(r.id)).record.counts.plays,0);
        card=BingoStorage.getCard(card.id);assert.deepEqual(L.verifyPending(card),op);
        const result=await DB.linkedOperation(op);
        localStorage.setItem=(k,v)=>{if(k===BingoStorage.KEY)throw Error("quota");write(k,v);};
        try{assert.throws(()=>save(L.resolve(card,result)));}finally{localStorage.setItem=write;}
        card=BingoStorage.getCard(card.id);assert.deepEqual(L.verifyPending(card),op);
        save(L.resolve(card,await DB.linkedOperation(op)));assert.equal(L.pending(card.attempt),null);assert.equal((await DB.get(r.id)).record.counts.plays,1);
        save(L.undo(card));const undo=L.verifyPending(card);await DB.linkedOperation(undo);save(L.resolve(card,await DB.linkedOperation(undo)));
        assert.equal(card.attempt.marked.length,0);assert.equal((await DB.get(r.id)).record.counts.plays,0);
        await DB.remove(r.id,(await DB.get(r.id)).record.revision);
    });
    await test("concurrent additions cannot exceed 50",async()=>{const count=(await DB.list()).length;for(let i=count;i<49;i++)await DB.duplicate(a.id,a.revision,{name:"検証"+i});const results=await Promise.allSettled([DB.duplicate(a.id,a.revision,{}),DB.duplicate(a.id,a.revision,{})]);assert.equal(results.filter(r=>r.status==="fulfilled").length,1);assert.equal((await DB.list()).length,50);});
    await test("record deletion frees one slot",async()=>{await DB.remove(b.id,(await DB.get(b.id)).record.revision);assert.equal((await DB.list()).length,49);await DB.duplicate(a.id,a.revision,{});assert.equal((await DB.list()).length,50);});
    await test("restore at 50 limit rejects without evicting records",async()=>{const before=await DB.list();await assert.rejects(DB.importBundles([await DB.detail(a.id)]),/上限50件/);assert.deepEqual(await DB.list(),before);});
    console.log("Challenge storage contract tests passed:",n);
})().catch(e=>{console.error(e);process.exitCode=1;});
