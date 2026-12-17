(()=>{
"use strict";
function id(){return globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);}
function validBoard(c,draft=false){if(!c||![3,4,5].includes(c.size)||!Array.isArray(c.cells)||c.cells.length!==c.size*c.size)return false;const ids=c.cells.filter(Number.isInteger),f=c.cells.indexOf("FREE");return ids.every(x=>x>0)&&new Set(ids).size===ids.length&&c.cells.every(x=>Number.isInteger(x)||x==="FREE"||(draft&&x===null))&&c.cells.filter(x=>x==="FREE").length<=1&&(f<0||(c.size===4?[5,6,9,10]:[Math.floor(c.cells.length/2)]).includes(f));}
function attempt(){return {id:id(),startedAt:new Date().toISOString(),completedAt:null,marked:[],events:[],undo:[]};}
window.Session={id,validBoard,attempt,getDraft:(id)=>BingoStorage.getDraft(id),getDrafts:()=>BingoStorage.getDrafts(),saveDraft:(d,opts)=>BingoStorage.saveDraft(d,opts),clearDraft:(id)=>{const d=BingoStorage.getDraft(id);if(d)BingoStorage.deleteDraft(d.id,d.revision);}};
})();
