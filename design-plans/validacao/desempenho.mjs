import electron from "electron";
// Uso: node design-plans/validacao/desempenho.mjs
// O binário precisa respeitar SOLARIS_PROFILE, como nos testes do projeto.
import { _electron } from "playwright-core";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { Vault } from "../../desktop/vault.cjs";
const out = fileURLToPath(new URL("evidencias/desempenho.json",import.meta.url));
const exe = process.env.SOLARIS_BINARY || electron;
const report = {cpu:os.cpus()[0].model,GiB:os.totalmem()/2**30,node:process.version,medidas:[]};
const fmt = n => String(n).padStart(5,"0");
const median = v => [...v].sort((a,b)=>a-b)[Math.floor(v.length/2)];
async function sample(n){
  const profile = await fs.mkdtemp(path.join(os.tmpdir(),"solaris-amostra-"));
  const vault = path.join(profile,"Meu caderno");
  const row={notas:n,pastas:n/50,inicio:[],lista:[],buscaIndice:[],backlinks:[],troca:[],tecla:[],teclaSemLateral:[],buscaUI:[]};
  let app;
  try{
    await fs.mkdir(vault);
    for(let d=0;d<n/50;d++){
      const dir=path.join(vault,"Pasta"+fmt(d));
      await fs.mkdir(dir);
      await Promise.all(Array.from({length:50},(_,i)=>{
        const idx=d*50+i;
        const body="# Nota"+fmt(idx)+"\n\n"+"Texto de referência para comparação de desempenho.\n\n".repeat(19)+(idx===n-1?"\n[[Nota00000]] termo0 termo1 termo2 termo3 termo4\n":"");
        row.bytesPorNota=Buffer.byteLength(body);
        return fs.writeFile(path.join(dir,"Nota"+fmt(idx)+".md"),body);
      }));
    }
    for(let k=0;k<5;k++){
      const start=performance.now();
      app=await _electron.launch({executablePath:exe,args:process.env.SOLARIS_BINARY ? [] : [process.cwd()],env:{...process.env,SOLARIS_PROFILE:profile},timeout:30000});
      const p=await app.firstWindow();
      p.setDefaultTimeout(25000);
      await p.waitForFunction(()=> document.querySelector(".prose h1")?.textContent==="Nota00000" && !document.querySelector(".new-note").disabled);
      await p.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok()))));
      row.inicio.push(Math.round(performance.now()-start));
      if (k<4){await app.close(); app=null;continue;}
      report.versao=await app.evaluate(({app})=>app.getVersion());
      row.linhas=await p.locator(".entry-row").count();
      row.dom=await p.locator("*").count();
      await delay(300);
      // Cronômetro do renderer, do acionamento até 2 rAF após o estado-alvo.
      for (let j=0;j<5;j++){
        row.troca.push(await p.evaluate(async target=>{
          const el=document.querySelector('[title="Pasta00000/'+target+'.md"]');
          const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>resolve()));
          const start=performance.now();
          el.click();
          do{await frame(); if(performance.now()-start>12000)throw Error("troca");}
          while(document.querySelector(".prose h1")?.textContent!==target);
          await frame();
          return Math.round(performance.now()-start);
        },'Nota'+fmt(1-j%2)));
      }
      await p.getByRole("button",{name:"Editar",exact:true}).click();
      await p.locator("textarea.editor").focus();
      for(const target of [row.tecla,row.teclaSemLateral]){
        if(target===row.teclaSemLateral) await p.locator('[aria-label="Alternar barra lateral"]').click();
        await delay(300);
        for(let j=0;j<11;j++){
          await p.evaluate(()=>{window.nextInput=new Promise(ok=>document.querySelector("textarea.editor").addEventListener("input",()=>{
            const s=performance.now();
            requestAnimationFrame(()=>requestAnimationFrame(()=>ok(Math.round(performance.now()-s))));
          },{once:true,capture:true}));});
          await p.locator("textarea.editor").press("a");
          target.push(await p.evaluate(()=>window.nextInput));
        }
        await delay(650);
      }
      await p.locator('[aria-label="Alternar barra lateral"]').click();
      await p.locator('.search-mode-row button').last().click();
      const field=p.locator(".search input");
      for(let j=0;j<5;j++){
        await p.evaluate(()=>{document.querySelector(".search input").addEventListener("input",()=>{window.s=performance.now()},{capture:true,once:true});});
        const q='termo'+j;
        await field.fill(q);
        await p.waitForFunction(w=>document.querySelector(".search-hit")?.innerText.includes(w),q);
        row.buscaUI.push(await p.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>ok(Math.round(performance.now()-window.s))))));
        await field.fill("");
        await p.locator(".search-hit").waitFor({state:"detached"});
      }
    }
    await app.close();app=null;
    const v=new Vault(vault);
    const since=performance.now();
    v.index.start(await v.list());
    await v.index.sync();
    row.indiceMs = Math.round(performance.now()-since);
    for(let j=0;j<5;j++){
      for (const [key,fn,count] of [
        ["lista",()=>v.list(),n+n/50],
        ["buscaIndice",()=>v.searchContent("termo"+j),1],
        ["backlinks",()=>v.backlinks("Pasta00000/Nota00000.md"),1]]){
        const t=performance.now();const res=await fn();row[key].push(Math.round(performance.now()-t));
        if(res.length!==count)throw Error(key+":"+res.length);
      }
    }
    v.index.stop();
    row.medianasMs=Object.fromEntries(Object.entries(row).filter(([,v])=>Array.isArray(v)).map(([k,v])=>[k,median(v)]));
    console.log(n,row.medianasMs,row.dom);
    report.medidas.push(row);
    await fs.writeFile(out,JSON.stringify(report,null,2)+"\n");
  }finally{
    await app?.close();
    await fs.rm(profile,{recursive:true,force:true});
  }
}
for (const n of [50,1000,5000])await sample(n);
