import electron from "electron";
import { _electron } from "playwright-core";
import { PDFDocument } from "pdf-lib";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const out=fileURLToPath(new URL("evidencias",import.meta.url));
const exe=process.env.SOLARIS_BINARY || electron;
const profile=await fs.mkdtemp(path.join(os.tmpdir(),"solaris-casos-"));
const A=path.join(profile,"Meu caderno"), B=path.join(profile,"Caderno B"), C=path.join(profile,"outro","Meu caderno");
const res={};
let app,p;
try{
  for(const [dir,title] of [[A,"Projeto A"],[B,"Projeto B"],[C,"Projeto C"]]){
    await fs.mkdir(dir,{recursive:true});
    await fs.writeFile(path.join(dir,"Indice.md"),"# "+title+"\n");
  }
  const pdf=await PDFDocument.create();
  for(let j=1;j<=30;j++)pdf.addPage([550,740]).drawText("Página "+j,{x:60,y:644,size:20});
  await fs.writeFile(path.join(A,"Caderno.pdf"),await pdf.save());
  for(const count of [10,100]){
    await fs.writeFile(path.join(A,"Mapa"+count+".sboard"),JSON.stringify({layout:"canvas",nodes:Array.from({length:count},(_,i)=>({id:"n"+i,type:"markdown",x:36+340*(i%10),y:36+260*Math.floor(i/10),width:320,height:240,text:"### Projeto "+i+"\n\n- [ ] Pendência",title:"Amostra "+i})),edges:[]}));
  }
  app=await _electron.launch({executablePath:exe,args:process.env.SOLARIS_BINARY ? [] : [process.cwd()],env:{...process.env,SOLARIS_PROFILE:profile}});
  assert.equal(await app.evaluate(({app})=>app.getPath("userData")),profile);
  p=await app.firstWindow();
  p.setDefaultTimeout(12000);
  const btn=name=>p.getByRole("button",{name,exact:true});
  const open=async name=>{await p.locator("nav").getByTitle(name,{exact:true}).click();await p.waitForFunction(n=>document.querySelector('.tab-item.active .tab-trigger')?.title===n,name);await delay(220)};
  await p.locator(".prose h1").waitFor();
  await open("Caderno.pdf");
  await p.waitForFunction(()=>document.querySelector(".pdf-page-canvas")?.width>300);
  await delay(400);
  const status=()=>p.evaluate(()=>{
    const els=[...document.querySelectorAll("canvas.pdf-page-canvas")].filter(c=>c.width>300);
    return {total:els.length,pixels:els.reduce((n,el)=>n+el.width*el.height,0),dpr:devicePixelRatio};
  });
  res.pdfAntes=await status();
  for(let j=1;j<=30;j++){
    await p.locator('[data-page="'+j+'"]').first().evaluate(el=>el.scrollIntoView({block:"center"}));
    await delay(85);
  }
  await delay(450);
  res.pdfDepois=await status();
  await open("Indice.md");
  for (const count of [10,100]){
    const m={tempos:[]};
    for(let i=0;i<5;i++){
      const r=await p.evaluate(async n=>{
        const row=document.querySelector('nav [title="Mapa'+n+'.sboard"]');
        const frame=()=>new Promise(ok=>requestAnimationFrame(()=>ok()));
        const s=performance.now();
        row.click();
        do{await frame();if(performance.now()-s>12000)throw Error("abrir quadro");}
        while(document.querySelectorAll(".board-box").length!==n);
        const area=document.querySelector(".board-viewport").getBoundingClientRect();
        const pending=()=>[...document.querySelectorAll(".board-box:not(:has(.prose))")].some(el=>{
          const r=el.getBoundingClientRect();
          return r.x<area.right&&r.y<area.bottom&&r.right>area.left&&r.bottom>area.top;
        });
        while(pending()){await frame();if(performance.now()-s>12000)throw Error("prévia visível");}
        await frame();
        const time=Math.round(performance.now()-s);
        const vp=document.querySelector(".board-viewport").getBoundingClientRect();
        const visible=[...document.querySelectorAll(".board-box")].filter(box=>{const r=box.getBoundingClientRect();return r.x<vp.right&&r.y<vp.bottom&&r.right>vp.x&&r.bottom>vp.y});
        return {time,visible:visible.length,rendered:document.querySelectorAll(".board-box .prose").length};
      },count);
      m.tempos.push(r.time);
      m.visiveis=r.visible; m.previas=r.rendered;
      await open("Indice.md");
    }
    res["quadro"+count]=m;
  }
  await btn("Adicionar aos favoritos").click();
  await btn("Aumentar zoom").click();
  const choose=async(dir)=>{
    await app.evaluate(({dialog},dir)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[dir]})},dir);
    await p.locator('.vault').click();
    await p.waitForFunction(n=>document.querySelector(".vault span")?.textContent===n && document.querySelector(".prose h1") && !document.querySelector(".new-note")?.disabled,path.basename(dir));
    await delay(300);
    return {cofre:await p.locator(".vault span").innerText(),tela:await p.locator(".prose h1").innerText(),disco:(await fs.readFile(path.join(dir,"Indice.md"),"utf8")).trim(),favorito:await p.locator(".bookmarks-block").count(),zoom:await btn("Redefinir zoom").innerText()};
  };
  res.trocaAB=await choose(B);
  await p.screenshot({path:path.join(out,"troca.png"),scale:"css"});
  await btn("Atualizar cofre").click();
  await delay(440);
  res.aposAtualizarB=await p.locator(".prose h1").innerText();
  res.trocaBC=await choose(C);
  await btn("Atualizar cofre").click();
  await delay(400);
  res.aposAtualizarC=await p.locator(".prose h1").innerText();
}finally{
  await app?.close();
  await fs.rm(profile,{recursive:true,force:true});
  console.log(JSON.stringify(res));
  await fs.writeFile(path.join(out,"casos.json"),JSON.stringify(res,null,2)+"\n");
}
