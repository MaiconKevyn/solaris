import assert from "node:assert/strict";
import { withApp, eventually } from "./app-fixture.mjs";

await withApp(async c => {
  await c.write("Note.md","# Solaris");
  await c.write("Large.csv","x,y\na,b");
  await c.write("Doc.html","<p>Solaris</p>");
  await c.write("Invalid.ipynb","invalid");
  await c.write("Invalid.excalidraw","invalid");
  await c.write("language","en-US",c.profile);
  const p = await c.launch();
  await p.emulateMedia({ colorScheme:"dark", reducedMotion:"reduce" });
  await c.size(780,540);
  const bar = p.locator(".universal-tools");
  const action = name => bar.locator('[data-command="'+name+'"]');
  const reset = action("reset");
  const laser = action("laser");
  for (const file of ["Note.md","Large.csv","Doc.html","Invalid.ipynb","Invalid.excalidraw"]) {
    await c.open(file);
    await laser.waitFor();
    await reset.waitFor();
    await laser.focus();
    for (let i=0;i<8;i++) {
      const focused = await p.evaluate(() => {
        const el=document.activeElement;
        return { label:el.ariaLabel, bar:!!el.closest(".universal-tools"), focus:el.matches(":focus-visible") };
      });
      assert.ok(focused.bar && focused.label,JSON.stringify({file,focused}));
      if (i>0) assert.ok(focused.focus);
      await p.keyboard.press("Tab");
    }
    await laser.focus();
    await p.keyboard.press("Meta+=");
    await eventually(async () => assert.equal(await reset.innerText(),"115%"));
    await p.keyboard.press("Meta+0");
    await eventually(async () => assert.equal(await reset.innerText(),"100%"));
    await p.keyboard.press("l");
    const canvas=p.locator(".board-laser-overlay.active");
    await canvas.waitFor();
    await canvas.focus();
    await p.keyboard.press("ArrowRight");
    await eventually(async () => assert.ok(await canvas.evaluate(c => {
      const pixels=c.getContext("2d").getImageData(0,0,c.width,c.height).data;
      return pixels.some(x=>x>0);
    })));
    await p.keyboard.press("Escape");
    await canvas.waitFor({state:"detached"});
    await c.shot("keyboard-"+file);
    console.log("OK",file);
  }
});
