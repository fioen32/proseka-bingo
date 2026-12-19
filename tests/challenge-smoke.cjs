"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
global.window=global;
for(const f of ["music.js","challenge-state.js","challenge-analysis.js"])vm.runInThisContext(fs.readFileSync(path.join(__dirname,"..",f),"utf8"),{filename:f});
const S=ChallengeState, at="2026-12-18T05:00:00.000Z";
const row=(id,extra={})=>({id,title:"曲"+id,reading:"きょく"+id,unit:"Leo/need",isOriginal:false,publishedDate:"2020-09-30",jacket:"jacket_s_"+id,lyricist:"",composer:"",isAvailable:true,isCheerfulEligible:null,...extra});
const rows=[row(1,{isCheerfulEligible:true}),row(2),row(3,{isCheerfulEligible:false}),row(4,{isAvailable:false,isCheerfulEligible:true}),row(5,{publishedDate:"2099-01-01",isCheerfulEligible:true})];
const provisional=S.snapshot(rows,"provisional",at), confirmed=S.snapshot(rows,"confirmed",at);
let n=0;function test(label,fn){fn();console.log("PASS "+label);n++;}
test("provisional excludes unavailable, false and future",()=>assert.deepEqual(provisional.map(m=>m.id),[1,2]));
test("confirmed excludes unknown",()=>assert.deepEqual(confirmed.map(m=>m.id),[1]));
test("development uses tentative targets",()=>assert.equal(S.snapshot(rows,"development",at).length,2));
test("rejects invalid mode",()=>assert.throws(()=>S.snapshot(rows,"invalid",at)));
test("duplicate and invalid ID rejected",()=>{assert.throws(()=>S.snapshot([row(1),row(1)],"provisional",at));assert.throws(()=>S.snapshot([row(-1)],"provisional",at));});
test("missing eligibility rejected",()=>{const m=row(1);delete m.isCheerfulEligible;assert.throws(()=>S.snapshot([m],"provisional",at));});
test("zero pool rejected",()=>assert.throws(()=>S.snapshot([row(1,{isCheerfulEligible:false})],"confirmed",at)));
test("invalid title, image and dates rejected",()=>{for(const x of [{title:" "},{jacket:"../unsafe"},{publishedDate:"2026-02-31"}])assert.throws(()=>S.snapshot([row(1,x)],"provisional",at));});
test("JST publication boundary",()=>assert.equal(S.snapshot([row(1,{publishedDate:"2026-12-19"})],"provisional","2026-12-18T15:00:00Z").length,1));
test("catalog snapshot copies title and review status",()=>{const a=row(8);const s=S.snapshot([a],"provisional",at);a.title="changed";assert.equal(s[0].title,"曲8");assert.equal(s[0].eligibility,null);});
test("capacity 49 accepted 50 rejected",()=>{S.requireCapacity(49);assert.throws(()=>S.requireCapacity(50));});
test("valid name normalized; empty and long rejected",()=>{assert.equal(S.name("  開始  "),"開始");assert.throws(()=>S.name(" "));assert.throws(()=>S.name("a".repeat(81)));});
test("derived name uses Unicode and respects limit",()=>assert.equal(Array.from(S.derivedName("🎵".repeat(80),"（複製）")).length,80));
const fresh=(id="one",name="元の挑戦")=>S.newRecord({id,name,targets:provisional,mode:"provisional",metadata:{},at});
test("initial state 0/2",()=>{const b=fresh();assert.deepEqual(b.record.counts,{total:2,achieved:0,remaining:2,plays:0,rate:0});assert.equal(S.status(b.record),"playing");});
test("fresh targets independent",()=>{const b=fresh();b.targets[0].title="変更";assert.notEqual(b.targets[0].title,provisional[0].title);});
test("ended filter state",()=>assert.equal(S.status({...fresh().record,endedAt:at}),"ended"));
test("first and repeated hit plus outside",()=>{let s=fresh().summary;s=S.applyPlay(s,provisional,1,at);s=S.applyPlay(s,provisional,1,at);s=S.applyPlay(s,provisional,null,at);assert.deepEqual(S.counts(s),{total:2,achieved:1,remaining:1,plays:3,rate:.5});assert.equal(s.appearances["1"],2);});
test("all achieved and first completed timestamp",()=>{let s=S.applyPlay(fresh().summary,provisional,1,at);s=S.applyPlay(s,provisional,2,at);assert.equal(s.firstCompletedAt,at);assert.equal(S.status({...fresh().record,counts:S.counts(s)}),"complete");});
test("clear achievement preserves appearances",()=>{let s=S.applyPlay(fresh().summary,provisional,1,at);s=S.clearMark(s,1);assert.equal(S.counts(s).achieved,0);assert.equal(s.plays,1);assert.equal(s.appearances["1"],1);});
test("non-target play must be recorded as outside",()=>assert.throws(()=>S.applyPlay(fresh().summary,provisional,3,at)));
test("stale revision rejected",()=>assert.throws(()=>S.revise(fresh().record,"stale")));
test("search normalization, favorite, sorting",()=>{const a=fresh("x","イベントＡ").record,b={...fresh("y","イベントB").record,favorite:true,counts:{...fresh().record.counts,rate:.5}};assert.deepEqual(S.ordered([a,b],{query:"イベントa"}).map(r=>r.id),["x"]);assert.deepEqual(S.ordered([a,b],{favoriteOnly:true}).map(r=>r.id),["y"]);assert.equal(S.ordered([a,b],{sort:"rate"})[0].id,"y");});
test("most recent ignores manually ended records",()=>{const a=fresh("a").record,b={...fresh("b").record,lastOpenedAt:"2026-12-19",endedAt:at};assert.equal(S.mostRecent([a,b]).id,"a");});
test("large tentative pool",()=>assert.equal(S.snapshot(Array.from({length:748},(_,i)=>row(i+1,{isCheerfulEligible:i<7?false:null})),"provisional",at).length,741));

const ev=(seq,kind,musicId=null,extra={})=>({id:"event-"+seq,seq,kind,musicId,at:new Date(Date.parse(at)+seq*1000).toISOString(),...extra});
const plays=[ev(1,"play",1),ev(2,"play",1),ev(3,"play",2),ev(4,"play")];
test("replay A twice B once outside",()=>{const v=S.replay(provisional,plays);assert.deepEqual(S.counts(v),{total:2,achieved:2,remaining:0,plays:4,rate:1});assert.equal(v.appearances["1"],2);assert.equal(v.appearances["2"],1);assert.equal(v.undoHead.id,"event-4");});
test("cancel outside only changes total",()=>{const v=S.replay(provisional,[...plays,ev(5,"cancel",null,{refEventId:"event-4"})]);assert.equal(v.plays,3);assert.equal(S.counts(v).achieved,2);assert.equal(v.undoHead.id,"event-3");});
test("cancel second appearance preserves first timestamp",()=>{const v=S.replay(provisional,[...plays.slice(0,2),ev(3,"cancel",null,{refEventId:"event-2"})]);assert.equal(v.plays,1);assert.equal(v.appearances["1"],1);assert.equal(v.marks["1"],plays[0].at);});
test("cancel first achievement removes all associated counts",()=>{const v=S.replay(provisional,[plays[0],ev(2,"cancel",null,{refEventId:"event-1"})]);assert.equal(v.plays,0);assert.equal(S.counts(v).achieved,0);assert.equal(v.undoHead,null);});
test("clear mark preserves count then undo restores original date",()=>{const clear=ev(2,"clearMark",1);const v=S.replay(provisional,[plays[0],clear]);assert.equal(v.plays,1);assert.equal(S.counts(v).achieved,0);const w=S.replay(provisional,[plays[0],clear,ev(3,"cancel",null,{refEventId:clear.id})]);assert.equal(w.marks["1"],plays[0].at);});
test("clear then replay establishes new achievement date",()=>{const v=S.replay(provisional,[plays[0],ev(2,"clearMark",1),ev(3,"play",1)]);assert.equal(v.plays,2);assert.equal(v.marks["1"],ev(3,"play",1).at);});
test("cancel completion recalculates first completion",()=>{const v=S.replay(provisional,[plays[0],ev(2,"play",2),ev(3,"cancel",null,{refEventId:"event-2"})]);assert.equal(v.firstCompletedAt,null);});
test("bad and duplicate cancel rejected",()=>{assert.throws(()=>S.replay(provisional,[ev(1,"cancel",null,{refEventId:"absent"})]));assert.throws(()=>S.replay(provisional,[plays[0],ev(2,"cancel",null,{refEventId:"event-1"}),ev(3,"cancel",null,{refEventId:"event-1"})]));});
test("recent registration capped at eight, lifecycle not undoable",()=>{const e=Array.from({length:12},(_,i)=>ev(i+1,"play",1));const v=S.replay(provisional,[...e,ev(13,"finish"),ev(14,"resume")]);assert.equal(v.recent.length,8);assert.equal(v.undoHead.id,"event-12");});
test("JST today counts current achievement, not repeat play",()=>{const s=S.blank(provisional);s.marks={"1":"2026-12-18T14:59:59Z","2":"2026-12-18T15:00:00Z"};assert.equal(S.todayCount(s,"2026-12-18T15:01:00Z"),1);});
test("elapsed freezes on manual finish",()=>{assert.equal(S.elapsed({startedAt:at,endedAt:ev(10,"finish").at},"2026-12-20T00:00:00Z"),10);assert.equal(S.elapsed({startedAt:at},"2026-12-17T00:00:00Z"),0);});
test("zero target rate is finite",()=>assert.deepEqual(S.counts(S.blank([])),{total:0,achieved:0,remaining:0,plays:0,rate:0}));
const pool=S.snapshot([
    row(11,{title:"ＡＢＣ",reading:"エービーシー",lyricist:"作詞家甲",composer:"ボカロＰ",unit:"Leo/need",isOriginal:true,publishedDate:"2023-04-01"}),
    row(12,{title:"あいう",reading:"あいう",unit:"Vivid BAD SQUAD",publishedDate:"2021-01-01"}),
    row(13,{title:"かきく",reading:"かきく",unit:"Leo/need",publishedDate:"2022-01-01"})
],"provisional",at);
const marked=S.replay(pool,[ev(1,"play",11),ev(2,"play",13)]);
const ids=(p)=>S.filterTargets(pool,marked,p).map(x=>x.id);
test("search normalized fullwidth, reading kana, writers and multiword",()=>{assert.deepEqual(ids({query:"abc"}),[11]);assert.deepEqual(ids({query:"えーびーしー"}),[11]);assert.deepEqual(ids({query:"作詞家甲 ボカロp"}),[11]);assert.deepEqual(ids({query:"abc なし"}),[]);});
test("unit type year filters combine, achievement filter independent",()=>{assert.deepEqual(ids({unit:"Leo/need",type:"original",year:"2023",achievement:"achieved"}),[11]);assert.deepEqual(ids({achievement:"unachieved"}),[12]);assert.deepEqual(ids({type:"cover"}),[12,13]);});
test("sort date reading unit and attained newest",()=>{assert.deepEqual(ids({order:"date"}),[12,13,11]);assert.deepEqual(ids({order:"reading"}),[12,11,13]);assert.deepEqual(ids({order:"unit"}),[11,13,12]);assert.deepEqual(ids({order:"achievement"}),[13,11,12]);});
test("unachieved priority overrides sort and excludes removed targets",()=>{assert.equal(ids({order:"achievement",unplayedFirst:true})[0],12);assert(!S.filterTargets([...pool,{...pool[0],id:19,removedAt:at}],marked).some(x=>x.id===19));});
test("preferences validated and search history bounded/deduplicated",()=>{let p=S.playPreferences({order:"bad",view:"list",year:"nope",locked:true});assert.equal(p.order,"date");assert.equal(p.year,"all");assert.equal(p.view,"list");assert(p.locked);for(let i=0;i<25;i++)p=S.rememberSearch(p,"検索"+i);p=S.rememberSearch(p,"検索２４");assert.equal(p.searchHistory.length,20);assert.equal(p.searchHistory[0],"検索２４");assert.equal(p.searchHistory.filter(x=>x==="検索24").length,0);});
test("replay ten thousand plays for 741 targets",()=>{const t=S.snapshot(Array.from({length:741},(_,i)=>row(i+1)),"provisional",at),es=Array.from({length:10000},(_,i)=>ev(i+1,"play",i%741+1));const v=S.replay(t,es);assert.equal(v.plays,10000);assert.equal(S.counts(v).achieved,741);assert.equal(v.recent.length,8);});
const A=ChallengeAnalysis;
const bundleFrom=(targets,events,endedAt=null)=>{const summary=S.replay(targets,events);return {targets,events,summary,record:{startedAt:at,endedAt,counts:S.counts(summary)}};};
test("milestones awarded once with percent, count, unit, year and full IDs",()=>{
    const t=S.snapshot(Array.from({length:100},(_,i)=>row(i+1)),"provisional",at);
    const e=Array.from({length:100},(_,i)=>ev(i+1,"play",i+1));
    const s=S.replay(t,[...e,ev(101,"play",1)]);
    assert.equal(Object.keys(s.badges).length,14);assert(s.badges["percent:10"]);assert(s.badges["count:100"]);assert(s.badges["unit:Leo/need"]);assert(s.badges["year:2020"]);assert(s.badges.full);
    assert.equal(s.badges["percent:10"].at,e[9].at);assert.equal(s.badges.full.at,e[99].at);
});
test("next badge uses integer thresholds, skips already earned",()=>{
    const next=S.nextMilestone(S.blank(pool));assert.equal(next.count,1);
    const s=S.replay(pool,[ev(1,"play",11)]);assert.equal(S.nextMilestone(s).count,1);
});
test("reset achievements separately, retain plays badges and first completion",()=>{
    const e=[...plays,ev(5,"resetMarks")],s=S.replay(provisional,e);
    assert.equal(S.counts(s).achieved,0);assert.equal(s.plays,4);assert.equal(s.appearances["1"],2);
    assert(s.badges.full);assert.equal(s.firstCompletedAt,plays[2].at);assert.equal(s.undoHead,null);
    const next=S.replay(provisional,[...e,ev(6,"play",1)]);assert.equal(next.marks["1"],ev(6,"play",1).at);assert.equal(next.appearances["1"],3);
});
test("reset counts separately, preserve achievements and award time",()=>{
    const s=S.replay(provisional,[...plays,ev(5,"resetCounts")]);assert.equal(S.counts(s).achieved,2);assert.equal(s.plays,0);assert.deepEqual(s.appearances,{});assert.equal(s.recent.length,0);assert.equal(s.countsResetSeq,5);assert(s.badges.full);
});
test("individual correction of first repeated play recalculates timestamp",()=>{
    const s=S.replay(provisional,[...plays,ev(5,"deletePlay",null,{refEventId:"event-1"})]);
    assert.equal(s.plays,3);assert.equal(s.appearances["1"],1);assert.equal(s.marks["1"],plays[1].at);
    assert(s.badges.full);assert.throws(()=>S.replay(provisional,[ev(1,"clearMark",1),ev(2,"deletePlay",null,{refEventId:"event-1"})]));
});
test("correction removes erroneous badges and preserves valid thresholds",()=>{
    const s=S.replay(provisional,[...plays,ev(5,"deletePlay",null,{refEventId:"event-3"})]);
    assert(!s.badges.full);assert(!s.badges["percent:100"]);assert(s.badges["percent:50"]);assert.equal(s.firstCompletedAt,null);
});
const third=S.snapshot([row(6)],"provisional",at)[0];
const addEvent=ev(3,"catalog",null,{addIds:[6],removeIds:[1],newIds:[6]});
const changed=[{...provisional[0],removedAt:addEvent.at},provisional[1],{...third,addedAt:addEvent.at}];
const prefix=[ev(1,"play",1),ev(2,"play",2)];
test("catalog plan finds new, removed, and reactivated IDs",()=>{
    const diff=S.catalogPlan(provisional,[row(1,{isCheerfulEligible:false}),row(2),row(6)],"provisional",at);
    assert.deepEqual(diff.add.map(x=>x.id),[6]);assert.deepEqual(diff.remove.map(x=>x.id),[1]);
    const back=S.catalogPlan(changed,[row(1),row(2),row(6)],"provisional",at);assert.deepEqual(back.add.map(x=>x.id),[1]);
});
test("catalog update retains historical song, appearances and badges",()=>{
    const s=S.replay(changed,[...prefix,addEvent]);assert.equal(S.counts(s).total,2);assert.equal(S.counts(s).achieved,1);assert.equal(s.archivedMarks["1"],prefix[0].at);assert.equal(s.appearances["1"],1);assert(s.badges.full);assert.equal(s.undoHead,null);
    assert.throws(()=>S.applyPlay(s,changed,1,at));
});
test("re-add restores historical mark without counting another play",()=>{
    const restored=changed.map(t=>t.id===1?{...t,removedAt:null}:t);
    const s=S.replay(restored,[...prefix,addEvent,ev(4,"catalog",null,{addIds:[1],removeIds:[],newIds:[]})]);
    assert.equal(S.counts(s).total,3);assert.equal(S.counts(s).achieved,2);assert.equal(s.plays,2);assert.equal(s.marks["1"],prefix[0].at);assert(!s.archivedMarks["1"]);
});
test("correct historical removed song without losing remaining achievements",()=>{
    const s=S.replay(changed,[...prefix,addEvent,ev(4,"deletePlay",null,{refEventId:"event-1"})]);
    assert(!s.archivedMarks["1"]);assert(!s.appearances["1"]);assert.equal(s.plays,1);assert.equal(S.counts(s).achieved,1);
});
test("malformed or inconsistent catalog replay rejected",()=>{
    assert.throws(()=>S.replay(provisional,[...prefix,addEvent]));
    assert.throws(()=>S.replay(changed,[...prefix,{...addEvent,removeIds:[1,1]}]));
    assert.throws(()=>S.replay(changed,[...prefix,addEvent,ev(4,"catalog",null,{addIds:[6],removeIds:[],newIds:[]})]));
});
test("statistics groups, archived appearances, outside count",()=>{
    const b=bundleFrom(changed,[...prefix,addEvent,ev(4,"play"),ev(5,"play",6)],ev(6,"finish").at);
    const s=A.summarize(b);assert.equal(s.units.reduce((n,g)=>n+g.total,0),2);assert.equal(s.years.reduce((n,g)=>n+g.achieved,0),2);assert.equal(s.targetHits,3);assert.equal(s.outside,1);assert.equal(s.hitRate,.75);assert(s.ranking.find(x=>x.id===1).removed);assert.equal(s.removed[0].appeared,1);
});
test("daily history distinguishes reset and current achievement date",()=>{
    const e=[ev(1,"play",1,{at:"2026-12-18T14:59:59Z"}),ev(2,"play",1,{at:"2026-12-18T15:00:00Z"}),ev(3,"play",2,{at:"2026-12-18T15:00:01Z"}),ev(4,"resetMarks",null,{at:"2026-12-19T15:00:00Z"}),ev(5,"play",1,{at:"2026-12-19T15:00:01Z"})];
    const d=A.summarize(bundleFrom(provisional,e,"2026-12-19T15:01:00Z")).days;
    assert.deepEqual(d.map(x=>[x.day,x.newCount,x.currentCount,x.achieved]),[["2026-12-18",1,0,1],["2026-12-19",1,0,2],["2026-12-20",1,1,1]]);
});
test("history includes canceled, reset and achievement filters",()=>{
    const b=bundleFrom(provisional,[...plays,ev(5,"deletePlay",null,{refEventId:"event-2"}),ev(6,"resetCounts"),ev(7,"play",1)]);
    assert.equal(A.history(b,{filter:"canceled"}).length,1);assert.equal(A.history(b,{filter:"effective"}).length,1);assert.equal(A.history(b,{filter:"achievements"}).length,2);assert.equal(A.history(b,{query:"曲1",filter:"plays"}).length,3);
});
test("comparison separates total rates and common target rates",()=>{
    const a=bundleFrom(provisional,prefix),b=bundleFrom(changed,[...prefix,addEvent,ev(4,"play",6)]);
    const c=A.compare(a,b);assert.deepEqual(c.common,{total:1,a:1,b:1,rateA:1,rateB:1});assert.equal(c.plays.find(x=>x.id===6).difference,-1);
});
test("large analysis and history 10k events for 741 tracks",()=>{
    const t=S.snapshot(Array.from({length:741},(_,i)=>row(i+1)),"provisional",at),e=Array.from({length:10000},(_,i)=>ev(i+1,"play",i%741+1));
    const b=bundleFrom(t,e,ev(10001,"finish").at);assert.equal(A.summarize(b).targetHits,10000);assert.equal(A.history(b,{filter:"achievements"}).length,741);
});
console.log("Challenge domain tests passed:",n);
