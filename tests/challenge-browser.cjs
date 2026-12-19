/*
Optional integration test. Requires Playwright and Chromium.
Run from project root: node tests/challenge-browser.cjs
All fixture music/images are served in memory; no real data or app files are modified.
*/
"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const {chromium}=require("playwright");
const root=path.resolve(__dirname,"..");
const songs=Array.from({length:748},(_,i)=>({id:i+1,title:"検証曲 "+(i+1),reading:"けんしょうきょく",unit:"Leo/need",lyricist:"テスト",composer:"テスト",isOriginal:i%2===0,publishedDate:"2020-09-30",jacket:"fixture_"+(i+1),isAvailable:true,isCheerfulEligible:i<7?false:null}));
const image=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR3sAAAAASUVORK5CYII=","base64");
const server=http.createServer((req,res)=>{
    const url=new URL(req.url,"http://localhost"),p=url.pathname;
    res.setHeader("Cache-Control","no-store");
    if(p==="/data/musics.json"){res.setHeader("Content-Type","application/json");return res.end(JSON.stringify(songs));}
    if(p==="/data/metadata.json"){res.setHeader("Content-Type","application/json");return res.end(JSON.stringify({updatedAt:"2026-12-18T00:00:00Z",musicCount:songs.length}));}
    if(p.startsWith("/jackets/fixture_")){res.setHeader("Content-Type","image/png");return res.end(image);}
    if(p==="/site-config.js"){res.setHeader("Content-Type","text/javascript");return res.end('window.BingoConfig=Object.freeze({eligibility:"provisional",contactUrl:"",rankingUrl:""});');}
    if(p==="/favicon.ico"){res.statusCode=204;return res.end();}
    if(!/^\/[a-zA-Z0-9_-]+\.(html|css|js)$/.test(p)){res.statusCode=404;return res.end();}
    const file=path.join(root,p.slice(1));
    if(!fs.existsSync(file)){res.statusCode=404;return res.end();}
    res.setHeader("Content-Type",p.endsWith(".js")?"text/javascript; charset=utf-8":p.endsWith(".css")?"text/css; charset=utf-8":"text/html; charset=utf-8");
    res.end(fs.readFileSync(file));
});
const opts={headless:true,args:["--no-sandbox"]};if(process.env.CHROMIUM_PATH)opts.executablePath=process.env.CHROMIUM_PATH;
let browser;
let checks=0;
function check(label){checks++;console.log("PASS "+label);}
(async()=>{
    await new Promise(r=>server.listen(0,"127.0.0.1",r));
    const base="http://127.0.0.1:"+server.address().port;
    browser=await chromium.launch(opts);
    const context=await browser.newContext({viewport:{width:1100,height:900}});
    const page=await context.newPage(),errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    const waitText=(id,text)=>page.waitForFunction(([id,text])=>document.querySelector(id)?.textContent.includes(text),[id,text]);
    const getState=()=>page.evaluate(async()=>ChallengeStorage.list());
    await page.goto(base+"/index.html");
    await waitText("#challenge-home-count","0件");
    // Put a valid ordinary bingo draft in the separate localStorage namespace.
    const prior=await page.evaluate(()=>{
        const draft=Session.saveDraft({id:"existing-bingo",name:"既存ビンゴ",size:3,cells:Array(9).fill(null),locked:[],filters:{}});
        return localStorage.getItem(BingoStorage.KEY);
    });
    await page.getByRole("link",{name:"＋ 新規チャレンジ"}).click();
    await waitText("#catalog-count","741曲");
    await page.fill("#challenge-name","初回チャレンジ");
    await page.click("#new-confirm");
    await page.waitForURL("**/challenge-play.html?id=*");
    await waitText("#achieved","0 / 741曲");
    const first=(await getState())[0];
    assert.equal(first.name,"初回チャレンジ");assert.equal(first.counts.plays,0);assert.equal(first.eligibilityMode,"provisional");check("new 741 eligible, initial summary and play page");
    await page.click("#more-targets");assert.equal(await page.locator(".ch-song").count(),48);check("target preview progressive loading");
    await page.reload();await waitText("#achieved","0 / 741曲");
    await page.click("#search-open");assert.equal(await page.locator("#play-query").evaluate(e=>e===document.activeElement),true);
    await page.fill("#play-query","検証曲 8");await page.press("#play-query","Enter");
    await page.click('#target-preview [data-register="8"]');await waitText("#plays","1回");await waitText("#achieved","1 / 741曲");
    await page.click('#target-preview [data-register="8"]');await waitText("#plays","2回");
    await page.fill("#play-query","検証曲 9");await page.click('#target-preview [data-register="9"]');await waitText("#plays","3回");await waitText("#achieved","2 / 741曲");
    await page.click("#outside");await waitText("#plays","4回");
    await page.click("#undo");await waitText("#plays","3回");
    await page.click("#undo");await waitText("#plays","2回");await waitText("#achieved","1 / 741曲");
    await page.fill("#play-query","検証曲 8");page.once("dialog",d=>d.accept());
    await page.click('#target-preview [data-mark="8"]');await waitText("#achieved","0 / 741曲");await waitText("#plays","2回");
    await page.click("#undo");await waitText("#achieved","1 / 741曲");check("play UI repeat, outside, undo and mark-only removal");
    await page.click("#list-view");await page.locator("#play-filters summary").click();await page.selectOption("#play-achievement","achieved");
    await page.click("#lock");assert(await page.locator('#target-preview [data-register="8"]').isDisabled());
    await page.reload();await waitText("#achieved","1 / 741曲");
    assert.equal(await page.locator("#play-query").inputValue(),"検証曲 8");assert.equal(await page.locator("#list-view").getAttribute("aria-pressed"),"true");
    assert.equal(await page.locator("#play-achievement").inputValue(),"achieved");assert(await page.locator("#outside").isDisabled());
    await page.click("#lock");await page.click("#undo");await waitText("#plays","1回");await page.click("#undo");await waitText("#plays","0回");await waitText("#achieved","0 / 741曲");
    await page.locator("#play-filters summary").click();await page.click("#reset-filters");await page.click("#grid-view");
    await page.setViewportSize({width:320,height:740});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.setViewportSize({width:1100,height:900});check("play UI search settings lock reload and narrow layout");
    const temp=await page.evaluate(async()=>{
        const rows=(await MusicData.load({includeUnavailable:true})).slice(7,10),DB=ChallengeStorage;
        let r=await DB.create({name:"統計テスト",songs:rows,mode:"provisional"});
        for(const musicId of [8,8,9,null])r=await DB.append(r.id,r.revision,{kind:"play",musicId});
        return r.id;
    });
    await page.goto(base+"/challenge-stats.html?id="+temp);
    await waitText("#stats-achieved","2 / 3曲");await waitText("#stats-plays","4回");
    await waitText("#unit-stats","2 / 3曲");await waitText("#appearance-table","検証曲 8");check("stats UI grouped data and appearance ranking");
    await page.click('[data-tab="badges"]');await waitText("#badge-list","達成率 10％");await page.uncheck("#celebration-enabled");
    await page.click('[data-tab="compare"]');await page.selectOption("#compare-select",first.id);await waitText("#compare-output","共通対象");
    await page.click('[data-tab="history"]');await page.selectOption("#history-filter","effective");
    page.once("dialog",d=>d.accept());await page.getByRole("button",{name:/対象外楽曲 の.*の記録を取り消す/}).click();
    await waitText("#stats-plays","3回");await waitText("#stats-achieved","2 / 3曲");
    page.once("dialog",d=>d.accept());await page.click("#reset-marks");await waitText("#stats-achieved","0 / 3曲");await waitText("#stats-plays","3回");
    page.once("dialog",d=>d.accept());await page.click("#reset-counts");await waitText("#stats-plays","0回");
    await page.click('[data-tab="badges"]');await waitText("#badge-list","達成率 10％");assert(!(await page.locator("#celebration-enabled").isChecked()));check("history correction, independent resets, retained badges and setting");
    await page.click('[data-tab="catalog"]');await page.click("#check-catalog");await page.waitForFunction(()=>!document.querySelector("#catalog-differences").hidden);
    assert(await page.locator("#apply-catalog").isDisabled());await page.locator('[data-catalog-action="add"]').first().check();page.once("dialog",d=>d.accept());await page.click("#apply-catalog");await waitText("#stats-achieved","0 / 4曲");
    await page.setViewportSize({width:320,height:740});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.setViewportSize({width:1100,height:900});
    await page.evaluate(async id=>{const r=(await ChallengeStorage.get(id)).record;await ChallengeStorage.remove(id,r.revision);},temp);check("catalog opt-in, mobile stats layout");

    await page.goto(base+"/index.html");await waitText("#challenge-home-name","初回チャレンジ");assert.equal(await page.locator("#challenge-home-resume").isVisible(),true);check("reload and home recent resume");
    await page.goto(base+"/challenge.html");await waitText("#saved-count","1 / 50");
    await page.getByRole("button",{name:"初回チャレンジ のお気に入り登録"}).click();
    await page.waitForFunction(async()=> (await ChallengeStorage.list())[0].favorite);
    await page.locator(".ch-actions summary").click();await page.getByRole("button",{name:"名前変更"}).click();
    await page.fill("#action-name","名前変更後");await page.click("#action-confirm");await waitText(".ch-card h2","名前変更後");
    check("favorite and rename");
    await page.fill("#query","名前変更後");await page.check("#favorite-only");await page.reload();
    await page.waitForFunction(()=>document.querySelector("#query").value==="名前変更後"&&document.querySelector("#favorite-only").checked);
    await page.fill("#query","見つからない");await waitText("#challenge-list","条件に一致する");
    await page.fill("#query","");await page.uncheck("#favorite-only");check("search and persisted preferences");
    await page.locator(".ch-actions summary").click();await page.getByRole("button",{name:"終了する"}).click();await page.click("#action-confirm");
    await waitText(".ch-badge","終了済み");
    await page.selectOption("#filter","playing");await waitText("#challenge-list","条件に一致する");
    await page.selectOption("#filter","ended");await waitText(".ch-card h2","名前変更後");
    await page.locator(".ch-actions summary").click();await page.getByRole("button",{name:"再開",exact:true}).click();await page.click("#action-confirm");
    await page.selectOption("#filter","all");await waitText(".ch-badge","進行中");check("finish and resume with status filters");
    // Exercise domain event storage, dedupe, partial history copying and separate attempts.
    const progress=await page.evaluate(async(id)=>{
        const DB=ChallengeStorage;let r=(await DB.get(id)).record;
        const stale=r.revision;r=await DB.append(id,r.revision,{kind:"play",musicId:8,operationId:"op-1"});
        const repeated=await DB.append(id,stale,{kind:"play",musicId:8,operationId:"op-1"});
        if(repeated.counts.plays!==1)throw Error("duplicate count");
        r=await DB.append(id,r.revision,{kind:"play",musicId:8,operationId:"op-2"});
        r=await DB.append(id,r.revision,{kind:"play",musicId:null,operationId:"op-3"});
        let rejected=false;try{await DB.edit(id,stale,{name:"stale"});}catch{rejected=true;}
        return {r,rejected};
    },first.id);
    assert.equal(progress.r.counts.achieved,1);assert.equal(progress.r.counts.plays,3);assert(progress.rejected);check("durable play operations, duplicate and stale revision protection");
    await page.reload();await waitText(".ch-card-numbers","1 / 741");
    await page.locator(".ch-actions summary").click();await page.getByRole("button",{name:"複製",exact:true}).click();await page.fill("#action-name","履歴付きコピー");await page.click("#action-confirm");await waitText("#saved-count","2 / 50");
    const copied=(await getState()).find(r=>r.name==="履歴付きコピー");assert.equal(copied.counts.plays,3);
    const originalCard=page.locator(".ch-card").filter({has:page.getByRole("heading",{name:"名前変更後",exact:true})});
    await originalCard.locator("summary").click();await originalCard.getByRole("button",{name:"再挑戦",exact:true}).click();
    await page.fill("#action-name","再挑戦");await page.click("#action-confirm");await waitText("#saved-count","3 / 50");
    const retry=(await getState()).find(r=>r.name==="再挑戦");assert.equal(retry.counts.plays,0);assert.equal((await getState()).find(r=>r.id===first.id).counts.plays,3);check("clone with history and retry preserve original");
    // Separate history on the new copy and verify deletion confirmation.
    const copyCard=page.locator(".ch-card").filter({has:page.getByRole("heading",{name:"履歴付きコピー",exact:true})});
    await copyCard.locator("summary").click();await copyCard.getByRole("button",{name:"削除"}).click();await page.click("#action-cancel");assert.equal((await getState()).length,3);
    await copyCard.getByRole("button",{name:"削除"}).click();await page.click("#action-confirm");await waitText("#saved-count","2 / 50");check("delete confirmation and independent records");
    // Another tab changes the same origin; transaction serializes and signals.
    const tab=await context.newPage();await tab.goto(base+"/index.html");
    await tab.evaluate(async id=>{const r=(await ChallengeStorage.get(id)).record;await ChallengeStorage.edit(id,r.revision,{name:"別タブ更新"});},first.id);
    await waitText("#challenge-list","別タブ更新");check("multi-tab notification");
    // New image, share and restore flows: inspect actual canvas and download.
    await page.goto(base+"/challenge-result.html?id="+first.id);
    await page.waitForFunction(()=>!document.querySelector("#download").disabled&&!document.querySelector("#body").hidden);
    await page.selectOption("#type","all");await waitText("#page","1 / 16ページ");
    await page.waitForFunction(()=>!document.querySelector("#download").disabled);
    await page.click("#next");await waitText("#page","2 / 16ページ");
    await page.selectOption("#ratio","portrait");await waitText("#page","1 / 12ページ");
    await page.fill("#title","画像検証");await page.waitForFunction(()=>!document.querySelector("#download").disabled);
    assert.equal(await page.locator("#canvas").evaluate(e=>e.height),2200);
    const dlPromise=page.waitForEvent("download");await page.click("#download");const dl=await dlPromise;
    assert(dl.suggestedFilename().endsWith(".png"));await page.reload();
    await page.waitForFunction(()=>document.querySelector("#title").value==="画像検証");check("image canvas splitting, PNG download and settings persistence");
    await page.click("#generate");await page.waitForFunction(()=>document.querySelector("#url").value.includes("PC1."));
    const url=await page.locator("#url").inputValue();
    await page.goto(url);await waitText("#numbers","1 / 741曲");
    const pre=(await getState()).length;await page.waitForFunction(()=>!document.querySelector("#preview").hidden);
    assert.equal((await getState()).length,pre);
    page.once("dialog",d=>d.accept());await page.click("#import");await page.waitForURL("**/challenge-play.html?id=*");
    await waitText("#achieved","1 / 741曲");const sharedId=new URL(page.url()).searchParams.get("id");
    await page.goto(base+"/challenge-stats.html?id="+sharedId);await page.waitForFunction(()=>!document.querySelector("#checkpoint-note").hidden);
    check("URL read-only preview and explicit checkpoint import");
    await page.goto(base+"/challenge-backup.html");await waitText("#status","3 / 50件");await page.selectOption("#choice",first.id);
    const jsonPromise=page.waitForEvent("download");await page.click("#download");const json=await jsonPromise;
    const file=await json.path();await page.locator("#file").setInputFiles({name:"backup.json",mimeType:"application/json",buffer:fs.readFileSync(file)});
    await waitText("#preview","1件を検証");page.once("dialog",d=>d.accept());await page.click("#restore");await waitText("#status","1件を復元");
    const restored=(await getState()).find(r=>r.id!==first.id&&r.id!==retry.id&&r.id!==sharedId);
    assert(restored);assert.equal(restored.counts.plays,3);
    await page.evaluate(async ids=>{for(const id of ids){const r=(await ChallengeStorage.get(id)).record;await ChallengeStorage.remove(id,r.revision);}},[sharedId,restored.id]);
    await page.goto(base+"/challenge.html");await waitText("#saved-count","2 / 50");
    await page.setViewportSize({width:320,height:740});await page.goto(base+"/challenge-result.html?id="+first.id);
    await page.waitForFunction(()=>!document.querySelector("#body").hidden);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.setViewportSize({width:1100,height:900});await page.goto(base+"/challenge.html");await waitText("#saved-count","2 / 50");check("JSON download, validation, restore and narrow image layout");
    // Phase 9-5 linked bingo, limited candidates, and same-card retry handling.
    await page.goto(base+"/challenge-play.html?id="+retry.id);
    await page.locator("#bingo-remaining").click();await waitText("#scope-notice","741曲");await waitText("#save-status","自動保存済み");
    await page.click("#draw");await waitText("#counts","残り：0曲");
    const candidate=await page.evaluate(()=>Session.getDraft());
    assert.equal(candidate.selectionScope.kind,"remaining");assert(candidate.cells.filter(Number.isInteger).every(id=>candidate.selectionScope.ids.includes(id)));
    await page.reload();await waitText("#scope-notice","741曲");await page.click("#finish");await page.click("#start-play");
    await page.waitForURL("**/play.html?id=*");const bingoId=new URL(page.url()).searchParams.get("id");
    await waitText("#stats","達成 0/8曲");await page.locator("#link-panel summary").click();
    await page.waitForFunction(id=>[...document.querySelector("#link-choice").options].some(o=>o.value===id),retry.id);
    assert.equal(await page.locator("#link-choice").inputValue(),"");await page.selectOption("#link-choice",retry.id);await waitText("#link-indicator","ON");
    await page.locator(".hit-button:not([disabled])").first().click();await waitText("#link-status","保存しました");
    await waitText("#stats","達成 1/8曲");
    assert.equal((await getState()).find(x=>x.id===retry.id).counts.plays,1);
    await page.locator(".link-repeat").first().click();await page.waitForFunction(async id=>(await ChallengeStorage.get(id)).record.counts.plays===2,retry.id);
    await waitText("#link-info","総2回");await page.locator(".hit-button[aria-pressed=true]").click();await waitText("#stats","達成 0/8曲");
    assert.equal((await getState()).find(x=>x.id===retry.id).counts.plays,2);
    await page.click("#undo");await waitText("#stats","達成 1/8曲");
    await page.waitForFunction(()=>!document.querySelector("#undo").disabled);
    page.once("dialog",d=>d.accept());await page.click("#undo");await waitText("#link-info","総1回");
    assert.equal((await getState()).find(x=>x.id===retry.id).counts.plays,1);
    const outside=await page.evaluate(async ({id,bingoId})=>{const b=await ChallengeStorage.get(id),c=BingoStorage.getCard(bingoId);return b.targets.find(t=>!c.cells.includes(t.id));},{id:retry.id,bingoId});
    await page.click("#link-search-open");await page.fill("#link-query",outside.title);
    await page.locator("#link-results .btn").filter({hasText:outside.title+" ｜"}).click();await waitText("#link-info","総2回");
    page.once("dialog",d=>d.accept());await page.click("#link-outside");await waitText("#link-info","総3回");
    await page.reload();await waitText("#link-info","総3回");assert.equal(await page.locator("#link-choice").inputValue(),retry.id);
    await page.selectOption("#link-choice","");await waitText("#link-indicator","OFF");
    check("linked card first hit, repeat, release, undo, card-outside and target-outside");
    // Prepare a local pending play without sending, simulate reload and ended target.
    await page.evaluate(async ({bingoId,id})=>{let c=BingoStorage.getCard(bingoId);c=BingoStorage.saveCard({...c,attempt:ChallengeLink.setSelection(c.attempt,id)},{existing:true});const mid=c.cells.find(Number.isInteger);c=BingoStorage.saveCard({...c,attempt:ChallengeLink.toggle(c,mid,{linked:true,recordOnly:true,challengeMusicId:mid})},{existing:true});const r=(await ChallengeStorage.get(id)).record;await ChallengeStorage.append(id,r.revision,{kind:"finish"});},{bingoId,id:retry.id});
    await page.reload();await waitText("#link-indicator","未解決");await page.click("#link-retry");await waitText("#link-status","終了済み");
    assert(await page.locator("#retry").isDisabled());
    await page.evaluate(async id=>{const r=(await ChallengeStorage.get(id)).record;await ChallengeStorage.append(id,r.revision,{kind:"resume"});},retry.id);
    await page.click("#link-retry");await waitText("#link-info","総4回");await waitText("#link-indicator","ON");
    page.once("dialog",d=>d.accept());await page.click("#retry");await waitText("#stats","達成 0/8曲");await waitText("#link-indicator","OFF");
    await page.setViewportSize({width:320,height:740});await page.locator("#link-panel").evaluate(e=>e.open=true);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.setViewportSize({width:1100,height:900});await page.evaluate(id=>BingoStorage.deleteCard(id),bingoId);
    await page.goto(base+"/challenge-play.html?id="+retry.id);await page.locator("#bingo-achieved").click();await waitText("#save-status","候補が8曲未満");
    assert(await page.locator("#finish").isDisabled());
    await page.goto(base+"/challenge.html");await waitText("#saved-count","2 / 50");check("pending link reload, ended rejection, retry, reset, insufficient scope and narrow layout");
    // Concurrent create attempts at the limit: exactly one may occupy final slot.
    const capacity=await page.evaluate(async id=>{
        const DB=ChallengeStorage, r=(await DB.get(id)).record;
        for(let i=0;i<47;i++)await DB.duplicate(id,r.revision,{name:"上限検証"+i});
        const results=await Promise.allSettled([DB.duplicate(id,r.revision,{name:"最後A"}),DB.duplicate(id,r.revision,{name:"最後B"})]);
        return {count:(await DB.list()).length,success:results.filter(x=>x.status==="fulfilled").length};
    },first.id);
    assert.deepEqual(capacity,{count:50,success:1});await waitText("#saved-count","50 / 50");
    assert(await page.locator("#new-challenge").isDisabled());check("atomic capacity 50 and manual deletion prompt");
    await page.goto(base+"/index.html");
    assert.equal(await page.evaluate(()=>localStorage.getItem(BingoStorage.KEY)),prior);check("existing bingo storage byte-for-byte unchanged");
    await page.setViewportSize({width:320,height:740});await page.goto(base+"/challenge.html");await waitText("#saved-count","50 / 50");
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.locator("[data-theme-select]").selectOption("dark");
    assert.equal(await page.locator("html").getAttribute("data-theme"),"dark");
    await page.goto(base+"/index.html");assert.equal(await page.locator("html").getAttribute("data-theme"),"dark");assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));check("320px responsive and existing shared theme");
    // Missing/corrupt source blocks new, without blocking browsing of saved records.
    await page.evaluate(async()=>{const all=await ChallengeStorage.list(),r=all.find(x=>x.name==="最後A")||all.find(x=>x.name==="最後B");await ChallengeStorage.remove(r.id,r.revision);});
    await page.route("**/data/musics.json",route=>route.fulfill({status:503,body:"offline"}));
    await page.goto(base+"/challenge.html?new=1");await waitText("#new-error","楽曲データを読み込めません");assert(await page.locator("#new-confirm").isDisabled());assert.equal((await getState()).length,49);check("catalog failure safely blocks new");
    assert.deepEqual(errors,[]);check("no uncaught page errors");
    console.log("Browser checks passed:",checks);
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{try{if(browser)await browser.close();}finally{server.close();}});
