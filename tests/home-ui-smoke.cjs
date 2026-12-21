/*
 * Offline, dependency-free DOM contract test.
 * Runs the actual home and common scripts in a minimal DOM test double;
 * not a visual rendering/browser test.
 */
"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
const root=path.resolve(__dirname,".."),read=f=>fs.readFileSync(path.join(root,f),"utf8");
const now="2026-12-21T10:00:00.000Z";
const earlier="2026-12-20T10:00:00.000Z",later="2026-12-22T10:00:00.000Z";
class Elem{
    constructor(tag="div",id=""){this.tagName=tag.toUpperCase();this.id=id;this.children=[];this.attrs=new Map();this.handlers={};this.className="";this.hidden=false;this.disabled=false;this.value="";this.textContent="";this.dataset={};this.onclick=null;this.classList={add:x=>{this.className+=" "+x;}};}
    addEventListener(type,fn){(this.handlers[type]??=[]).push(fn);}
    dispatch(type,event={}){for(const fn of this.handlers[type]||[])fn(event);}
    append(...els){for(const el of els){el.parent=this;this.children.push(el);}}
    prepend(...els){for(const el of els){el.parent=this;}this.children.unshift(...els);}
    insertBefore(el,before){if(!before){this.append(el);return;}el.parent=this;this.children.splice(this.children.indexOf(before),0,el);}
    remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);}
    removeAttribute(key){this.attrs.delete(key);if(key==="href")delete this.href;}
    setAttribute(key,value){this.attrs.set(key,String(value));}
    getAttribute(key){return this.attrs.get(key)??null;}
    hasAttribute(key){return this.attrs.has(key);}
    scrollIntoView(){}
    querySelector(sel){return sel==="label,select"?this.children.find(x=>["LABEL","SELECT"].includes(x.tagName))||null:null;}
}
function storage(){
    const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};
}
function docFixture(){
    const body=new Elem("body"),header=new Elem("header"),main=new Elem("main"),theme=new Elem("select"),logo=new Elem("a"),oldNav=new Elem("nav");
    header.className="site-header";logo.className="site-logo";oldNav.className="mobile-nav";main.id="main-existing";
    header.append(logo,theme);body.append(header,main,oldNav);
    let footer=null;
    const nodes=new Map([...read("index.html").matchAll(/\bid="([\w-]+)"/g)].map(m=>[m[1],new Elem("div",m[1])]));
    const all=()=>{let arr=[];const loop=e=>{arr.push(e);e.children.forEach(loop);};loop(body);return arr;};
    return {body,header,main,theme,logo,oldNav,nodes,readyState:"loading",documentElement:{dataset:{}},addEventListener(){},createElement:t=>new Elem(t),getElementById:id=>nodes.get(id),
        querySelector(sel){if(sel==="main")return main;if(sel==="[data-theme-select]")return theme;
            if(sel==="body > footer")return null;if(sel===".support-footer")return footer;
            if(sel.startsWith("."))return all().find(x=>x.className.split(/\s+/).includes(sel.slice(1)))||null;
            return null;},
        querySelectorAll(sel){if(sel.startsWith("."))return all().filter(x=>x.className.split(/\s+/).includes(sel.slice(1)));return [];},
        support(f){footer=f;main.append(f);}
    };
}
function context(page="index.html"){
    const document=docFixture(),handlers={},mem=storage();
    const c={document,localStorage:storage(),sessionStorage:mem,location:{href:"https://example.test/proseka-bingo/"+page,pathname:"/proseka-bingo/"+page,search:"",hash:""},
        URL,URLSearchParams,TextEncoder,TextDecoder,btoa,atob,structuredClone,
        console:{log(){},error(){}},fetch:async()=>({ok:true,json:async()=>({updatedAt:now})}),
        addEventListener:(type,fn)=>(handlers[type]??=[]).push(fn),
        matchMedia:()=>({matches:false,addEventListener(){}}),
        BingoConfig:{eligibility:"provisional"},
        MusicData:{load:async()=>[{id:1,isAvailable:true,isCheerfulEligible:null}],filter:rows=>rows,eligibilityMode:()=>"provisional"},
        BingoStorage:{KEY:"prosekaBingoV1:workspace",LIMIT:50,getCards:()=>[],usedSlots:()=>0},
        Session:{getDrafts:()=>[],validBoard:c=>c.size===3&&Array.isArray(c.cells)&&c.cells.length===9},
        ChallengeState:{mostRecent:rows=>rows.filter(r=>!r.endedAt)[0]||null},
        ChallengeStorage:{list:async()=>[]},MusicSelectionStorage:{list:async()=>[]}
    };
    c.window=c;vm.createContext(c);
    c.run=f=>vm.runInContext(read(f),c,{filename:f});
    c.emit=(type,e={})=>{for(const fn of handlers[type]||[])fn(e);};
    c.$=id=>document.getElementById(id);
    c.submit=input=>{c.location.href="https://example.test/proseka-bingo/index.html";c.$("share-input").value=input;c.$("share-form").dispatch("submit",{preventDefault(){}});return c.location.href;};
    return c;
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const card=(id,updatedAt=now,done=false)=>({id,name:"カード"+id,createdAt:earlier,updatedAt,size:3,cells:[1,2,3,4,"FREE",5,6,7,8],attempt:{marked:done?[1,2,3,4,5,6,7,8]:[1],completedAt:done?now:null}});
const draft=(id,updatedAt=earlier)=>({id,name:"下書き"+id,createdAt:earlier,updatedAt,size:3,cells:[1,null,null,null,"FREE",null,null,null,null]});
const challenge=(id,ended=false)=>({id,name:"挑戦"+id,createdAt:earlier,updatedAt:now,endedAt:ended?now:null,counts:{achieved:3,total:10,rate:.3}});
const selection=(id,status,editing=false,updatedAt=now)=>({id,name:"選曲"+id,status,editing,createdAt:earlier,updatedAt,goalCount:9,counts:{selected:4}});
let n=0;
async function test(label,fn){await fn();console.log("PASS "+label);n++;}
(async()=>{
await test("home shows three independent empty states and catalog count",async()=>{const c=context();c.run("share.js");c.run("index.js");c.run("challenge-home.js");c.run("selection-home.js");await flush();assert.match(c.$("saved-count").textContent,/0 \/ 50/);assert(c.$("resume").disabled);assert.match(c.$("challenge-home-count").textContent,/0 \/ 50/);assert(c.$("challenge-home-resume").hidden);assert.match(c.$("selection-home-count").textContent,/0 \/ 50/);assert(c.$("selection-home-resume").hidden);assert.equal(c.$("music-count").textContent,"1曲");assert.match(c.$("updated").textContent,/JST/);});
await test("bingo prefers active over newer completed and selects latest active draft",()=>{const c=context();c.BingoStorage.getCards=()=>[card("playing",earlier),card("complete",later,true)];c.Session.getDrafts=()=>[draft("draft",now)];c.BingoStorage.usedSlots=()=>3;c.run("index.js");assert.match(c.$("saved-count").textContent,/3 \/ 50/);assert.match(c.$("resume-label").textContent,/draft/);c.$("resume").onclick();assert.equal(c.location.href,"create.html?id=draft");});
await test("bingo completed-only fallback and focus/storage refresh",()=>{const c=context();let rows=[card("complete",now,true)];c.BingoStorage.getCards=()=>rows;c.BingoStorage.usedSlots=()=>rows.length;c.run("index.js");assert.equal(c.$("resume").textContent,"カードを見る");c.$("resume").onclick();assert.equal(c.location.href,"play.html?id=complete");rows=[card("next")];c.emit("storage",{key:c.BingoStorage.KEY});assert.equal(c.$("resume").textContent,"続きから");c.$("resume").onclick();assert.equal(c.location.href,"play.html?id=next");rows=[];c.emit("pageshow");assert(c.$("resume").disabled);assert.equal(c.$("resume").onclick,null);});
await test("challenge total, active count, progress and fallback ended record",async()=>{const c=context();let rows=[challenge("a"),challenge("b",true)];c.ChallengeStorage.list=async()=>rows;c.run("challenge-home.js");await flush();assert.match(c.$("challenge-home-count").textContent,/2 \/ 50件（未終了 1件）/);assert.equal(c.$("challenge-home-resume").href,"challenge-play.html?id=a");assert.equal(c.$("challenge-home-bar").value,3);rows=[challenge("b",true)];c.emit("focus");await flush();assert.equal(c.$("challenge-home-resume").textContent,"記録を見る");assert.match(c.$("challenge-home-progress").textContent,/終了済み/);});
await test("selection resumes draft and published edit, otherwise result",async()=>{const c=context();let rows=[selection("draft","draft",false,earlier),selection("done","completed",false,later)];c.MusicSelectionStorage.list=async()=>rows;c.run("selection-home.js");await flush();assert.equal(c.$("selection-home-resume").href,"selection-edit.html?id=draft");assert.match(c.$("selection-home-progress").textContent,/4 \/ 9曲/);rows=[selection("edit","completed",true)];c.emit("selection-data-changed");await flush();assert.equal(c.$("selection-home-resume").href,"selection-edit.html?id=edit");assert.match(c.$("selection-home-progress").textContent,/再編集中/);rows=[selection("done","completed")];c.emit("focus");await flush();assert.equal(c.$("selection-home-resume").href,"selection-result.html?id=done");assert.equal(c.$("selection-home-resume").textContent,"結果を見る");});
await test("obsolete asynchronous reads cannot overwrite newer card status",async()=>{const c=context();const resolvers=[];c.MusicSelectionStorage.list=()=>new Promise(r=>resolvers.push(r));c.run("selection-home.js");c.emit("focus");resolvers[1]([selection("new","draft")]);await flush();resolvers[0]([selection("old","draft")]);await flush();assert.equal(c.$("selection-home-resume").href,"selection-edit.html?id=new");});
await test("failed selection storage leaves bingo and challenge usable",async()=>{const c=context();c.MusicSelectionStorage.list=async()=>{throw Error("quota");};c.BingoStorage.getCards=()=>[card("ok")];c.ChallengeStorage.list=async()=>[challenge("ok")];c.run("index.js");c.run("challenge-home.js");c.run("selection-home.js");await flush();assert.match(c.$("selection-home-count").textContent,/読み込めません/);assert(!c.$("resume").disabled);assert(!c.$("challenge-home-resume").hidden);});
await test("bingo storage and catalog errors do not block other modes or share",async()=>{const c=context();c.BingoStorage.getCards=()=>{throw Error("invalid storage");};c.MusicData.load=async()=>{throw Error("offline");};c.ChallengeStorage.list=async()=>[challenge("ok")];c.MusicSelectionStorage.list=async()=>[selection("ok","draft")];c.run("index.js");c.run("challenge-home.js");c.run("selection-home.js");await flush();assert(c.$("resume").disabled);assert.match(c.$("music-status").textContent,/読み込めません/);assert(!c.$("selection-home-resume").hidden);assert(!c.$("challenge-home-resume").hidden);assert.equal(c.submit("PS1.jYWJj"),"selection-share.html#PS1.jYWJj");});
await test("removed or inaccessible records clear stale resume href",async()=>{const c=context();let fail=false;c.MusicSelectionStorage.list=async()=>{if(fail)throw Error("gone");return [selection("x","draft")];};c.ChallengeStorage.list=async()=>fail?[]:[challenge("y")];c.run("selection-home.js");c.run("challenge-home.js");await flush();fail=true;c.emit("pageshow");await flush();assert(c.$("selection-home-resume").hidden);assert.equal(c.$("selection-home-resume").href,undefined);assert(c.$("challenge-home-resume").hidden);assert.equal(c.$("challenge-home-resume").href,undefined);});
await test("PB1 raw and shared URL route using existing actual encoder/decoder",()=>{const c=context();c.run("share.js");c.run("index.js");const code=c.BingoShare.encode(c.BingoShare.payload(card("test"),false));for(const input of [code,"https://other.test/old/share.html#"+code]){const url=c.submit(input);assert.match(url,/^https:\/\/example\.test\/proseka-bingo\/share\.html#PB1\./);assert.equal(c.BingoShare.decode(url).name,"カードtest");}});
await test("PC1 and PS1 raw and URL routes are always local",()=>{const c=context();c.run("index.js");for(const [code,page] of [["PC1.zYWJj","challenge-share.html"],["PS1.jYWJj","selection-share.html"]])for(const input of [code,"https://elsewhere.test/old/"+page+"#"+code])assert.equal(c.submit(input),page+"#"+code);});
await test("long PC1 and PS1 use separate one-shot session keys",()=>{const c=context();c.run("index.js");const ps="PS1.j"+"a".repeat(9000),pc="PC1.z"+"b".repeat(9000);assert.equal(c.submit(ps),"selection-share.html?incoming=1");assert.equal(c.sessionStorage.getItem("prosekaSelectionIncomingV1"),ps);assert.equal(c.submit(pc),"challenge-share.html?incoming=1");assert.equal(c.sessionStorage.getItem("prosekaChallengeIncomingV1"),pc);assert.equal(c.sessionStorage.getItem("prosekaSelectionIncomingV1"),ps);});
await test("invalid, mismatched, oversized and external links never navigate",()=>{const c=context();c.run("index.js");for(const input of ["", "https://else.test/", "javascript:alert(1)", "ftp://else.test/share.html#PB1.abcd","https://else.test/challenge-share.html#PS1.jaa","https://user:pw@else.test/selection-share.html#PS1.jaa","PS1.xx invalid","PC1.z"+"a".repeat(180000),"PS1.j"+"a".repeat(500000)]){assert.equal(c.submit(input),"https://example.test/proseka-bingo/index.html");assert(!c.$("notice").hidden);}});
await test("storage refusal on long share reports error and stays on home",()=>{const c=context();c.sessionStorage.setItem=()=>{throw Error("blocked");};c.run("index.js");assert.equal(c.submit("PC1.j"+"a".repeat(9000)),"https://example.test/proseka-bingo/index.html");assert.match(c.$("notice").textContent,/直接入力/);assert.equal(c.submit("PS1.z"+"a".repeat(9000)),"https://example.test/proseka-bingo/index.html");assert.match(c.$("notice").textContent,/直接入力/);});
await test("common nav rewrites old nav and exactly four same-site links on every page",()=>{const pages=fs.readdirSync(root).filter(f=>f.endsWith(".html"));for(const page of pages){const c=context(page);c.run("common.js");c.setupMobileNav();const all=c.document.querySelectorAll(".mobile-nav");assert.equal(all.length,1,page);const nav=all[0];assert.deepEqual(nav.children.map(e=>e.textContent),["ホーム","ビンゴ","全曲挑戦","推し曲"]);assert.deepEqual(nav.children.map(e=>e.href),["index.html","history.html","challenge.html","selection.html"]);const active=nav.children.filter(e=>e.getAttribute("aria-current"));assert.equal(active.length,1,page);const group=page.startsWith("selection")?3:page.startsWith("challenge")?2:["play.html","create.html","history.html","result.html","share.html"].includes(page)?1:0;assert.equal(active[0],nav.children[group],page);assert.equal(c.document.querySelector(".skip-link").href,"#main-existing");c.setupMobileNav();assert.equal(c.document.querySelectorAll(".mobile-nav").length,1);assert.equal(c.document.querySelectorAll(".skip-link").length,1);}});
await test("home directory URL gets correct active nav; support footer preserved",()=>{const c=context("");c.run("common.js");c.setupMobileNav();assert.equal(c.document.querySelector(".mobile-nav").children[0].getAttribute("aria-current"),"page");const footer=new Elem("footer");footer.className="support-footer";footer.textContent="既存サポート";c.document.support(footer);c.setupCommonFooter();assert.match(footer.className,/site-footer/);assert.equal(footer.textContent,"既存サポート");assert(footer.children.some(e=>e.textContent.includes("関係ありません")));});
await test("theme uses the existing storage key and reloads on cached-page return",()=>{const c=context();c.localStorage.setItem("prosekaBingoV1:theme","dark");c.run("common.js");c.setupTheme();assert.equal(c.document.documentElement.dataset.theme,"dark");c.localStorage.setItem("prosekaBingoV1:theme","light");c.emit("pageshow");assert.equal(c.document.documentElement.dataset.theme,"light");c.document.theme.value="system";c.document.theme.dispatch("change");assert.equal(c.localStorage.getItem("prosekaBingoV1:theme"),"system");assert.equal(c.document.documentElement.dataset.theme,"light");});
console.log("Home UI contract tests passed:",n);
})().catch(e=>{console.error(e);process.exitCode=1;});
