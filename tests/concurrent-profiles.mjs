// Pressure test using separate disposable renderer profiles, not shared-vault editing.
import assert from "node:assert/strict";
import { withApp } from "./app-fixture.mjs";

const sessions = [];
async function addWindow() {
  await withApp(async c => {
    const files = Array.from({length:30},(_,n)=> "Doc-"+n+".md");
    for (const name of files) await c.write(name,"# "+name+"\n\n"+"Teste de leitura. ".repeat(200));
    await c.launch();
    sessions.push(c);
    if (sessions.length === 3) return addWindow();
    for (const count of [2,20,30]) {
      for (const file of files.slice(0,count)) await c.open(file);
      await c.page.bringToFront();
      const times = await c.page.evaluate(async names => {
        const samples = [];
        for (let n=0;n<30;n++) {
          const start=performance.now();
          const name = names[n%2];
          document.querySelector('nav [title="'+name+'"]').click();
          do {
            await new Promise(requestAnimationFrame);
            if (performance.now()-start>5000) throw Error("Abertura lenta: "+name);
          } while (document.querySelector(".tab-item.active .tab-trigger")?.title!==name ||
            !document.querySelector(".paper h1")?.textContent.includes(name));
          samples.push(performance.now()-start);
        }
        return samples.sort((a,b)=>a-b);
      },files);
      assert.equal(await c.page.locator(".universal-tools [data-command=reset]").count(),1);
      console.log(JSON.stringify({profiles:sessions.length,tabs:count,median:times[14],p95:times[28]}));
    }
    if (sessions.length<4) await addWindow();
    for (const name of files) assert.equal(await c.read(name),"# "+name+"\n\n"+"Teste de leitura. ".repeat(200));
  });
}
await addWindow();
