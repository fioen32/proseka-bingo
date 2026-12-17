(() => {
"use strict";
function checkSize(size){ if(![3,4,5].includes(size)) throw new Error("盤面サイズが不正です"); }
function lines(size){ checkSize(size); const a=Array.from({length:size},(_,i)=>i); return [...a.map(r=>a.map(c=>r*size+c)),...a.map(c=>a.map(r=>r*size+c)),a.map(i=>i*size+i),a.map(i=>i*size+size-1-i)]; }
function create(size,free=false){ checkSize(size); const cells=Array(size*size).fill(null); if(free){const choices=size===4?[5,6,9,10]:[Math.floor(size*size/2)]; cells[choices[Math.floor(Math.random()*choices.length)]]="FREE";} return cells; }
function fill(cells,ids){ const used=new Set(cells.filter(x=>x!==null&&x!=="FREE")); const pool=[...new Set(ids)].filter(x=>Number.isInteger(x)&&x>0&&!used.has(x)); const needed=cells.filter(x=>x===null).length; if(pool.length<needed) throw new Error("抽選対象曲が不足しています"); for(let i=pool.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1)); [pool[i],pool[j]]=[pool[j],pool[i]];} return cells.map(x=>x===null?pool.pop():x); }
function analyze(size,cells,marked=[]){checkSize(size); if(cells.length!==size*size) throw new Error("盤面が不正です"); const set=new Set(marked); const hit=i=>cells[i]==="FREE"||(cells[i]!==null&&set.has(cells[i])); const completed=[],reach=[]; for(const line of lines(size)){const missing=line.filter(i=>!hit(i)); if(!missing.length) completed.push(line); else if(missing.length===1) reach.push({line,index:missing[0]});} const total=cells.filter(x=>x!==null&&x!=="FREE").length; const achieved=cells.filter((x,i)=>x!==null&&x!=="FREE"&&hit(i)).length; return {total,achieved,remaining:total-achieved,rate:total?achieved/total:0,completed,reach,allComplete:total>0&&!cells.includes(null)&&achieved===total}; }
window.Bingo=Object.freeze({create,fill,lines,analyze});
})();
