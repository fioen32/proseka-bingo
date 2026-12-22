"use strict";
// Transaction contract test with an in-memory IndexedDB test double. It checks the
// application's storage protocol and rollback paths, NOT browser IndexedDB conformance.
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
global.window=global;
const local=new Map();global.localStorage={getItem:k=>local.get(k)??null,setItem:(k,v)=>local.set(k,String(v)),removeItem:k=>local.delete(k)};
const et=new EventTarget();global.dispatchEvent=e=>et.dispatchEvent(e);global.addEventListener=(...args)=>et.addEventListener(...args);global.BroadcastChannel=undefined;
const schemas=new Map(),tables=new Map(),pending=[];
let active=false,failure=null,failureAfter=0;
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
        const schema=schemas.get(name), table=()=>this.data.get(name), write=()=>{if(this.mode!=="readwrite")throw err("ReadOnlyError","read only");if(failure===name&&failureAfter--<=0){failure=null;failureAfter=0;throw err("QuotaExceededError","injected quota");}};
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
const opened=[];global.indexedDB={open:(name)=>{opened.push(name);
    const r={result:db};setImmediate(()=>{if(!schemas.size)r.onupgradeneeded?.({oldVersion:0});r.onsuccess?.();});return r;
}};
global.IDBKeyRange={only:x=>x};
for(const f of ["music.js","challenge-state.js","selection-state.js","selection-image.js","selection-transfer.js","selection-storage.js"])vm.runInThisContext(fs.readFileSync(path.join(__dirname,"..",f),"utf8"),{filename:f});
const DB=MusicSelectionStorage,S=MusicSelectionState;
const row=(id,patch={})=>({id,title:"検証曲"+id,reading:"けんしょうきょく",unit:MusicData.UNITS[id%7].name,lyricist:"作詞",composer:"作曲",isOriginal:id%2===0,publishedDate:"2020-09-30",jacket:"fixture_"+id,isAvailable:true,isCheerfulEligible:null,...patch});
const rows=Array.from({length:755},(_,i)=>row(i+1,{isCheerfulEligible:i<7?false:null}));
const opts={name:"セレクション",songs:rows,eligibilityMode:"provisional",goal:{kind:"bingo",size:3,free:true}};
const small={...opts,songs:Array.from({length:12},(_,i)=>row(i+1))};
let n=0;async function test(label,fn){await fn();console.log("PASS "+label);n++;}
(async()=>{
    let a,b,c;
    await test("dedicated storage, 748 eligible, other localStorage untouched",async()=>{
        localStorage.setItem("prosekaBingoV1:workspace","old-card");a=await DB.create(opts);
        assert.equal(DB.DB_NAME,"prosekaSelectionV1");assert(opened.every(x=>x===DB.DB_NAME));assert.equal(localStorage.getItem("prosekaBingoV1:workspace"),"old-card");assert.equal((await DB.get(a.id)).targets.length,748);
    });
    await test("multiple independent selections",async()=>{b=await DB.create({...small,name:"別"});assert.equal((await DB.list()).length,2);assert.equal((await DB.get(b.id)).targets.length,12);});
    await test("blank selection names get distinct sequential defaults",async()=>{const a=await DB.create({...small,name:""}),b=await DB.create({...small,name:"  "});assert.equal(a.name,"セレクション1");assert.equal(b.name,"セレクション2");await DB.remove(a.id,a.revision);await DB.remove(b.id,b.revision);});
    await test("create failure no half records",async()=>{failure="targets";await assert.rejects(DB.create(small),/保存容量/);assert.equal((await DB.list()).length,2);assert.equal(tables.get("targets").size,2);});
    await test("rename favorite and revision guard",async()=>{const old=a;a=await DB.edit(a.id,a.revision,{name:"改名",favorite:true});assert.equal(a.name,"改名");assert(a.favorite);await assert.rejects(DB.edit(a.id,old.revision,{name:"古い"}),/別の画面/);});
    await test("mode goal search autosave persists",async()=>{const result=await DB.configure(a.id,a.revision,{mode:"deep",order:"date",goal:{kind:"custom",count:24},view:{query:"作詞",order:"reading"}});a=result.record;assert.deepEqual(await DB.get(a.id),result);assert.equal(a.goalCount,24);assert.equal(a.mode,"deep");});
    await test("invalid goal keeps all record state",async()=>{const before=await DB.get(a.id);await assert.rejects(DB.configure(a.id,a.revision,{goal:{kind:"custom",count:9999}}));assert.deepEqual(await DB.get(a.id),before);});
    await test("quota during workspace update aborts summary too",async()=>{const before=await DB.get(a.id);failure="workspaces";await assert.rejects(DB.configure(a.id,a.revision,{mode:"easy"}),/保存容量/);assert.deepEqual(await DB.get(a.id),before);});
    await test("concurrent revision writes cannot both succeed",async()=>{const rev=a.revision;const results=await Promise.allSettled([DB.edit(a.id,rev,{name:"先"}),DB.edit(a.id,rev,{name:"後"})]);assert.equal(results.filter(x=>x.status==="fulfilled").length,1);a=(await DB.get(a.id)).record;});
    await test("duplication copies settings with new identity",async()=>{c=await DB.duplicate(a.id,a.revision,{name:"複製"});assert.notEqual(c.id,a.id);const from=await DB.get(a.id),to=await DB.get(c.id);assert.deepEqual(to.targets,from.targets);assert.deepEqual(to.workspace,from.workspace);assert.equal(to.record.name,"複製");assert.equal(to.record.favorite,false);});
    await test("manager preferences separate",async()=>{await DB.saveSettings("manager",{query:"テスト",sort:"createdAt"});assert.deepEqual(await DB.getSettings("manager"),{query:"テスト",sort:"createdAt"});});
    await test("catalog review retains targets and permits opt-in addition",async()=>{const altered=rows.map(m=>m.id===10?{...m,isAvailable:false}:m).concat(row(756));let v=await DB.updateCatalog(a.id,a.revision,{songs:altered,mode:"provisional",includeNew:false});a=v.record;assert.equal(a.counts.total,747);assert.equal(v.targets.length,748);v=await DB.updateCatalog(a.id,a.revision,{songs:altered,mode:"provisional",includeNew:true});a=v.record;assert.equal(a.counts.total,748);assert.equal(v.targets.length,749);assert.equal((await DB.get(c.id)).targets.length,748);});
    await test("quota in catalog update rolls back everything",async()=>{const before=await DB.get(a.id);failure="targets";await assert.rejects(DB.updateCatalog(a.id,a.revision,{songs:rows.concat(row(756),row(757)),mode:"provisional",includeNew:true}),/保存容量/);assert.deepEqual(await DB.get(a.id),before);});
    await test("delete only designated selection and old revision fails",async()=>{await assert.rejects(DB.remove(c.id,"old"));await DB.remove(c.id,c.revision);await assert.rejects(DB.get(c.id));assert.equal((await DB.list()).length,2);assert.equal((await DB.get(a.id)).targets.length,749);});
    await test("legacy saved record transitions to interactive selection",async()=>{
        let before=await DB.get(b.id);assert.equal(before.workspace.stage,"setup");
        let v=await DB.operate(b.id,b.revision,{kind:"toggle",id:2});b=v.record;
        assert.equal(b.counts.selected,1);assert.deepEqual((await DB.get(b.id)).workspace.selectedOrder,[2]);
        assert.equal((await DB.get(a.id)).record.counts.selected,0);
    });
    await test("hold fixed state and filters persist together",async()=>{
        let v=await DB.operate(b.id,b.revision,{kind:"fix",id:2});b=v.record;
        v=await DB.operate(b.id,b.revision,{kind:"hold",id:3});b=v.record;
        v=await DB.configure(b.id,b.revision,{view:{layout:"list",status:"held",query:"検証",year:"2020"}});b=v.record;
        const saved=await DB.get(b.id);assert.deepEqual(saved.workspace.fixed,[2]);assert.equal(saved.workspace.states[3],"held");assert.equal(saved.workspace.view.layout,"list");
    });
    await test("undo redo persist and do not change preferences",async()=>{
        let v=await DB.operate(b.id,b.revision,{kind:"undo"});b=v.record;
        assert.equal((await DB.get(b.id)).workspace.states[3],undefined);
        v=await DB.operate(b.id,b.revision,{kind:"redo"});b=v.record;
        assert.equal((await DB.get(b.id)).workspace.states[3],"held");assert.equal(v.workspace.view.status,"held");
    });
    await test("quota and invalid operation keep summary history and selection",async()=>{
        const before=await DB.get(b.id);
        failure="workspaces";await assert.rejects(DB.operate(b.id,b.revision,{kind:"toggle",id:4}),/保存容量/);
        await assert.rejects(DB.operate(b.id,b.revision,{kind:"toggle",id:2}),/固定/);
        assert.deepEqual(await DB.get(b.id),before);
    });
    await test("concurrent action revision cannot overwrite committed history",async()=>{
        const rev=b.revision,results=await Promise.allSettled([DB.operate(b.id,rev,{kind:"toggle",id:5}),DB.operate(b.id,rev,{kind:"toggle",id:6})]);
        assert.equal(results.filter(r=>r.status==="fulfilled").length,1);b=(await DB.get(b.id)).record;assert.equal(b.counts.selected,2);
    });
    await test("duplicate keeps selection and undo independently",async()=>{
        const copy=await DB.duplicate(b.id,b.revision,{name:"選曲コピー"}),original=await DB.get(b.id);
        assert.deepEqual((await DB.get(copy.id)).workspace,original.workspace);
        const changed=await DB.operate(copy.id,copy.revision,{kind:"undo"});
        assert.equal(changed.record.counts.selected,1);assert.deepEqual(await DB.get(b.id),original);
        await DB.remove(copy.id,changed.record.revision);
    });
    let d;
    await test("round and current page persist with choice, hold and fixed",async()=>{
        d=await DB.create({...small,mode:"deep",order:"date",goal:{kind:"custom",count:3}});
        let v=await DB.operate(d.id,d.revision,{kind:"start",scope:"round"});d=v.record;const ids=S.pageIds(v.workspace.round);
        v=await DB.operate(d.id,d.revision,{kind:"toggle",id:ids[0],scope:"page"});d=v.record;
        v=await DB.operate(d.id,d.revision,{kind:"fix",id:ids[0],scope:"page"});d=v.record;
        v=await DB.operate(d.id,d.revision,{kind:"hold",id:ids[1],scope:"page"});d=v.record;
        v=await DB.operate(d.id,d.revision,{kind:"next",scope:"round"});d=v.record;
        const saved=await DB.get(d.id);assert.deepEqual(saved,v);assert.equal(saved.workspace.round.page,1);assert.equal(saved.workspace.states[ids[1]],"held");assert.equal(saved.workspace.fixed[0],ids[0]);
    });
    await test("failed round navigation rolls back page and states",async()=>{
        const before=await DB.get(d.id);failure="workspaces";await assert.rejects(DB.operate(d.id,d.revision,{kind:"next",scope:"round"}),/保存容量/);
        assert.deepEqual(await DB.get(d.id),before);
    });
    await test("round undo redo persist with exact confirmation state",async()=>{
        const before=await DB.get(d.id);let v=await DB.operate(d.id,d.revision,{kind:"undo",scope:"round"});d=v.record;assert.equal(v.workspace.round.page,0);assert.equal(v.workspace.round.confirmed.length,0);
        v=await DB.operate(d.id,d.revision,{kind:"redo",scope:"round"});d=v.record;assert.deepEqual(v.workspace.round,before.workspace.round);assert.deepEqual(await DB.get(d.id),v);
    });
    await test("round duplicate saves independent page and history",async()=>{
        const original=await DB.get(d.id),copy=await DB.duplicate(d.id,d.revision);assert.deepEqual((await DB.get(copy.id)).workspace,original.workspace);
        const v=await DB.operate(copy.id,copy.revision,{kind:"next",scope:"round"});assert.equal(v.workspace.stage,"round-review");assert.deepEqual(await DB.get(d.id),original);
        await DB.remove(copy.id,v.record.revision);
    });
    await test("round concurrent writes prevent conflicting navigation",async()=>{
        const rev=d.revision;const result=await Promise.allSettled([DB.operate(d.id,rev,{kind:"next",scope:"round"}),DB.operate(d.id,rev,{kind:"prev",scope:"round"})]);
        assert.equal(result.filter(r=>r.status==="fulfilled").length,1);d=(await DB.get(d.id)).record;
    });
    await test("mode switching and list view survive reload",async()=>{
        const before=await DB.get(d.id);let v=await DB.configure(d.id,d.revision,{mode:"easy",view:{deepList:true}});d=v.record;
        v=await DB.configure(d.id,d.revision,{mode:"deep"});d=v.record;assert.deepEqual(v.workspace.round,before.workspace.round);assert.equal((await DB.get(d.id)).workspace.view.deepList,true);
        await DB.remove(d.id,d.revision);
    });
    let e;
    await test("completion persists result and record in the same transaction",async()=>{
        e=await DB.create({...small,goal:{kind:"custom",count:4}});
        let v=await DB.operate(e.id,e.revision,{kind:"bulk",ids:[1,2],state:"selected"});e=v.record;
        v=await DB.complete(e.id,e.revision);e=v.record;
        assert.equal(e.status,"completed");assert.deepEqual(S.resultRows(await DB.get(e.id)).map(t=>t.id),[1,2]);assert.equal(tables.get("results").size,1);
    });
    await test("completed edits preserve published result and list summary",async()=>{
        let v=await DB.beginEdit(e.id,e.revision);e=v.record;
        v=await DB.operate(e.id,e.revision,{kind:"toggle",id:3});e=v.record;
        assert.equal(e.counts.selected,2);assert.deepEqual(v.workspace.selectedOrder,[1,2,3]);
        assert.deepEqual(S.resultRows(await DB.get(e.id)).map(t=>t.id),[1,2]);
    });
    await test("quota at result save rolls back working and original data",async()=>{
        const before=await DB.get(e.id);failure="results";
        await assert.rejects(DB.complete(e.id,e.revision),/保存容量/);assert.deepEqual(await DB.get(e.id),before);
    });
    await test("copy completion rolls back if original restoration fails",async()=>{
        const before=await DB.get(e.id),list=await DB.list();failure="targets";failureAfter=1;
        await assert.rejects(DB.completeCopy(e.id,e.revision,{name:"別名"}),/保存容量/);
        assert.deepEqual(await DB.get(e.id),before);assert.deepEqual(await DB.list(),list);
    });
    await test("save as copy leaves original published selection untouched",async()=>{
        const copy=await DB.completeCopy(e.id,e.revision,{name:"別名"});const original=await DB.get(e.id);e=original.record;
        assert(!e.editing);assert.deepEqual(original.workspace.selectedOrder,[1,2]);assert.deepEqual(S.resultRows(await DB.get(copy.id)).map(t=>t.id),[1,2,3]);
        await DB.remove(copy.id,copy.revision);assert.equal(tables.get("results").size,1);
    });
    await test("completion overwrite checks revisions and persists new snapshot",async()=>{
        let v=await DB.beginEdit(e.id,e.revision);e=v.record;
        v=await DB.operate(e.id,e.revision,{kind:"toggle",id:4});const stale=e.revision;e=v.record;
        await assert.rejects(DB.complete(e.id,stale),/別の画面/);
        v=await DB.complete(e.id,e.revision);e=v.record;assert.deepEqual(S.resultRows(await DB.get(e.id)).map(t=>t.id),[1,2,4]);
    });
    await test("cancel restores exact workspace while preserving the record name",async()=>{
        const before=await DB.get(e.id);let v=await DB.beginEdit(e.id,e.revision);e=v.record;
        v=await DB.randomFinal(e.id,e.revision,{random:()=>.1});e=v.record;
        e=await DB.edit(e.id,e.revision,{name:"改名"});
        v=await DB.cancelEdit(e.id,e.revision);e=v.record;assert.deepEqual(v.workspace,before.workspace);assert.deepEqual(v.result,before.result);assert.equal(e.name,"改名");
    });
    await test("completed duplicate has independent result store and deletion removes it",async()=>{
        const copy=await DB.duplicate(e.id,e.revision,{name:"完成複製"}),p=await DB.get(copy.id);
        assert.deepEqual(p.result,(await DB.get(e.id)).result);assert.equal(tables.get("results").size,2);
        await DB.remove(copy.id,copy.revision);assert.equal(tables.get("results").size,1);
    });
    await test("image settings are saved in record without changing completed workspace",async()=>{
        const before=await DB.get(e.id),v=await DB.saveImageSettings(e.id,e.revision,{title:"画像",theme:"gradient",order:"selected",flags:{unit:false}});e=v.record;
        assert.equal(v.record.imageSettings.title,"画像");assert.equal(v.record.imageSettings.theme,"gradient");assert.equal(v.record.imageSettings.flags.unit,false);assert.deepEqual(v.result,before.result);assert.deepEqual(v.workspace,before.workspace);
        await assert.rejects(DB.saveImageSettings(e.id,before.record.revision,{}),/別の画面/);
    });
    await test("failed image setting save leaves original result and settings",async()=>{
        const before=await DB.get(e.id);failure="selections";await assert.rejects(DB.saveImageSettings(e.id,e.revision,{title:"失敗"}),/保存容量/);assert.deepEqual(await DB.get(e.id),before);
    });
    await test("all and individual coherent exports include edit workspace and images",async()=>{
        const one=await DB.exportBundles(e.id),all=await DB.exportBundles();
        assert.equal(one.length,1);assert.deepEqual(one[0],await DB.get(e.id));assert.equal(all.length,(await DB.list()).length);
        assert.equal(MusicSelectionTransfer.unpack(MusicSelectionTransfer.pack(all)).length,all.length);
    });
    await test("multi restore creates new IDs and keeps originals",async()=>{
        const all=await DB.exportBundles(),before=await DB.list(),out=await DB.importBundles(all);
        assert.equal(out.length,all.length);assert.equal((await DB.list()).length,before.length+out.length);
        for(let i=0;i<out.length;i++){assert.notEqual(out[i].id,all[i].record.id);const v=await DB.get(out[i].id);assert.deepEqual(v.workspace,all[i].workspace);assert.deepEqual(v.result,all[i].result);await DB.remove(out[i].id,out[i].revision);}
        assert.deepEqual(await DB.list(),before);
    });
    await test("malformed second restore rejects entire input",async()=>{
        const first=await DB.get(e.id),second=structuredClone(await DB.get(a.id));second.workspace.states[999999]="selected";
        const before=await DB.list();await assert.rejects(DB.importBundles([first,second]));assert.deepEqual(await DB.list(),before);
    });
    await test("multi restore quota failure rolls back all records",async()=>{
        const one=await DB.get(e.id),two=await DB.get(a.id),before=await DB.list();failure="targets";failureAfter=1;
        await assert.rejects(DB.importBundles([one,two]),/保存容量/);assert.deepEqual(await DB.list(),before);
    });
    await test("restricted imported selection saves initial selection and retains scope on reload/JSON restore",async()=>{
        const chosen=rows.filter(m=>m.isCheerfulEligible!==false).slice(0,8).map(m=>m.id);
        const source=await DB.create({...opts,sourceScope:chosen,preselected:chosen,goal:{kind:"custom",count:8}});
        const original=await DB.get(source.id);assert.deepEqual(original.record.sourceScope,chosen);assert.deepEqual(original.workspace.selectedOrder,chosen);
        const [copy]=await DB.importBundles([original]);assert.deepEqual((await DB.get(copy.id)).record.sourceScope,chosen);
        await DB.remove(copy.id,copy.revision);await DB.remove(source.id,source.revision);
    });
    await test("restricted import with empty or invalid scope writes no records",async()=>{
        const before=await DB.list();
        await assert.rejects(DB.create({...opts,sourceScope:[],goal:{kind:"custom",count:1}}));
        await assert.rejects(DB.create({...opts,sourceScope:[1,1],goal:{kind:"custom",count:1}}));
        assert.deepEqual(await DB.list(),before);
    });
    await test("capacity atomic with concurrent creation",async()=>{for(let i=(await DB.list()).length;i<49;i++)await DB.create({...small,name:"検証"+i});const result=await Promise.allSettled([DB.create(small),DB.create(small)]);assert.equal(result.filter(r=>r.status==="fulfilled").length,1);assert.equal((await DB.list()).length,50);assert.equal(tables.get("targets").size,50);});
    await test("full store refuses duplication and keeps prior records",async()=>{const before=await DB.list();await assert.rejects(DB.duplicate(b.id,b.revision),/上限50件/);assert.deepEqual(await DB.list(),before);});
    await test("full store rejects save-as while maintaining original and edit draft",async()=>{
        let v=await DB.beginEdit(e.id,e.revision);e=v.record;v=await DB.operate(e.id,e.revision,{kind:"toggle",id:5});e=v.record;
        const before=await DB.get(e.id),all=await DB.list();
        await assert.rejects(DB.completeCopy(e.id,e.revision,{name:"満杯"}),/上限50件/);
        assert.deepEqual(await DB.get(e.id),before);assert.deepEqual(await DB.list(),all);
        v=await DB.complete(e.id,e.revision);e=v.record;assert.equal(e.counts.selected,4);assert.equal((await DB.list()).length,50);
    });
    await test("restore capacity is checked atomically even for valid records",async()=>{
        const bundle=await DB.get(e.id),before=await DB.list();
        await assert.rejects(DB.importBundles([bundle]),/上限50件/);assert.deepEqual(await DB.list(),before);
    });
    await test("delete frees slot then create",async()=>{await DB.remove(b.id,b.revision);assert.equal((await DB.list()).length,49);await DB.create(small);assert.equal((await DB.list()).length,50);});
    await test("50 records of 760 eligible songs: bulk restore, export, round resume and full capacity",async()=>{
        // Isolated fresh in-memory fixture only. Never clears any real browser database.
        for(const table of tables.values())table.clear();
        const started=performance.now();
        const largeSongs=Array.from({length:760},(_,i)=>row(i+1,{title:"負荷検証曲"+(i+1),isCheerfulEligible:true}));
        const largeOpts={...opts,songs:largeSongs,mode:"deep",order:"date",goal:{kind:"custom",count:24}};
        const items=Array.from({length:50},(_,i)=>{
            let item=S.create({...largeOpts,name:"負荷検証 "+(i+1)});
            item=S.operate(item,{kind:"start",scope:"round"});
            const ids=S.pageIds(item.workspace.round);
            item=S.operate(item,{kind:"toggle",id:ids[0],scope:"page"});
            item=S.operate(item,{kind:"hold",id:ids[1],scope:"page"});
            return S.operate(item,{kind:"next",scope:"round"});
        });
        const summary=await DB.importBundles(items);
        assert.equal(summary.length,50);
        assert.equal(new Set(summary.map(r=>r.id)).size,50);
        assert.equal((await DB.list()).length,50);
        const sample=await DB.get(summary[49].id);
        assert.equal(sample.targets.length,760);
        assert.equal(sample.workspace.round.page,1);
        assert.deepEqual(sample.workspace,items[49].workspace);
        const exported=await DB.exportBundles();
        assert.equal(exported.reduce((n,b)=>n+b.targets.length,0),38000);
        const T=MusicSelectionTransfer,serialized=JSON.stringify(T.pack(exported));
        assert(Buffer.byteLength(serialized,"utf8")<=T.MAX_BYTES);
        const restored=T.unpack(JSON.parse(serialized));
        assert.equal(restored.length,50);
        assert.deepEqual(restored.find(x=>x.record.id===sample.record.id).workspace,sample.workspace);
        await assert.rejects(DB.create(largeOpts),/上限50件/);
        const next=await DB.operate(sample.record.id,sample.record.revision,{kind:"prev",scope:"round"});
        assert.equal(next.workspace.round.page,0);
        assert.deepEqual((await DB.get(summary[0].id)).workspace,items[0].workspace);
        console.log("Fixture: 38000 target entries; JSON bytes "+Buffer.byteLength(serialized,"utf8")+"; elapsed "+Math.round(performance.now()-started)+" ms");
    });
    console.log("Music selection storage contract tests passed:",n);
})().catch(e=>{console.error(e);process.exitCode=1;});
