(() => {
"use strict";
const S=ChallengeState, LIMIT=50, VERSION=1, MAX_TARGETS=5000;
const MODES=["easy","deep"], ORDERS=["random","unit","date"], HISTORY_LIMIT=50, PAGE_SIZE=9;
const SONG_STATES=["unselected","selected","held","excluded"];
const fail=m=>{throw Error(m);};
const name=v=>{if(typeof v!=="string"||!v.trim()||Array.from(v.trim()).length>80||/[\x00-\x1f\x7f]/.test(v))fail("セレクション名は1〜80文字で入力してください。");return v.trim();};
const iso=v=>typeof v==="string"&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const validDate=v=>typeof v==="string"&&/^\d{4}-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const modeLabel=m=>m==="deep"?"じっくりモード":"かんたんモード";
const unitNames=()=>MusicData.UNITS.map(x=>x.name);
function filters(raw={}) {
    const units=raw.units===undefined?unitNames():raw.units;
    const years=raw.years===undefined?null:raw.years;
    const musicType=raw.musicType??"all";
    if(!Array.isArray(units)||units.some(x=>!unitNames().includes(x))||new Set(units).size!==units.length||
        (years!==null&&(!Array.isArray(years)||years.length>100||years.some(x=>typeof x!=="string"||!/^\d{4}$/.test(x))||new Set(years).size!==years.length))||
        !["all","original","cover"].includes(musicType))fail("絞り込み条件が不正です。");
    return {units:[...units],years:years===null?null:[...years],musicType};
}
function matches(m,f){
    return f.units.includes(m.unit)&&(f.years===null||f.years.includes(m.publishedDate.slice(0,4)))&&
        (f.musicType==="all"||(f.musicType==="original")===m.isOriginal);
}
function targetRows(songs,mode,at=S.now()){
    // Same strict eligibility, date, and song validation as the existing challenge.
    try{return S.snapshot(songs,mode,at);}
    catch(e){if(e.message==="現在の選曲対象に楽曲がありません。")return [];throw e;}
}
function goal(value,count){if(!Number.isSafeInteger(value)||value<1||value>count||value>MAX_TARGETS)fail("目標曲数は1〜対象楽曲数で指定してください。");return value;}
function required(size,free){if(![3,4,5].includes(size)||typeof free!=="boolean")fail("ビンゴ設定が不正です。");return size*size-Number(free);}
function goalSpec(value,count){
    if(!value||!["bingo","custom"].includes(value.kind))fail("目標設定が不正です。");
    if(value.kind==="bingo"){const n=required(value.size,value.free);return {kind:"bingo",size:value.size,free:value.free,count:goal(n,count)};}
    return {kind:"custom",count:goal(value.count,count)};
}
function normalize(v){return String(v??"").normalize("NFKC").toLowerCase().replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96));}
function search(rows,q=""){
    const value=normalize(q).trim();return rows.filter(m=>!value||[m.title,m.reading,m.lyricist,m.composer].some(x=>normalize(x).includes(value)));
}
function viewOptions(raw={}){
    if(!raw||typeof raw!=="object"||Array.isArray(raw))fail("表示条件が不正です。");
    const v={query:"",order:"unit",layout:"grid",status:"all",unit:"all",musicType:"all",year:"all",...raw};
    if(typeof v.query!=="string"||v.query.length>120||!["unit","date","reading"].includes(v.order)||
       !["grid","list"].includes(v.layout)||!["all",...SONG_STATES].includes(v.status)||
       !["all",...unitNames()].includes(v.unit)||!["all","original","cover"].includes(v.musicType)||
       !(v.year==="all"||typeof v.year==="string"&&/^\d{4}$/.test(v.year))||(Object.hasOwn(v,"deepList")&&typeof v.deepList!=="boolean"))fail("表示条件が不正です。");
    return v;
}
const songState=(w,id)=>w.states[id]||"unselected";
function visibleRows(targets,w,raw=w.view){
    const v=viewOptions(raw);
    const rows=targets.filter(t=>(v.unit==="all"||t.unit===v.unit)&&
       (v.musicType==="all"||(v.musicType==="original")===t.isOriginal)&&
       (v.year==="all"||t.publishedDate.slice(0,4)===v.year)&&
       (v.status==="all"||songState(w,t.id)===v.status));
    return MusicData.sort(search(rows,v.query),v.order);
}
function capacity(n){if(!Number.isSafeInteger(n)||n<0||n>=LIMIT)fail("保存上限50件です。不要なセレクションを削除してください。");}
function counts(targets,w){
    const ids=new Set(targets.map(t=>t.id)), active=targets.filter(t=>!t.removedAt).length;
    const states=w.states, selected=[],held=[],excluded=[];
    if(!states||typeof states!=="object"||Array.isArray(states)||Object.getPrototypeOf(states)!==Object.prototype&&Object.getPrototypeOf(states)!==null)fail("選曲状態が不正です。");
    for(const [id,v] of Object.entries(states)){
        if(!/^\d+$/.test(id)||String(Number(id))!==id||!ids.has(Number(id))||!["selected","held","excluded"].includes(v))fail("選曲状態が不正です。");
        (v==="selected"?selected:v==="held"?held:excluded).push(Number(id));
    }
    if(!Array.isArray(w.fixed)||new Set(w.fixed).size!==w.fixed.length||!w.fixed.every(id=>states[id]==="selected"&&ids.has(id)))fail("固定曲が不正です。");
    if(!Array.isArray(w.selectedOrder)||new Set(w.selectedOrder).size!==w.selectedOrder.length||w.selectedOrder.length!==selected.length||!w.selectedOrder.every(id=>states[id]==="selected"&&ids.has(id)))fail("選択順が不正です。");
    return {total:active,stored:targets.length,selected:selected.length,held:held.length,excluded:excluded.length,fixed:w.fixed.length};
}
function blank({mode,order,goal:spec}){
    return {mode,order,goal:spec,stage:"setup",states:{},fixed:[],selectedOrder:[],round:null,view:{query:"",order:"unit"},undo:[],redo:[]};
}
function checkTargets(rows){
    if(!Array.isArray(rows)||!rows.length||rows.length>MAX_TARGETS)fail("対象曲の件数が不正です。");
    const ids=new Set();
    for(const t of rows){
        if(!t||!(Number.isSafeInteger(t.id)&&t.id>0)||ids.has(t.id)||!unitNames().includes(t.unit)||
            ![true,false,null].includes(t.eligibility)||typeof t.isOriginal!=="boolean"||
            !validDate(t.publishedDate)||typeof t.jacket!=="string"||!S.validKey(t.jacket)||
            !["title","reading","lyricist","composer"].every(k=>typeof t[k]==="string"&&t[k].length<=2000)||!t.title.trim()||
            !iso(t.addedAt)||(t.removedAt!==null&&!iso(t.removedAt)))fail("対象曲の情報が不正です。");
        ids.add(t.id);
    }
}
function validateWorkspace(targets,w){
    if(!w||!MODES.includes(w.mode)||!ORDERS.includes(w.order)||!["setup","easy","deep","round-review","adjust"].includes(w.stage)||!Array.isArray(w.undo)||!Array.isArray(w.redo)||!w.view||typeof w.view.query!=="string")fail("作成途中データが不正です。");
    // Historical goal is preserved if some music becomes unavailable.
    const g=goalSpec(w.goal,targets.length);
    if(g.count!==w.goal.count)fail("選曲設定が不正です。");
    viewOptions(w.view);
    const ids=new Set(targets.map(t=>t.id));
    validateRound(w.round,ids);
    if(w.round&&w.stage!==stageFor(w))fail("ラウンドの画面状態が不正です。");
    if(!w.round&&!["setup","easy"].includes(w.stage))fail("ラウンドがありません。");
    if(w.undo.length+w.redo.length>HISTORY_LIMIT)fail("操作履歴が多すぎます。");
    for(const entry of [...w.undo,...w.redo])validateSnapshot(entry,ids);
    return counts(targets,w);
}
function equalCounts(a,b){return !!a&&Object.keys(b).every(k=>a[k]===b[k]);}
function validateBundle(bundle){
    const {record:r,targets:t,workspace:w,result}=bundle;
    if(!r||!S.validKey(r.id)||!S.validKey(r.revision)||r.schemaVersion!==VERSION||!["draft","completed"].includes(r.status)||typeof r.favorite!=="boolean"||
      !iso(r.createdAt)||!iso(r.updatedAt)||(r.lastOpenedAt!==null&&!iso(r.lastOpenedAt))||!["development","confirmed","provisional"].includes(r.eligibilityMode))fail("保存データが不正です。");
    name(r.name);filters(r.creationFilters);checkTargets(t);
    if(Object.hasOwn(r,"sourceScope")){
        const allowed=new Set(sourceIds(r.sourceScope));
        if(!t.every(x=>allowed.has(x.id))||result&&!result.targets.every(x=>allowed.has(x.id)))fail("保存された候補範囲が不正です。");
    }
    let c=validateWorkspace(t,w),summary=w;
    if(r.status==="completed"){
        if(typeof r.editing!=="boolean"||!iso(r.completedAt)||!result||result.completedAt!==r.completedAt)fail("完成結果が不正です。");
        checkTargets(result.targets);
        c=validateWorkspace(result.targets,result.workspace);summary=result.workspace;
        if(!c.selected||c.selected>summary.goal.count)fail("完成曲数が不正です。");
        if(!r.editing&&(JSON.stringify(w)!==JSON.stringify(summary)||JSON.stringify(t)!==JSON.stringify(result.targets)))fail("完成結果と保存内容が一致しません。");
    }else if(result!=null||r.editing||r.completedAt!=null)fail("作成途中の完成情報が不正です。");
    if(!equalCounts(r.counts,c)||r.mode!==summary.mode||r.goalCount!==summary.goal.count)fail("保存データの集計が一致しません。");
    return bundle;
}
const editable=b=>b.record.status==="draft"||b.record.editing===true;
function requireEditable(b){if(!editable(b))fail("再編集を開始してください。");}
function metadata(raw={}){
    return {updatedAt:typeof raw.updatedAt==="string"&&Number.isFinite(Date.parse(raw.updatedAt))?raw.updatedAt:null,sha256:typeof raw.sha256==="string"&&/^[a-f0-9]{64}$/i.test(raw.sha256)?raw.sha256:null};
}
function sourceIds(value){
    if(!Array.isArray(value)||value.length>MAX_TARGETS||!value.every(id=>Number.isSafeInteger(id)&&id>0)||new Set(value).size!==value.length)fail("引き継ぎ対象曲の指定が不正です。");
    return value.slice();
}
function create({name:label,songs,eligibilityMode,creationFilters={},mode="easy",order="random",goal:spec,sourceMetadata={},sourceScope=null,preselected=[],at=S.now()}){
    const allowed=sourceScope===null?null:new Set(sourceIds(sourceScope));
    const f=filters(creationFilters),targets=targetRows(songs,eligibilityMode,at).filter(t=>matches(t,f)&&(!allowed||allowed.has(t.id)));
    if(!targets.length)fail("条件に一致する選曲対象楽曲がありません。");
    checkTargets(targets);
    if(!MODES.includes(mode)||!ORDERS.includes(order))fail("選曲モード・出題順が不正です。");
    const workspace=blank({mode,order,goal:goalSpec(spec,targets.length)});
    const valid=new Set(targets.map(t=>t.id));
    workspace.selectedOrder=sourceIds(preselected).filter(id=>valid.has(id));
    workspace.states=Object.fromEntries(workspace.selectedOrder.map(id=>[id,"selected"]));
    return validateBundle({record:{id:S.uid(),revision:S.uid(),schemaVersion:VERSION,status:"draft",name:name(label),favorite:false,createdAt:at,updatedAt:at,lastOpenedAt:null,mode,goalCount:workspace.goal.count,eligibilityMode,creationFilters:f,sourceMetadata:metadata(sourceMetadata),...(allowed?{sourceScope:[...allowed]}:{}),counts:counts(targets,workspace)},targets,workspace});
}
function revise(bundle,{record={},workspace=bundle.workspace,targets=bundle.targets,result=bundle.result,at=S.now()}={}){
    const old=bundle.record,c=validateWorkspace(targets,workspace),r={...old,...record};
    const summary=r.status==="completed"&&result?result.workspace:workspace;
    const summaryCounts=r.status==="completed"&&result?counts(result.targets,summary):c;
    return validateBundle({record:{...r,mode:summary.mode,goalCount:summary.goal.count,counts:summaryCounts,updatedAt:at,revision:S.uid()},targets,workspace,...(result?{result}:{})});
}
function configure(b,patch){
    requireEditable(b);
    const w=structuredClone(b.workspace);
    if(Object.hasOwn(patch,"mode")){
        w.mode=patch.mode;
        if(w.round)w.stage=stageFor(w);
    }
    if(Object.hasOwn(patch,"order"))w.order=patch.order;
    if(Object.hasOwn(patch,"goal"))w.goal=goalSpec(patch.goal,counts(b.targets,w).total);
    if(Object.hasOwn(patch,"view"))w.view=viewOptions({...w.view,...patch.view});
    return revise(b,{workspace:w});
}
// Compact snapshots: one ID per song state, plus the ordered selection and lock subset.
// Only selection/hold/exclude/lock operations enter history. Catalog and view are independent.
function selectionSnapshot(w){
    return {selected:[...w.selectedOrder],held:Object.keys(w.states).filter(id=>w.states[id]==="held").map(Number),
        excluded:Object.keys(w.states).filter(id=>w.states[id]==="excluded").map(Number),fixed:[...w.fixed],...(w.round?{round:structuredClone(w.round)}:{})};
}
function validateSnapshot(s,ids){
    if(!s||typeof s!=="object"||Array.isArray(s))fail("操作履歴が不正です。");
    const seen=new Set();
    for(const k of ["selected","held","excluded"]){
        if(!Array.isArray(s[k])||s[k].length>ids.size)fail("操作履歴が不正です。");
        for(const id of s[k]){
            if(!ids.has(id)||seen.has(id))fail("操作履歴の楽曲IDが不正です。");
            seen.add(id);
        }
    }
    const selected=new Set(s.selected);
    if(!Array.isArray(s.fixed)||new Set(s.fixed).size!==s.fixed.length||!s.fixed.every(id=>selected.has(id)))fail("操作履歴の固定曲が不正です。");
    if(Object.hasOwn(s,"round"))validateRound(s.round,ids);
}
function restoreSnapshot(w,s){
    w.states={};
    for(const [k,state] of [["selected","selected"],["held","held"],["excluded","excluded"]]){
        for(const id of s[k])w.states[id]=state;
    }
    w.selectedOrder=[...s.selected];w.fixed=[...s.fixed];w.round=s.round?structuredClone(s.round):null;w.stage=stageFor(w);
}
// Rounds store only IDs, a stable page sequence and confirmations. The same
// selection states are shared with the easy-mode list.
const pageCount=r=>Math.ceil(r.ids.length/PAGE_SIZE);
const pageIds=r=>r?r.ids.slice(r.page*PAGE_SIZE,(r.page+1)*PAGE_SIZE):[];
function stageFor(w){
    if(w.mode==="easy")return "easy";
    if(!w.round||w.round.dirty)return "setup";
    return {playing:"deep",review:"round-review",adjust:"adjust"}[w.round.phase];
}
function validateRound(r,ids){
    if(r===null)return;
    if(!r||typeof r!=="object"||Array.isArray(r)||!Number.isSafeInteger(r.number)||r.number<1||
       !ORDERS.includes(r.order)||!["playing","review","adjust"].includes(r.phase)||typeof r.dirty!=="boolean"||
       !Array.isArray(r.ids)||r.ids.length>ids.size||new Set(r.ids).size!==r.ids.length||!r.ids.every(id=>ids.has(id))||
       !Number.isSafeInteger(r.initialCount)||r.initialCount<r.ids.length||r.initialCount>ids.size||
       !Number.isSafeInteger(r.page)||r.page<0||r.page>=Math.max(1,pageCount(r))||
       !Array.isArray(r.confirmed)||new Set(r.confirmed).size!==r.confirmed.length||
       !r.confirmed.every(i=>Number.isSafeInteger(i)&&i>=0&&i<pageCount(r))||
       (!r.ids.length&&r.phase!=="adjust")||(r.phase==="review"&&r.confirmed.length!==pageCount(r)))fail("ラウンドの保存データが不正です。");
}
function shuffle(ids,random=Math.random){
    const out=[...ids];
    for(let i=out.length-1;i>0;i--){
        const x=random();if(typeof x!=="number"||!Number.isFinite(x)||x<0||x>=1)fail("シャッフルの乱数が不正です。");
        const j=Math.floor(x*(i+1));[out[i],out[j]]=[out[j],out[i]];
    }
    return out;
}
function poolRows(b,w,blocked){
    return b.targets.filter(t=>!blocked.has(t.id)&&songState(w,t.id)!=="excluded");
}
function roundStats(b,unavailable=[]){
    const r=b.workspace.round,w=b.workspace,blocked=availability(b,unavailable),pool=poolRows(b,w,blocked),fixed=new Set(w.fixed);
    const selected=pool.filter(t=>songState(w,t.id)==="selected").length;
    const held=pool.filter(t=>songState(w,t.id)==="held").length;
    const unconfirmed=pool.length-selected-held,unlocked=pool.filter(t=>!fixed.has(t.id)).length;
    const pages=r?pageCount(r):0,done=r?r.confirmed.length:0;
    const checked=r?r.confirmed.reduce((n,i)=>n+Math.min(PAGE_SIZE,r.ids.length-i*PAGE_SIZE),0):0;
    let stop=null;
    if(!pool.length)stop="empty";
    else if(!unlocked)stop="fixed";
    else if(pool.length<=w.goal.count*2)stop="threshold";
    else if(r&&pool.length>=r.initialCount)stop="stalled";
    else if(r&&r.number>=2)stop="limit";
    return {number:r?.number||0,page:r?r.page+1:0,pages,done,remainingPages:pages-done,checked,total:r?.ids.length||0,percent:r?.ids.length?Math.floor(checked/r.ids.length*100):0,
        candidates:pool.length,selected,held,unconfirmed,fixed:pool.length-unlocked,unlocked,shortage:Math.max(0,w.goal.count-pool.length),stop};
}
function buildRound(b,w,unavailable,random){
    const blocked=availability(b,unavailable),pool=poolRows(b,w,blocked),fixed=new Set(w.fixed),rows=pool.filter(t=>!fixed.has(t.id));
    const ordered=w.order==="random"?shuffle(rows.map(t=>t.id),random):MusicData.sort(rows,w.order).map(t=>t.id);
    w.round={number:(w.round?.number||0)+1,order:w.order,ids:ordered,page:0,confirmed:[],initialCount:pool.length,
        phase:ordered.length?"playing":"adjust",dirty:false};
}
function commitOperation(b,w,before){
    w.undo.push(before);if(w.undo.length>HISTORY_LIMIT)w.undo.shift();w.redo=[];
    w.stage=stageFor(w);
    return revise(b,{workspace:w});
}
function roundOperate(b,action,unavailable=[],random=Math.random){
    if(b.workspace.mode!=="deep")fail("じっくりモードに切り替えてください。");
    const w=structuredClone(b.workspace),r=w.round,before=selectionSnapshot(w);
    if(action.kind==="start"){
        if(r&&!r.dirty)fail("開始済みのラウンドです。");
        buildRound(b,w,unavailable,random);
    }else{
        if(!r||r.dirty)fail("ラウンドを開始してください。");
        const blocked=availability(b,unavailable),fixed=new Set(w.fixed);
        switch(action.kind){
        case "next":{
            if(r.phase!=="playing")fail("出題中のページがありません。");
            for(const id of pageIds(r))if(!blocked.has(id)&&!fixed.has(id)&&songState(w,id)==="unselected")w.states[id]="excluded";
            if(!r.confirmed.includes(r.page))r.confirmed.push(r.page);
            r.confirmed.sort((a,b)=>a-b);
            const pages=pageCount(r);
            if(r.page+1<pages)r.page++;
            else if(r.confirmed.length<pages)r.page=Array.from({length:pages},(_,i)=>i).find(i=>!r.confirmed.includes(i));
            else r.phase="review";
            break;
        }
        case "prev":
            if(r.phase!=="playing")fail("出題中のページがありません。");
            if(r.page===0)return b;r.page--;break;
        case "shuffle":{
            if(r.phase!=="playing")fail("出題中のページがありません。");
            const ids=pageIds(r);if(ids.length<2)return b;
            const next=shuffle(ids,random);if(next.every((id,i)=>id===ids[i]))[next[0],next[1]]=[next[1],next[0]];
            r.ids.splice(r.page*PAGE_SIZE,ids.length,...next);break;
        }
        case "next-round":{
            if(r.phase!=="review")fail("現在のラウンドを確認してください。");
            const stop=roundStats(b,unavailable).stop;
            if(stop&&(stop!=="limit"||action.extra!==true))fail("最終調整に進んでください。");
            buildRound(b,w,unavailable,random);break;
        }
        case "finish":
            if(r.phase==="adjust")return b;
            r.phase="adjust";break;
        case "return":
            if(!["review","adjust"].includes(r.phase)||!r.ids.length)fail("戻れるページがありません。");
            r.phase="playing";break;
        default:fail("ラウンド操作が不正です。");
        }
    }
    return commitOperation(b,w,before);
}
function availability(b,unavailable=[]){
    const ids=new Set(b.targets.map(t=>t.id));
    if(!Array.isArray(unavailable)||new Set(unavailable).size!==unavailable.length||!unavailable.every(id=>ids.has(id)))fail("対象外楽曲情報が不正です。");
    return new Set([...unavailable,...b.targets.filter(t=>t.removedAt).map(t=>t.id)]);
}
function progress(b,unavailable=[]){
    const blocked=availability(b,unavailable),w=b.workspace;
    const archived=w.selectedOrder.filter(id=>blocked.has(id)).length;
    const count=w.selectedOrder.length,active=count-archived,goal=w.goal.count;
    return {count,active,archived,held:counts(b.targets,w).held,fixed:w.fixed.length,goal,remaining:Math.max(0,goal-active),over:Math.max(0,active-goal)};
}
function operate(b,action,{unavailable=[],random=Math.random}={}){
    requireEditable(b);
    if(!action||typeof action!=="object")fail("操作が不正です。");
    if(b.workspace.mode==="deep"&&!["page","list","round"].includes(action.scope))fail("かんたんモードの操作は一覧から行ってください。");
    if(b.workspace.mode==="easy"&&["page","round"].includes(action.scope))fail("じっくりモードに切り替えてください。");
    if(action.scope==="round"&&!["undo","redo"].includes(action.kind))return roundOperate(b,action,unavailable,random);
    if(action.kind==="pair-final"){
        if(b.workspace.mode==="deep"&&(b.workspace.stage!=="adjust"||action.scope!=="list"))fail("最終調整に進んでください。");
        return applyPairFinal(b,action,unavailable);
    }
    const w=structuredClone(b.workspace),before=selectionSnapshot(w);
    if(action.kind==="undo"||action.kind==="redo"){
        const undo=action.kind==="undo",from=undo?w.undo:w.redo,to=undo?w.redo:w.undo;
        if(!from.length)return b;
        const next=from.pop();to.push(before);restoreSnapshot(w,next);
        w.stage=stageFor(w);return revise(b,{workspace:w});
    }
    const blocked=availability(b,unavailable),validIds=new Set(b.targets.map(t=>t.id)),fixed=new Set(w.fixed);
    if(action.scope==="page"&&(!w.round||w.round.dirty||w.round.phase!=="playing"))fail("出題中のページがありません。");
    let ids,desired;
    if(action.kind==="bulk"){
        ids=action.ids;
        if(!Array.isArray(ids)||ids.length>validIds.size||new Set(ids).size!==ids.length||!ids.every(id=>validIds.has(id))||
           !["selected","unselected","held","excluded"].includes(action.state))fail("一括操作の内容が不正です。");
        desired=action.state;
    }else{
        if(!validIds.has(action.id))fail("楽曲が見つかりません。");
        const id=action.id,current=songState(w,id);
        ids=[id];
        if(action.kind==="fix"){
            if(fixed.has(id))fixed.delete(id);
            else{
                if(current!=="selected")fail("選択済みの曲のみ固定できます。");
                if(blocked.has(id))fail("現在の選曲対象外です。");
                fixed.add(id);
            }
        }else if(action.kind==="toggle")desired=current==="selected"?"unselected":"selected";
        else if(action.kind==="hold")desired=current==="held"?"unselected":"held";
        else if(action.kind==="exclude")desired=current==="excluded"?"unselected":"excluded";
        else if(action.kind==="clear")desired="unselected";
        else fail("操作が不正です。");
    }
    if(action.scope==="page"&&ids.some(id=>!pageIds(w.round).includes(id)))fail("現在のページにない楽曲です。");
    if(desired)for(const id of ids){
        const current=songState(w,id);
        if(current===desired)continue;
        if(fixed.has(id)){
            if(action.kind==="bulk")continue;
            fail("固定を解除してから変更してください。");
        }
        if(blocked.has(id)&&desired!=="unselected"){
            if(action.kind==="bulk")continue;
            fail("現在の選曲対象外です。");
        }
        if(desired==="unselected")delete w.states[id];else w.states[id]=desired;
    }
    w.fixed=[...fixed];
    w.selectedOrder=w.selectedOrder.filter(id=>w.states[id]==="selected");
    const seen=new Set(w.selectedOrder);
    for(const id of ids)if(w.states[id]==="selected"&&!seen.has(id)){w.selectedOrder.push(id);seen.add(id);}
    if(JSON.stringify(selectionSnapshot(w))===JSON.stringify(before))return b;
    // A mode switch alone preserves the round. Editing songs in easy mode requires
    // rebuilding the old round, since the candidate scope may have changed.
    if(w.mode==="easy"&&w.round)w.round.dirty=true;
    if(w.mode==="deep"&&w.round&&!w.round.dirty&&w.round.phase==="playing"){
        const pendingPages=new Set(ids.filter(id=>songState(w,id)==="unselected"&&!blocked.has(id)).map(id=>w.round.ids.indexOf(id)).filter(i=>i>=0).map(i=>Math.floor(i/PAGE_SIZE)));
        w.round.confirmed=w.round.confirmed.filter(i=>!pendingPages.has(i));
    }
    return commitOperation(b,w,before);
}
// Draw from the saved selection scope, not the current visual filter.
function drawPlan(b,{includeHeld=false,unavailable=[]}={}){
    if(typeof includeHeld!=="boolean")fail("抽選条件が不正です。");
    const w=b.workspace,blocked=availability(b,unavailable),fixed=new Set(w.fixed);
    const candidates=b.targets.filter(t=>!blocked.has(t.id)&&!fixed.has(t.id)&&songState(w,t.id)!=="excluded"&&(includeHeld||songState(w,t.id)!=="held")).map(t=>t.id);
    const need=Math.max(0,w.goal.count-fixed.size);
    return {fixed:w.selectedOrder.filter(id=>fixed.has(id)),candidates,need,shortage:Math.max(0,need-candidates.length),over:Math.max(0,fixed.size-w.goal.count),archivedFixed:w.fixed.filter(id=>blocked.has(id)).length};
}
function randomFinal(b,{includeHeld=false,unavailable=[],random=Math.random}={}){
    requireEditable(b);
    const plan=drawPlan(b,{includeHeld,unavailable});
    if(plan.over)fail("固定曲が目標を超えています。固定解除または目標変更をしてください。");
    if(!plan.fixed.length&&!plan.candidates.length)fail("抽選候補がありません。敗者復活などで候補を追加してください。");
    const w=structuredClone(b.workspace),before=selectionSnapshot(w);
    const chosen=shuffle(plan.candidates,random).slice(0,plan.need),fixed=new Set(plan.fixed);
    for(const id of w.selectedOrder)if(!fixed.has(id))delete w.states[id];
    w.selectedOrder=[...plan.fixed];
    for(const id of chosen){w.states[id]="selected";w.selectedOrder.push(id);}
    if(w.round&&w.mode==="deep"&&!w.round.dirty)w.round.phase="adjust";
    else if(w.round&&w.mode==="easy")w.round.dirty=true;
    if(JSON.stringify(before)===JSON.stringify(selectionSnapshot(w)))return b;
    return commitOperation(b,w,before);
}
// Fixed songs are guaranteed. Only explicitly selected/held songs enter the comparison.
function pairPlan(b,unavailable=[],includeHeld=false){
    if(typeof includeHeld!=="boolean")fail("比較条件が不正です。");
    const w=b.workspace,blocked=availability(b,unavailable),fixed=new Set(w.fixed);
    const selected=w.selectedOrder.filter(id=>!fixed.has(id));
    const held=b.targets.filter(t=>songState(w,t.id)==="held");
    const activeHeld=held.filter(t=>!blocked.has(t.id)).map(t=>t.id);
    const ids=[...selected,...(includeHeld?activeHeld:[])];
    const remaining=w.goal.count-fixed.size,need=Math.max(0,Math.min(remaining,ids.length));
    const reason=w.selectedOrder.some(id=>blocked.has(id))?"現在対象外の選択曲を先に解除してください。":
        remaining<0?"固定曲が目標を超えています。固定を解除してください。":
        w.selectedOrder.length<=w.goal.count&&(!includeHeld||!activeHeld.length||!remaining)?
            (includeHeld?"比較したい曲を選択または保留してください。目標を超えた場合は2択で絞り込めます。":"目標より多く選択すると2択比較を利用できます。"):"";
    return {ids,need,fixed:[...w.fixed],goal:w.goal.count,reason,includeHeld,selected:w.selectedOrder.length,held:activeHeld.length,ignoredHeld:held.length-activeHeld.length};
}
function pairCreate(ids,k){
    if(!Array.isArray(ids)||ids.length<1||ids.length>MAX_TARGETS||new Set(ids).size!==ids.length||
        !ids.every(n=>Number.isSafeInteger(n)&&n>0)||!Number.isInteger(k)||k<0||k>ids.length)fail("比較候補が不正です。");
    const base=2**Math.ceil(Math.log2(ids.length)),nodes=Array(base*2).fill(null);
    const leaves=new Map(ids.map((id,i)=>[id,base+i]));
    ids.forEach((id,i)=>nodes[base+i]=id);
    // Extract whichever side is smaller (best K or worst N-K). This avoids
    // sorting all candidates, especially when only a few need to be removed.
    const worst=k>ids.length/2,required=worst?ids.length-k:k;
    const p={ids:ids.slice(),k,base,nodes,leaves,pending:Array.from({length:base-1},(_,i)=>i+1),node:0,extracted:[],required,worst,rank:k===ids.length?ids.slice():[],done:!k||k===ids.length};
    if(!p.done)pairAdvance(p);return p;
}
function pairAdvance(p){
    while(!p.done){
        while(p.pending.length){
            const node=p.pending.pop(),left=p.nodes[node*2],right=p.nodes[node*2+1];
            if(left!==null&&right!==null){p.node=node;return;}
            p.nodes[node]=left??right;
        }
        const id=p.nodes[1];
        if(id===null)fail("比較候補が不足しています。");
        p.extracted.push(id);
        if(p.extracted.length===p.required){
            const extracted=new Set(p.extracted);
            p.rank=p.ids.filter(id=>p.worst?!extracted.has(id):extracted.has(id));
            p.node=0;p.done=true;return;
        }
        let leaf=p.leaves.get(id);p.nodes[leaf]=null;
        for(let i=Math.floor(leaf/2);i>=1;i=Math.floor(i/2))p.pending.unshift(i);
        // Recalculate only the removed song's path to the root.
    }
}
function pairQuestion(p){
    return p.done?null:[p.nodes[p.node*2],p.nodes[p.node*2+1]];
}
function pairStep(p,choice){
    if(![0,1].includes(choice)||!pairQuestion(p))fail("比較回答が不正です。");
    const side=p.worst?1-choice:choice;
    p.nodes[p.node]=p.nodes[p.node*2+side];
    pairAdvance(p);return p;
}
function pairAnswer(p,choice){
    return pairStep({...p,nodes:p.nodes.slice(),pending:p.pending.slice(),extracted:p.extracted.slice()},choice);
}
// Replay only small integer answers, never trust a serialized result.
function pairRestore(ids,k,answers=[]){
    const p=pairCreate(ids,k);
    if(!Array.isArray(answers)||answers.length>pairBound(ids.length,k))fail("比較履歴が不正です。");
    for(const answer of answers)pairStep(p,answer);return p;
}
function pairBound(n,k){
    if(!k||k===n)return 0;
    return n-1+(Math.min(k,n-k)-1)*Math.ceil(Math.log2(n));
}
function applyPairFinal(b,action,unavailable){
    const plan=pairPlan(b,unavailable,action.includeHeld===undefined?false:action.includeHeld);
    if(plan.reason)fail(plan.reason);
    if(!Array.isArray(action.ids)||JSON.stringify(action.ids)!==JSON.stringify(plan.ids)||action.need!==plan.need||
        JSON.stringify(action.fixed)!==JSON.stringify(plan.fixed))fail("比較候補が変更されています。最初から比較してください。");
    const p=pairRestore(plan.ids,plan.need,action.answers);
    if(pairQuestion(p))fail("比較がまだ完了していません。");
    const w=structuredClone(b.workspace),before=selectionSnapshot(w),keep=new Set([...plan.fixed,...p.rank]);
    for(const id of plan.ids)w.states[id]=keep.has(id)?"selected":"held";
    w.selectedOrder=w.selectedOrder.filter(id=>keep.has(id));
    const existing=new Set(w.selectedOrder);
    for(const id of plan.ids)if(keep.has(id)&&!existing.has(id))w.selectedOrder.push(id);
    if(w.round&&w.mode==="deep"&&!w.round.dirty)w.round.phase="adjust";
    else if(w.round&&w.mode==="easy")w.round.dirty=true;
    return commitOperation(b,w,before);
}
function completionInfo(b,unavailable=[]){
    const p=progress(b,unavailable);
    return {...p,missing:Math.max(0,p.goal-p.count),excess:Math.max(0,p.count-p.goal),canComplete:p.count>0&&p.count<=p.goal};
}
function finish(b,{unavailable=[],at=S.now()}={}){
    requireEditable(b);
    const info=completionInfo(b,unavailable);
    if(!info.count)fail("完成には1曲以上の選択が必要です。");
    if(info.excess)fail("目標曲数を超えています。選択曲数を減らすか目標を変更してください。");
    const blocked=availability(b,unavailable);
    const targets=b.targets.map(t=>blocked.has(t.id)&&!t.removedAt?{...t,removedAt:at}:t);
    const workspace=structuredClone(b.workspace);
    // Completed snapshot preserves the workspace, including holds, exclusions and undo.
    const result={completedAt:at,targets:structuredClone(targets),workspace:structuredClone(workspace),
        ...(b.record.lastCatalogReview?{lastCatalogReview:structuredClone(b.record.lastCatalogReview)}:{})};
    return revise(b,{record:{status:"completed",completedAt:at,editing:false},targets,workspace,result,at});
}
function beginEdit(b){
    if(b.record.status!=="completed")fail("完成済みセレクションではありません。");
    if(b.record.editing)return b;
    return revise(b,{record:{editing:true}});
}
function cancelEdit(b){
    if(b.record.status!=="completed"||!b.record.editing)fail("再編集の途中ではありません。");
    const record={...b.record,editing:false};
    if(b.result.lastCatalogReview)record.lastCatalogReview=structuredClone(b.result.lastCatalogReview);
    else delete record.lastCatalogReview;
    return revise({...b,record},{workspace:structuredClone(b.result.workspace),targets:structuredClone(b.result.targets)});
}
function copyBundle(b,{name:label,at=S.now()}={}){
    // Manager duplication copies the published version, not unfinished edits.
    const source=b.record.status==="completed"?(b.record.editing?cancelEdit(b):b):b;
    const copy=structuredClone(source);
    copy.record={...copy.record,id:S.uid(),revision:S.uid(),name:name(label??S.derivedName(source.record.name,"（複製）")),favorite:false,createdAt:at,updatedAt:at,lastOpenedAt:null};
    return validateBundle(copy);
}
function finishCopy(b,{name:label,unavailable=[],at=S.now()}={}){
    if(b.record.status!=="completed"||!b.record.editing)fail("完成済み結果の再編集中に利用できます。");
    const completed=finish(b,{unavailable,at});
    return {original:cancelEdit(b),copy:copyBundle(completed,{name:label,at})};
}
function resultRows(b){
    if(b.record.status!=="completed"||!b.result)fail("完成済みセレクションを選択してください。");
    const map=new Map(b.result.targets.map(t=>[t.id,t]));
    return b.result.workspace.selectedOrder.map(id=>map.get(id));
}
function breakdown(rows){
    const units=Object.fromEntries(unitNames().map(u=>[u,0])),types={original:0,cover:0},years={};
    for(const t of rows){units[t.unit]++;types[t.isOriginal?"original":"cover"]++;const y=t.publishedDate.slice(0,4);years[y]=(years[y]||0)+1;}
    return {units,types,years};
}
function compare(a,b){
    const A=resultRows(a),B=resultRows(b),ak=new Set(A.map(t=>t.id)),bk=new Set(B.map(t=>t.id));
    const common=A.filter(t=>bk.has(t.id)),aOnly=A.filter(t=>!bk.has(t.id)),bOnly=B.filter(t=>!ak.has(t.id)),union=common.length+aOnly.length+bOnly.length;
    if(!union)fail("比較対象の楽曲がありません。");
    return {aCount:A.length,bCount:B.length,common,aOnly,bOnly,union,rate:common.length/union*100,aStats:breakdown(A),bStats:breakdown(B)};
}
function catalogPlan(b,songs,mode,at=S.now()){
    const fresh=targetRows(songs,mode,at),f=filters(b.record.creationFilters),present=new Map(fresh.map(t=>[t.id,t])),old=new Map(b.targets.map(t=>[t.id,t]));
    const allowed=b.record.sourceScope?new Set(b.record.sourceScope):null;
    return {add:fresh.filter(t=>!old.has(t.id)&&matches(t,f)&&(!allowed||allowed.has(t.id))),restore:fresh.filter(t=>old.get(t.id)?.removedAt),
        remove:b.targets.filter(t=>!t.removedAt&&!present.has(t.id))};
}
function reviewCatalog(b,{songs,mode,includeNew=false,sourceMetadata={},at=S.now()}){
    requireEditable(b);
    if(typeof includeNew!=="boolean")fail("更新方法が不正です。");
    const p=catalogPlan(b,songs,mode,at),removed=new Set(p.remove.map(t=>t.id)),restore=new Set(p.restore.map(t=>t.id));
    // Retain original title and state. Restoring a past target is explicit, as is adding new tracks.
    const targets=b.targets.map(t=>removed.has(t.id)?{...t,removedAt:at}:includeNew&&restore.has(t.id)?{...t,removedAt:null}:t);
    if(includeNew)targets.push(...p.add);
    const workspace=structuredClone(b.workspace);
    if(includeNew&&(p.add.length||p.restore.length)){
        // Restoring an older undo snapshot must not silently omit newly admitted songs.
        for(const entry of [...workspace.undo,...workspace.redo])if(entry.round)entry.round.dirty=true;
        if(workspace.round){workspace.round.dirty=true;workspace.stage=stageFor(workspace);}
    }
    return revise(b,{record:{lastCatalogReview:{at,mode,metadata:metadata(sourceMetadata)}},workspace,targets,at});
}
function ordered(rows,{query="",filter="all",sort="updatedAt",favoriteOnly=false}={}){
    const q=normalize(query).trim();
    return rows.filter(r=>(!q||normalize(r.name).includes(q))&&(filter==="all"||r.status===filter)&&(!favoriteOnly||r.favorite))
      .sort((a,b)=>(sort==="selected"?b.counts.selected-a.counts.selected:String(b[sort==="createdAt"?"createdAt":"updatedAt"]).localeCompare(String(a[sort==="createdAt"?"createdAt":"updatedAt"])))||a.id.localeCompare(b.id));
}
window.MusicSelectionState=Object.freeze({LIMIT,VERSION,HISTORY_LIMIT,PAGE_SIZE,SONG_STATES,name,modeLabel,filters,matches,targetRows,goal,required,goalSpec,search,viewOptions,songState,visibleRows,progress,roundStats,pageIds,operate,drawPlan,randomFinal,pairPlan,pairCreate,pairQuestion,pairAnswer,pairRestore,pairBound,completionInfo,finish,beginEdit,cancelEdit,copyBundle,finishCopy,resultRows,breakdown,compare,editable,capacity,counts,create,sourceIds,validateBundle,revise,configure,catalogPlan,reviewCatalog,ordered});
})();
