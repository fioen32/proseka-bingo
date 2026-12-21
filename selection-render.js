(() => {
"use strict";
const I=MusicSelectionImage;
const cached=new Map();
function loadImage(row){
    const key=MusicData.jacketUrl(row);
    if(cached.has(key)){const p=cached.get(key);cached.delete(key);cached.set(key,p);return p;}
    const promise=new Promise(resolve=>{
        const img=new Image();let done=false;
        const finish=value=>{if(done)return;done=true;clearTimeout(timer);img.onload=null;img.onerror=null;resolve(value);};
        const timer=setTimeout(()=>finish(null),12000);
        img.onload=()=>finish(img.naturalWidth&&img.naturalHeight?img:null);img.onerror=()=>finish(null);
        img.src=key;
    });
    cached.set(key,promise);if(cached.size>64)cached.delete(cached.keys().next().value);
    promise.then(v=>{if(!v&&cached.get(key)===promise)cached.delete(key);});return promise;
}
function draw(canvas,plan,page,bundle,other,images=[]){
    const {width:W,height:H,settings:s}=plan,p=plan.pages[page],pal=I.palette(s),f=s.flags;
    canvas.width=W;canvas.height=H;const ctx=canvas.getContext("2d");if(!ctx)throw Error("画像生成に対応していません。");
    const box=(x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h);};
    const font=(size,bold)=>{ctx.font=(bold?"700 ":"500 ")+size+'px "Noto Sans JP","Yu Gothic",Meiryo,sans-serif';ctx.textBaseline="top";};
    function txt(value,x,y,size,max,bold=false,color=pal.fg,align="left"){
        font(size,bold);ctx.fillStyle=color;ctx.textAlign=align;if(pal.mixed&&typeof ctx.strokeText==="function"){ctx.strokeStyle=pal.card;ctx.lineWidth=Math.max(2,size/10);ctx.lineJoin="round";ctx.strokeText(String(value),x,y,Math.max(1,max));}ctx.fillText(String(value),x,y,Math.max(1,max));
    }
    function wrap(value,width,size,maxLines,bold=false){
        font(size,bold);const chars=Array.from(String(value)),lines=[];let line="";
        for(let i=0;i<chars.length;i++){
            const ch=chars[i];
            if(ctx.measureText(line+ch).width>width&&line){
                lines.push(line);line=ch;
                if(lines.length>=maxLines){let last=lines[maxLines-1];while(last&&ctx.measureText(last+"…").width>width)last=Array.from(last).slice(0,-1).join("");lines[maxLines-1]=last+"…";return lines;}
            }else line+=ch;
        }
        if(line)lines.push(line);return lines;
    }
    const fill=s.theme==="gradient"?(()=>{const g=ctx.createLinearGradient(0,0,W,H);g.addColorStop(0,s.color);g.addColorStop(1,s.color2);return g;})():pal.bg;
    box(0,0,W,H,fill);
    const margin=76,inner=W-2*margin,only=s.type==="jackets"&&!other;
    let y=margin;
    const heading=s.title||(!only?(other?"セレクション比較":bundle.record.name):"");
    if(heading){for(const line of wrap(heading,inner,66,2,true)){txt(line,margin,y,66,inner,true);y+=78;}}
    if(s.subtitle){for(const line of wrap(s.subtitle,inner,34,2)){txt(line,margin,y,34,inner,false,pal.sub);y+=42;}}
    if(other){txt("A： "+bundle.record.name,margin,y,36,inner,true);y+=48;txt("B： "+other.record.name,margin,y,36,inner,true);y+=48;}
    if(f.count&&!only){txt(plan.total+"曲"+(other?"（A） / "+MusicSelectionState.resultRows(other).length+"曲（B）":""),margin,y,40,inner,true,pal.accent);y+=56;}
    if(p.label){txt(p.label+(p.grouped&&f.count?"（"+p.items.length+"曲・このページ）":""),margin,y,40,inner,true,pal.accent);y+=58;}
    const footer=[];
    if(f.date&&!only)footer.push("作成日： "+ChallengeState.jstDay(new Date(bundle.record.createdAt)));
    if(f.site&&!only)footer.push("楽曲ビンゴ feat. プロセカ／非公式ファンサイト");
    if(plan.pages.length>1)footer.push((page+1)+" / "+plan.pages.length+"ページ");
    const bottom=H-margin-footer.length*34-12;
    y+=12;
    if(p.kind==="grid"){
        const n=p.items.length,cols=p.cols,rows=Math.ceil(n/cols),gap=14;
        const details=!only&&s.type!=="jackets";
        const detailLines=details?(Number(f.song)*2+Number(f.unit)+Number(f.credits)*2+Number(f.kind)+Number(f.year)):0;
        const avail=bottom-y;
        // Reserve adequate text height; scale grid to fit both axes.
        let cellW=Math.min((inner-gap*(cols-1))/cols,Math.max(60,(avail-gap*(rows-1))/rows/(1+detailLines*0.095)));
        let labelSize=Math.max(14,Math.min(30,cellW*.085)),textH=detailLines?detailLines*(labelSize+4)+14:0;
        if((cellW+textH)*rows+gap*(rows-1)>avail){
            cellW=Math.max(50,(avail-gap*(rows-1))/rows-textH);labelSize=Math.max(12,Math.min(30,cellW*.085));textH=detailLines?detailLines*(labelSize+4)+14:0;
        }
        const h=cellW+textH,x0=margin+(inner-(cols*cellW+(cols-1)*gap))/2;
        y+=Math.max(0,(avail-(h*rows+gap*(rows-1)))/2);
        for(let i=0;i<n;i++){
            const t=p.items[i],x=x0+(i%cols)*(cellW+gap),top=y+Math.floor(i/cols)*(h+gap);
            box(x,top,cellW,h,pal.card);
            const img=images[i];
            if(img){const d=Math.min(img.naturalWidth,img.naturalHeight),sx=(img.naturalWidth-d)/2,sy=(img.naturalHeight-d)/2;ctx.drawImage(img,sx,sy,d,d,x,top,cellW,cellW);}
            else{box(x,top,cellW,cellW,pal.card);txt("画像なし",x+cellW/2,top+cellW*.45,Math.min(26,cellW*.13),cellW-8,true,pal.sub,"center");}
            let ty=top+cellW+7;
            const line=(v,bold=false,max=1)=>{for(const a of wrap(v,cellW-10,labelSize,max,bold)){txt(a,x+5,ty,labelSize,cellW-10,bold);ty+=labelSize+4;}};
            if(details){if(f.song)line(t.title,true,2);if(f.unit)line(t.unit);if(f.credits){line("詞："+(t.lyricist||"—"));line("曲："+(t.composer||"—"));}if(f.kind)line(t.isOriginal?"書き下ろし":"既存曲");if(f.year)line(t.publishedDate.slice(0,4)+"年");}
        }
    }else if(p.kind==="compare"){
        const m=p.model,barY=y+250;
        txt(m.rate.toFixed(1)+"%",margin,y,148,inner,true,pal.accent);
        txt(m.common.length+" / "+m.union+"曲（共通曲 / 和集合）",margin,y+174,42,inner);
        let x=margin;
        const data=[["Aのみ",m.aOnly.length,"#8196c7"],["共通",m.common.length,"#38ad99"],["Bのみ",m.bOnly.length,"#b38aca"]];
        for(const [label,n,c] of data){const w=inner*n/m.union;box(x,barY,w,48,c);x+=w;}
        for(let i=0;i<data.length;i++){
            const [label,n,c]=data[i],lx=margin+i*inner/3;box(lx,barY+88,22,22,c);txt(label,lx+34,barY+80,36,inner/3-45,true);txt(n+"曲",lx,barY+134,62,inner/3-30,true);
        }
        txt("選曲内訳・各楽曲一覧は次のページ",margin,barY+260,34,inner,false,pal.sub);
    }else{
        const n=p.lines.length,rowH=Math.min(85,(bottom-y)/Math.max(1,n));
        if(!n)txt("表示する内訳がありません",margin,y+20,36,inner);
        for(const [label,a,b] of p.lines){
            box(margin,y,inner,rowH-7,pal.card);
            txt(label,margin+18,y+12,Math.min(34,rowH*.5),inner*.65-30,true);
            txt(b===undefined?a+"曲":a+" / "+b+"曲",W-margin-18,y+12,Math.min(34,rowH*.5),inner*.33,true,pal.accent,"right");y+=rowH;
        }
    }
    let fy=bottom+12;for(const line of footer){txt(line,margin,fy,24,inner,false,pal.sub);fy+=34;}
}
async function render(canvas,plan,page,bundle,other,{isCurrent=()=>true}={}){
    const p=plan.pages[page];if(!p)throw Error("画像ページが不正です。");
    draw(canvas,plan,page,bundle,other);
    const images=p.kind==="grid"?await Promise.all(p.items.map(loadImage)):[];
    if(!isCurrent())return null;
    draw(canvas,plan,page,bundle,other,images);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
    if(!isCurrent())return null;if(!blob)throw Error("PNGの作成に失敗しました。");
    return {blob,missing:images.filter(x=>!x).length};
}
window.MusicSelectionRender=Object.freeze({draw,render});
})();
