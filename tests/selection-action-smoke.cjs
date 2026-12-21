"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
global.window=global;
for(const f of ["music.js","challenge-state.js","selection-state.js"])vm.runInThisContext(fs.readFileSync(path.join(__dirname,"..",f),"utf8"),{filename:f});
const S=MusicSelectionState,at="2026-12-19T01:00:00.000Z";
const row=(id,patch={})=>({id,title:"検証曲"+id,reading:"けんしょうきょく",unit:MusicData.UNITS[id%7].name,lyricist:"作詞者",composer:"作曲者",isOriginal:id%2===0,publishedDate:"2022-01-01",jacket:"fixture_"+id,isAvailable:true,isCheerfulEligible:null,...patch});
const small=Array.from({length:12},(_,i)=>row(i+1));
small[0]=row(1,{title:"Tell Your World",reading:"てるゆあわーるど",lyricist:"kz",composer:"kz",publishedDate:"2020-09-30"});
small[1]=row(2,{title:"ロキ",reading:"ろき",lyricist:"みきとP",composer:"みきとP",publishedDate:"2021-01-01"});
const make=(patch={})=>S.create({name:"推し曲",songs:small,eligibilityMode:"provisional",goal:{kind:"custom",count:4},at,...patch});
const a=(b,kind,id,opts)=>S.operate(b,{kind,id},opts);
const bulk=(b,ids,state,opts)=>S.operate(b,{kind:"bulk",ids,state},opts);
const state=(b,id)=>S.songState(b.workspace,id);
const list=b=>b.workspace.selectedOrder;
let n=0;const test=(label,fn)=>{fn();console.log("PASS "+label);n++;};
test("Phase 10-1 setup record remains valid and view has defaults",()=>{
    const b=make();assert.equal(b.workspace.stage,"setup");assert.deepEqual(b.workspace.view,{query:"",order:"unit"});assert.equal(S.viewOptions(b.workspace.view).layout,"grid");assert.equal(S.validateBundle(b),b);
});
test("toggle select and clear, initial order",()=>{
    let b=make(),original=structuredClone(b);
    b=a(b,"toggle",3);b=a(b,"toggle",1);assert.deepEqual(list(b),[3,1]);assert.equal(b.workspace.stage,"easy");
    b=a(b,"toggle",3);assert.deepEqual(list(b),[1]);assert.equal(state(b,3),"unselected");assert.deepEqual(original.workspace.states,{});
});
test("hold exclude and restoration are mutually exclusive",()=>{
    let b=a(make(),"hold",4);assert.equal(state(b,4),"held");
    b=a(b,"exclude",4);assert.equal(state(b,4),"excluded");assert.equal(b.record.counts.held,0);
    b=a(b,"toggle",4);assert.equal(state(b,4),"selected");assert.equal(b.record.counts.excluded,0);
    b=a(b,"hold",4);assert.equal(state(b,4),"held");assert.equal(b.record.counts.selected,0);
    b=a(b,"hold",4);assert.equal(state(b,4),"unselected");
});
test("fixed requires selection and protects individual operations",()=>{
    let b=make();assert.throws(()=>a(b,"fix",2),/選択済み/);b=a(a(b,"toggle",2),"fix",2);
    for(const kind of ["toggle","hold","exclude","clear"])assert.throws(()=>a(b,kind,2),/固定/);
    assert.deepEqual(b.workspace.fixed,[2]);b=a(b,"fix",2);b=a(b,"toggle",2);assert.equal(state(b,2),"unselected");
});
test("filtered bulk selection protects fixed and archived",()=>{
    let b=a(a(make(),"toggle",1),"fix",1);
    b=bulk(b,[2,3,4],"selected",{unavailable:[3]});assert.deepEqual(list(b),[1,2,4]);
    b=bulk(b,[1,2,4],"unselected");assert.deepEqual(list(b),[1]);assert.deepEqual(b.workspace.fixed,[1]);
});
test("bulk held and excluded never alter fixed",()=>{
    let b=a(a(make(),"toggle",1),"fix",1);
    b=bulk(b,[1,2,3],"held");assert.equal(state(b,1),"selected");assert.equal(state(b,2),"held");
    b=bulk(b,[1,2,3],"excluded");assert.equal(state(b,1),"selected");assert.equal(state(b,2),"excluded");
});
test("goal is not a hard selection cap and progress correct",()=>{
    let b=bulk(make(),[1,2,3,4,5,6],"selected");
    assert.deepEqual(S.progress(b),{count:6,active:6,archived:0,held:0,fixed:0,goal:4,remaining:0,over:2});
    b=S.configure(b,{goal:{kind:"custom",count:10}});assert.equal(S.progress(b).remaining,4);assert.equal(b.record.counts.selected,6);
});
test("history restoration retains exact selected order and switches",()=>{
    let b=bulk(make(),[4,2,3],"selected");b=a(b,"hold",2);b=a(b,"fix",3);
    b=S.operate(b,{kind:"undo"});assert.deepEqual(b.workspace.fixed,[]);
    b=S.operate(b,{kind:"undo"});assert.deepEqual(list(b),[4,2,3]);
    b=S.operate(b,{kind:"redo"});assert.deepEqual(list(b),[4,3]);assert.equal(state(b,2),"held");
    b=S.operate(b,{kind:"redo"});assert.deepEqual(b.workspace.fixed,[3]);
});
test("bulk is one history step; new operation clears redo",()=>{
    let b=bulk(make(),[1,2,3,4],"selected");assert.equal(b.workspace.undo.length,1);
    b=S.operate(b,{kind:"undo"});assert.deepEqual(list(b),[]);assert.equal(b.workspace.redo.length,1);
    b=a(b,"hold",5);assert.equal(b.workspace.redo.length,0);assert.equal(S.operate(b,{kind:"redo"}),b);
});
test("view or goal changes do not invalidate history",()=>{
    let b=a(make(),"toggle",1);b=S.operate(b,{kind:"undo"});
    b=S.configure(b,{goal:{kind:"custom",count:8},view:{query:"ロキ",layout:"list",status:"held",unit:"Leo/need",year:"2021",musicType:"original"}});
    b=S.operate(b,{kind:"redo"});assert.deepEqual(list(b),[1]);assert.equal(b.workspace.view.query,"ロキ");assert.equal(b.record.goalCount,8);
});
test("no-op bulk does not add history or revision",()=>{
    let b=a(make(),"toggle",1);assert.equal(bulk(b,[1],"selected"),b);assert.equal(bulk(b,[],"unselected"),b);
});
test("search normalization title reading lyricist composer",()=>{
    const b=make();
    for(const query of ["ＴＥＬＬ","テルユア","ＫＺ"])assert.deepEqual(S.visibleRows(b.targets,b.workspace,{query}).map(x=>x.id),[1]);
    assert.deepEqual(S.visibleRows(b.targets,b.workspace,{query:"みきとＰ"}).map(x=>x.id),[2]);
});
test("filter status unit year type and query combine",()=>{
    let b=bulk(make(),[1,2,3],"selected");b=a(b,"hold",4);
    const ids=v=>S.visibleRows(b.targets,b.workspace,v).map(t=>t.id);
    assert.deepEqual(ids({status:"selected",unit:small[1].unit,year:"2021",musicType:"original",query:"ろき"}),[2]);
    assert.deepEqual(ids({status:"held"}),[4]);assert.equal(ids({status:"selected",year:"2026"}).length,0);
    assert.equal(b.record.counts.selected,3);assert.equal(b.record.counts.held,1);
});
test("all three stable sort modes",()=>{
    const b=make();
    for(const order of ["date","reading","unit"])assert.deepEqual(S.visibleRows(b.targets,b.workspace,{order}),MusicData.sort(b.targets,order));
    assert.deepEqual(S.visibleRows(b.targets,b.workspace,{order:"date"}).slice(0,2).map(t=>t.id),[1,2]);
});
test("view settings validate and persist",()=>{
    let b=make();const view={query:"ロキ",order:"reading",layout:"list",status:"held",unit:"Leo/need",year:"2021",musicType:"original"};
    b=S.configure(b,{view});assert.deepEqual(b.workspace.view,view);
    for(const patch of [{query:"a".repeat(121)},{order:"random"},{layout:"wrong"},{status:"oops"},{unit:"oops"},{year:"NaN"},{musicType:"oops"}])assert.throws(()=>S.configure(b,{view:patch}));
});
test("unknown duplicate and invalid bulk IDs rejected",()=>{
    const b=make();
    for(const op of [{kind:"toggle",id:999},{kind:"toggle",id:"1"},{kind:"bulk",ids:[1,1],state:"selected"},{kind:"bulk",ids:[1,999],state:"selected"},{kind:"bulk",ids:[1],state:"oops"},{kind:"?",id:1}])assert.throws(()=>S.operate(b,op));
    assert.equal(b.record.counts.selected,0);
});
test("current ineligible track can be cleared but not newly selected or locked",()=>{
    let b=a(make(),"toggle",1);assert.throws(()=>a(b,"fix",1,{unavailable:[1]}),/対象外/);
    b=a(b,"toggle",1,{unavailable:[1]});assert.equal(state(b,1),"unselected");
    for(const op of ["toggle","hold","exclude"])assert.throws(()=>a(b,op,1,{unavailable:[1]}),/対象外/);
    assert.throws(()=>a(b,"toggle",2,{unavailable:[999]}));
});
test("pending current exclusions are counted separately",()=>{
    let b=bulk(make(),[1,2,3],"selected");const p=S.progress(b,[2]);assert.equal(p.count,3);assert.equal(p.active,2);assert.equal(p.archived,1);assert.equal(p.remaining,2);
});
test("catalog archives prior state and history; adding does not erase it",()=>{
    let b=a(a(make(),"toggle",1),"fix",1);
    const songs=small.map(t=>t.id===1?{...t,isAvailable:false}:t).concat(row(13));
    b=S.reviewCatalog(b,{songs,mode:"provisional",includeNew:true,at});
    assert.equal(b.targets.length,13);assert.equal(state(b,1),"selected");assert.equal(S.progress(b).archived,1);assert.deepEqual(b.workspace.fixed,[1]);
    assert.throws(()=>a(b,"toggle",1));
    b=S.operate(b,{kind:"undo"});assert.equal(state(b,1),"selected");assert.equal(b.workspace.fixed.length,0);assert(b.targets.find(t=>t.id===1).removedAt);
    b=a(b,"toggle",1);assert.equal(state(b,1),"unselected");assert.throws(()=>a(b,"toggle",1),/対象外/);
});
test("mode changes preserve selection and history; deep is not yet playable",()=>{
    let b=a(make(),"toggle",1);b=S.configure(b,{mode:"deep",order:"date"});assert.throws(()=>a(b,"toggle",2),/かんたん/);
    b=S.configure(b,{mode:"easy"});assert.deepEqual(list(b),[1]);assert.equal(b.workspace.undo.length,1);
});
test("history cap is exactly 50 and all snapshots validated",()=>{
    let b=make();for(let i=0;i<65;i++)b=a(b,"toggle",1);
    assert.equal(b.workspace.undo.length,50);
    for(let i=0;i<50;i++)b=S.operate(b,{kind:"undo"});assert.equal(b.workspace.undo.length,0);assert.equal(b.workspace.redo.length,50);
    for(let i=0;i<50;i++)b=S.operate(b,{kind:"redo"});assert.equal(b.workspace.undo.length,50);assert.equal(b.workspace.redo.length,0);assert.equal(state(b,1),"selected");
});
test("corrupt history is rejected",()=>{
    const b=a(make(),"toggle",1);
    for(const entry of [{selected:[999],held:[],excluded:[],fixed:[]},{selected:[1],held:[1],excluded:[],fixed:[]},{selected:[],held:[],excluded:[],fixed:[1]},{selected:[1,1],held:[],excluded:[],fixed:[]},null]){
        const changed=structuredClone(b);changed.workspace.undo[0]=entry;assert.throws(()=>S.validateBundle(changed));
    }
});
test("750+ real-size fixtures and repeated large operations",()=>{
    const songs=Array.from({length:765},(_,i)=>row(i+1,{isCheerfulEligible:i<7?false:null}));
    let b=make({songs,goal:{kind:"custom",count:25}});const ids=b.targets.map(t=>t.id),start=Date.now();
    assert.equal(ids.length,758);
    for(let i=0;i<55;i++)b=bulk(b,ids,i%2===0?"selected":"unselected");
    assert.equal(b.record.counts.selected,758);assert.equal(b.workspace.undo.length,50);
    assert.equal(S.visibleRows(b.targets,b.workspace,{status:"selected",query:"検証曲"}).length,758);
    assert.equal(S.operate(b,{kind:"undo"}).record.counts.selected,0);
    console.log("  758-track bulk operation cycles:",Date.now()-start,"ms, workspace JSON",Buffer.byteLength(JSON.stringify(b.workspace)),"bytes");
});
console.log("Music selection action tests passed:",n);
