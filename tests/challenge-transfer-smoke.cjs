"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
global.window=global;
for(const f of ["music.js","challenge-state.js","challenge-analysis.js","challenge-image.js","challenge-transfer.js"])vm.runInThisContext(fs.readFileSync(path.join(__dirname,"..",f),"utf8"),{filename:f});
const S=ChallengeState,T=ChallengeTransfer,I=ChallengeImage,at="2026-12-19T01:00:00.000Z";
const rows=Array.from({length:741},(_,i)=>({id:i+1,title:"架空曲"+(i+1),reading:"かくうきょく",unit:MusicData.UNITS[i%7].name,lyricist:"検証",composer:"検証",isOriginal:i%2===0,publishedDate:"2020-09-30",jacket:"fixture_"+i,isAvailable:true,isCheerfulEligible:null}));
const targets=S.snapshot(rows,"provisional",at);
const b=S.newRecord({id:"fixture",name:"テスト",targets,mode:"provisional",at,metadata:{updatedAt:"2026-12-19T00:00:00+09:00"}});
b.events=[1,1,2,null].map((musicId,i)=>({id:"e"+i,challengeId:b.record.id,seq:i+1,at,kind:"play",musicId}));
b.summary=S.replay(targets,b.events);b.record={...b.record,nextSeq:5,counts:S.counts(b.summary)};
let n=0;async function test(label,fn){await fn();console.log("PASS "+label);n++;}
(async()=>{
  await test("seven image types, split 741 rows and 1600px outputs",()=>{assert.equal(Object.keys(I.TYPES).length,7);assert.equal(I.layout(b,{type:"all"}).pages,16);assert.equal(I.layout(b,{type:"all",ratio:"portrait"}).pages,12);assert.equal(I.layout(b,{type:"achieved"}).items.length,2);assert.equal(I.layout(b,{type:"remaining"}).items.length,739);assert.equal(I.layout(b,{type:"ranking"}).items[0].id,1);});
  await test("image settings normalize theme, color, toggles",()=>{const p=I.settings({theme:"custom",color:"#123456",flags:{title:false},type:"all",title:"a".repeat(100)});assert.equal(I.color(p),"#123456");assert.equal(p.flags.title,false);assert.equal(p.flags.site,true);assert.equal(p.title.length,80);assert.equal(I.settings({theme:"bad",color:"url()"}).theme,"mint");});
  await test("backup version, snapshots, exact events metadata and count",()=>{const [r]=T.unpack(JSON.parse(JSON.stringify(T.pack([b]))));assert.deepEqual(r.events,b.events);assert.deepEqual(r.summary,b.summary);assert.equal(r.record.sourceMetadata.updatedAt,b.record.sourceMetadata.updatedAt);assert.deepEqual(r.targets,b.targets);});
  await test("backup rejects bad version, target duplicate, path, event ID, count",()=>{for(const mutate of [p=>p.version=2,p=>p.records[0].targets.push(p.records[0].targets[0]),p=>p.records[0].targets[0].jacket="../x",p=>p.records[0].events[1].id=p.records[0].events[0].id,p=>p.records[0].record.counts.achieved=999]){const p=structuredClone(T.pack([b]));mutate(p);assert.throws(()=>T.unpack(p));}});
  await test("typical 741-song PC1 code and URL restore",async()=>{const code=await T.encode(T.payload(b,rows));assert(code.length<8000);const restored=T.fromPayload(await T.decode("https://example.com/proseka-bingo/challenge-share.html#"+code),rows);assert.deepEqual(restored.record.counts,b.record.counts);assert.deepEqual(restored.summary.marks,b.summary.marks);assert.deepEqual(restored.summary.appearances,b.summary.appearances);assert.equal(restored.events[0].kind,"checkpoint");assert.equal(restored.summary.undoHead,null);});
  await test("missing and updated catalog row uses fallback if changed at export",async()=>{const old=rows.slice(1);const p=T.payload(b,old);const restored=T.fromPayload(await T.decode(await T.encode(p)),old);assert.equal(restored.targets[0].title,b.targets[0].title);assert.throws(()=>T.fromPayload(T.payload(b,rows),old));});
  await test("invalid compressed and oversized share, invalid count and duplicate row",async()=>{await assert.rejects(T.decode("PC1.zabc"));await assert.rejects(T.decode("PC1.j"+"a".repeat(180000)));for(const mutate of [p=>p.checkpoint.plays=1,p=>p.rows.push(p.rows[0]),p=>p.checkpoint.marks["9999"]=at,p=>p.checkpoint.badges["__proto__"]={key:"__proto__",at}]){const p=structuredClone(T.payload(b,rows));mutate(p);if(Object.hasOwn(p.checkpoint.badges,"__proto__")||Object.getPrototypeOf(p.checkpoint.badges)!==Object.prototype){Object.defineProperty(p.checkpoint.badges,"__proto__",{value:{key:"__proto__",at},enumerable:true});}assert.throws(()=>T.fromPayload(p,rows));}});
  await test("shared progress statistics do not fabricate original play history",()=>{const restored=T.fromPayload(T.payload(b,rows),rows);const stats=ChallengeAnalysis.summarize(restored);assert.equal(stats.days[0].achieved,2);assert.equal(stats.targetHits,3);const hist=ChallengeAnalysis.history(restored);assert.equal(hist.length,1);assert.equal(hist[0].canDelete,false);});
  await test("750-song and 10,000-event exact backup and snapshot round trip",async()=>{
    const catalog=Array.from({length:750},(_,i)=>({...rows[i%rows.length],id:i+1,title:"負荷試験曲"+(i+1),jacket:"fixture_"+(i+1)}));
    const large=S.newRecord({id:"stress",name:"負荷試験",targets:S.snapshot(catalog,"provisional",at),mode:"provisional",at});
    large.events=Array.from({length:10000},(_,i)=>({id:"stress-"+i,challengeId:large.record.id,seq:i+1,at:new Date(Date.parse(at)+1000*i).toISOString(),kind:"play",musicId:i%750+1}));
    large.summary=S.replay(large.targets,large.events);
    large.record={...large.record,updatedAt:large.events.at(-1).at,nextSeq:10001,firstCompletedAt:large.summary.firstCompletedAt,counts:S.counts(large.summary)};
    const [full]=T.unpack(JSON.parse(JSON.stringify(T.pack([large]))));
    assert.equal(full.events.length,10000);assert.deepEqual(full.summary,large.summary);
    const code=await T.encode(T.payload(large,catalog));
    assert(code.length<=T.MAX_CODE);
    const view=T.fromPayload(await T.decode(code),catalog);
    assert.equal(view.summary.plays,10000);assert.equal(view.record.counts.achieved,750);assert.deepEqual(view.summary.appearances,large.summary.appearances);
  });
  console.log("Challenge transfer tests passed:",n);
})().catch(e=>{console.error(e);process.exitCode=1;});
