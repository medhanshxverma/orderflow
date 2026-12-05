import AxeBuilder from '@axe-core/playwright';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
export async function orbitChecks(page,origin,out,deep){
 await page.goto(origin+'#theatre');await page.waitForFunction(()=>document.querySelector('#orbit-clock')?.textContent.includes('step'));
 await page.locator('[data-action=step]').click();await page.waitForFunction(()=>document.querySelector('#orbit-clock')?.textContent.includes('step 201'));
 await page.locator('[data-opt=actor]').selectOption('maker-1');await page.locator('#orbit-inspector').getByRole('heading',{name:'maker-1'}).waitFor();
 if(deep){await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));await page.screenshot({path:out+'/orbit-theatre.png'});}
 await page.goto(origin+'#time');await page.locator('[data-action=capture]').click();await page.getByText(/^Captured /).waitFor();
 await page.locator('[data-action=step]').click();await page.waitForFunction(()=>document.querySelector('#orbit-clock')?.textContent.includes('202'));
 await page.locator('[data-action=restore]').click();await page.waitForFunction(()=>document.querySelector('#orbit-clock')?.textContent.includes('201'));
 await page.goto(origin+'#orbit-floor');await page.locator('#human-ticket button').click();await page.locator('#send-human').click();await page.getByText('Instruction delivered through the simulation scheduler.').waitFor();
 await page.goto(origin+'#causal');await page.locator('.cause-graph button').first().click();await page.locator('#event-query').fill('trade');await page.locator('#event-results button').first().waitFor();
 if(deep){
  for(const route of ['pulse','sculpture','capital','atlas','scenarios','parallel','matrix','arena','workbench','observatory','protocol','packets','latency','notebook']){
   await page.goto(origin+'#'+route);await page.waitForFunction(()=>document.querySelector('#orbit-content')?.textContent.trim().length>60);await page.waitForTimeout(150);
   assert.doesNotMatch(await page.locator('main').innerText(),/Unable to open this view|Could not initialize/);
   if(['atlas','arena','packets','sculpture'].includes(route))await page.screenshot({path:out+'/orbit-'+route+'.png'});
   for(const width of [320,390,768]){await page.setViewportSize({width,height:850});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),route+' horizontal overflow '+width);}
   await page.setViewportSize({width:1280,height:900});
  }
  await page.goto(origin+'#notebook');await page.locator('#nb-create [name=question]').fill('Which orders filled?');await page.locator('#nb-create button').click();await page.getByText('Checkpoint saved.').waitFor();
  await page.locator('#nb-list summary').first().click();await page.locator('[data-do=Duplicate]').click();assert.equal(await page.locator('#nb-list > details').count(),2);
  await page.goto(origin+'#theatre');await page.locator('[data-action=exhibit]').click();await page.getByRole('button',{name:'Exit exhibition'}).click();
  for(const kind of ['svg','png','json','csv','md']){
   await page.locator('[data-opt=format]').selectOption(kind);
   const [download]=await Promise.all([page.waitForEvent('download',{timeout:12000}),page.locator('[data-action=export]').click()]);
   const body=readFileSync(await download.path());assert.ok(body.length>50);assert.ok(download.suggestedFilename().endsWith('.'+kind));
   if(kind==='png')assert.equal(body.readUInt32BE(0),0x89504e47);if(kind==='svg')assert.match(body.toString(),/<metadata/);if(kind==='json')assert.ok(JSON.parse(body).configuration);
  }
  const audits=[];for(const theme of ['dark','light']){if(await page.locator('html').getAttribute('data-theme')!==theme)await page.click('#theme');for(const route of ['theatre','orbit-floor','causal','pulse','sculpture','capital','time','atlas','parallel','matrix','arena','workbench','observatory','protocol','packets','latency','notebook','reports']){
   await page.goto(origin+'#'+route);await page.waitForFunction(()=>document.querySelector('#orbit-content')?.textContent.trim().length>55);await page.waitForTimeout(100);
   const scan=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze();audits.push({route,theme,violations:scan.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))}))});writeFileSync(out+'/orbit-accessibility.json',JSON.stringify(audits,null,2));
  }}if(await page.locator('html').getAttribute('data-theme')!=='dark')await page.click('#theme');assert.ok(audits.every(a=>!a.violations.length),'Orbit accessibility checks; see orbit-accessibility.json');
  await page.goto(origin+'#theatre');await page.locator('[data-action=back]').click();await page.waitForFunction(()=>document.querySelector('#orbit-clock')?.textContent.includes('step'));
  const metrics=await page.evaluate(async()=>{
   const {orbitScene}=await import('./orbit/scene.mjs'),{recording}=await import('./orbit/session.mjs'),v=(await recording()).view;
   const ns=[],frame=[],root=document.createElement('div');root.style.cssText='position:fixed;top:0;left:0;width:640px';document.body.append(root);
   for(let i=0;i<30;i++){const start=performance.now();root.innerHTML=orbitScene(v,{pan:i});root.getBoundingClientRect();ns.push(performance.now()-start);const t=performance.now();await new Promise(requestAnimationFrame);frame.push(performance.now()-t);}root.remove();return {source:'Chromium remote runner, 30 DOM updates and animation callbacks; forced layout; paused recording',drawMs:ns,callbackMs:frame,heapBytes:performance.memory?.usedJSHeapSize??null};
  });writeFileSync(out+'/orbit-render.json',JSON.stringify(metrics,null,2));
 }
}
