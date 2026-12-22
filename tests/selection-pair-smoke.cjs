"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
global.window=global;
for(const f of ["music.js","challenge-state.js","selection-state.js"])vm.runInThisContext(fs.readFileSync(path.join(__dirname,"..",f),"utf8"),{filename:f});
const S=MusicSelectionState;
let tests=0;
function test(label,fn){fn();tests++;console.log("PASS "+label);}
function play(ids,k){
    const answers=[];let p=S.pairCreate(ids,k),q;
    while((q=S.pairQuestion(p))){
        assert.notEqual(q[0],q[1]);
        const answer=q[0]>q[1]?0:1;answers.push(answer);p=S.pairAnswer(p,answer);
        assert(answers.length<=S.pairBound(ids.length,k));
    }
    assert.deepEqual([...p.rank].sort((a,b)=>b-a),ids.slice().sort((a,b)=>b-a).slice(0,k));
    assert.deepEqual(S.pairRestore(ids,k,answers).rank,p.rank);
    return {p,answers};
}
const ids=n=>Array.from({length:n},(_,i)=>i+1).sort((a,b)=>(a*17%101)-(b*17%101)||a-b);
test("all goal sizes from 2 to 40 candidates, deterministic winner",()=>{for(let n=2;n<=40;n++)for(let k=0;k<=n;k++)play(ids(n),k);});
test("26 to 25 needs just 25 comparisons",()=>assert.equal(play(ids(26),25).answers.length,25));
test("750 to 25 requires at most 989 comparisons, not a complete ranking",()=>assert(play(ids(750),25).answers.length<=989));
test("one choice, non-power-of-two trees and reversed ID order",()=>{for(const k of [1,2,3,7,12])play(ids(13).reverse(),k);});
test("answer replay supports undo and resume",()=>{let p=S.pairCreate(ids(20),8);const original=S.pairQuestion(p);let a=S.pairAnswer(p,0);assert.deepEqual(S.pairQuestion(S.pairRestore(p.ids,p.k,[])),original);assert.deepEqual(S.pairQuestion(S.pairRestore(p.ids,p.k,[0])),S.pairQuestion(a));});
test("invalid candidates and answers rejected",()=>{for(const a of [[1,1],[0,2],[]])assert.throws(()=>S.pairCreate(a,1));assert.throws(()=>S.pairRestore([1,2],1,[9]));assert.throws(()=>S.pairRestore([1,2],1,[0,1]));});
const songs=ids(12).map(id=>({id,title:"曲"+id,reading:"きょく",unit:MusicData.UNITS[0].name,lyricist:"詞",composer:"曲",isOriginal:true,publishedDate:"2022-01-01",jacket:"fixture_"+id,isAvailable:true,isCheerfulEligible:null}));
function make(){let b=S.create({name:"推し",songs,eligibilityMode:"provisional",goal:{kind:"custom",count:4}});b=S.operate(b,{kind:"bulk",state:"selected",ids:[1,2,3,4,5,6,7,8,9]});b=S.operate(b,{kind:"fix",id:1});b=S.operate(b,{kind:"hold",id:10});return b;}
function action(b,includeHeld=false,unavailable=[]){const p=S.pairPlan(b,unavailable,includeHeld);return {kind:"pair-final",scope:"list",ids:p.ids,need:p.need,fixed:p.fixed,answers:play(p.ids,p.need).answers,includeHeld};}
test("apply preserves fixed, held and untouched songs; rejected candidates become held",()=>{const b=make(),before=structuredClone(b),next=S.operate(b,action(b));assert.deepEqual(next.workspace.selectedOrder,[1,7,8,9]);assert.deepEqual(next.workspace.fixed,[1]);for(let i=2;i<=6;i++)assert.equal(S.songState(next.workspace,i),"held");assert.equal(S.songState(next.workspace,10),"held");assert.equal(S.songState(next.workspace,11),"unselected");assert.deepEqual(b,before);S.validateBundle(next);assert.deepEqual(S.operate(next,{kind:"undo"}).workspace.selectedOrder,b.workspace.selectedOrder);assert.deepEqual(S.operate(S.operate(next,{kind:"undo"}),{kind:"redo"}).workspace.selectedOrder,next.workspace.selectedOrder);});
test("reject changed candidate, incomplete answers and current unavailable selection",()=>{const b=make(),a=action(b);assert.throws(()=>S.operate(b,{...a,ids:a.ids.slice(1)}));assert.throws(()=>S.operate(b,{...a,answers:[]}));assert.throws(()=>S.operate(b,a,{unavailable:[2]}));});
test("fixed count equals goal: zero comparisons",()=>{let b=make();for(const id of [2,3,4])b=S.operate(b,{kind:"fix",id});const a=action(b);assert.equal(a.answers.length,0);assert.deepEqual(S.operate(b,a).workspace.selectedOrder,[1,2,3,4]);});
test("deep-mode final adjustment applies and remains undoable",()=>{let b=S.configure(make(),{mode:"deep"});b=S.operate(b,{kind:"start",scope:"round"});assert.throws(()=>S.operate(b,action(b)));b=S.operate(b,{kind:"finish",scope:"round"});const next=S.operate(b,action(b));assert.equal(next.workspace.stage,"adjust");assert.equal(next.workspace.selectedOrder.length,4);S.validateBundle(next);assert.equal(S.operate(next,{kind:"undo",scope:"round"}).workspace.selectedOrder.length,9);});
test("automatic names choose first unused name, custom names unchanged",()=>{const rows=[{name:"セレクション1"},{name:"セレクション3"}];assert.equal(ChallengeState.automaticName(" ",rows,"セレクション"),"セレクション2");assert.equal(ChallengeState.automaticName(" 好きな曲 ",rows,"セレクション"),"好きな曲");});
function mixed(n,goal,selected,held){
    const songs=ids(n).map(id=>({id,title:"曲"+id,reading:"きょく",unit:MusicData.UNITS[0].name,lyricist:"詞",composer:"曲",isOriginal:true,publishedDate:"2022-01-01",jacket:"fixture_"+id,isAvailable:true,isCheerfulEligible:null}));
    let b=S.create({name:"混合",songs,eligibilityMode:"provisional",goal:{kind:"custom",count:goal}});
    b=S.operate(b,{kind:"bulk",state:"selected",ids:selected});
    return S.operate(b,{kind:"bulk",state:"held",ids:held});
}
test("12 selected plus 28 held narrows to 30, including promoted held songs",()=>{
    let b=mixed(45,30,ids(12),Array.from({length:28},(_,i)=>i+13));
    b=S.operate(b,{kind:"fix",id:1});
    const p=S.pairPlan(b,[],true);assert(!p.reason);assert.equal(p.ids.length+p.fixed.length,40);assert.equal(p.need,29);assert(S.pairPlan(b).reason);
    const next=S.operate(b,action(b,true));assert.equal(next.workspace.selectedOrder.length,30);assert.deepEqual(next.workspace.fixed,[1]);assert(next.workspace.selectedOrder.includes(40));assert.equal(S.songState(next.workspace,41),"unselected");assert.equal(S.songState(next.workspace,2),"held");
    S.validateBundle(next);const undo=S.operate(next,{kind:"undo"});assert.deepEqual(undo.workspace.states,b.workspace.states);assert.deepEqual(S.operate(undo,{kind:"redo"}).workspace.states,next.workspace.states);
});
test("held-only 31 songs narrows to 30",()=>{
    const b=mixed(40,30,[],ids(31));const a=action(b,true);assert.equal(a.answers.length,30);const next=S.operate(b,a);assert.equal(next.workspace.selectedOrder.length,30);assert.equal(S.songState(next.workspace,1),"held");S.validateBundle(next);
});
test("exact and insufficient candidates promote all with zero comparisons",()=>{
    for(const n of [3,4]){const b=mixed(12,4,[1],Array.from({length:n-1},(_,i)=>2+i));const a=action(b,true);assert.equal(a.answers.length,0);assert.equal(S.pairBound(a.ids.length,a.need),0);const next=S.operate(b,a);assert.deepEqual(new Set(next.workspace.selectedOrder),new Set(Array.from({length:n},(_,i)=>i+1)));S.validateBundle(next);}
});
test("unavailable held remains held, excludes untouched and rejects stale plans",()=>{
    let b=mixed(12,4,[1,2],[3,4,5,6,7]);b=S.operate(b,{kind:"exclude",id:8});const a=action(b,true,[7]);
    assert(!a.ids.includes(7));const next=S.operate(b,a,{unavailable:[7]});assert.equal(S.songState(next.workspace,7),"held");assert.equal(S.songState(next.workspace,8),"excluded");assert.equal(S.songState(next.workspace,9),"unselected");assert.throws(()=>S.operate(b,a));assert.throws(()=>S.operate(b,{...a,includeHeld:"yes"},{unavailable:[7]}));
});
test("legacy comparison request without includeHeld stays selected-only",()=>{
    const b=make(),a=action(b);delete a.includeHeld;const next=S.operate(b,a);assert.equal(S.songState(next.workspace,10),"held");assert.equal(next.workspace.selectedOrder.length,4);
});
test("deep mode direct comparison after finish does not exclude unseen songs",()=>{
    let b=S.configure(mixed(45,30,[],ids(31)),{mode:"deep"});b=S.operate(b,{kind:"start",scope:"round"});b=S.operate(b,{kind:"finish",scope:"round"});const next=S.operate(b,action(b,true));assert.equal(next.workspace.stage,"adjust");assert.equal(next.workspace.selectedOrder.length,30);assert.equal(S.songState(next.workspace,32),"unselected");S.validateBundle(next);
});
console.log(tests+" pair tests passed");
