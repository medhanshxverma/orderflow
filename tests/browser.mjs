// Executed on remote Linux. QA never requires opening a local browser window.
import {orbitChecks} from './orbit-browser.mjs';
import {verifyQuantRoute} from '../quant/verify_browser.mjs';
import {chromium,firefox,webkit} from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import {mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const out='build/qa';mkdirSync(out,{recursive:true});
const report={runs:[],accessibility:[],timing:{},viewports:[],overflows:[]},errors=[];
for(const [name,engine] of Object.entries({chromium,firefox,webkit})){
 const browser=await engine.launch();
 try{
  const context=await browser.newContext({viewport:{width:1440,height:1000}});
  const page=await context.newPage();
  page.setDefaultTimeout(12000);
  page.on('pageerror',error=>errors.push(name+' '+error.message));
  const origin='http://127.0.0.1:8080/';
  await page.goto(origin);await page.waitForSelector('.hero-network .orbit-scene');await page.evaluate(()=>document.fonts.ready);assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');assert.ok(await page.evaluate(()=>document.fonts.check('600 30px Sora')));
  await page.screenshot({path:out+'/'+name+'-desktop.png'});
  if(name==='chromium'){
   report.timing=await page.evaluate(()=>({navigation:performance.getEntriesByType('navigation')[0].toJSON(),resources:performance.getEntriesByType('resource').map(r=>({name:new URL(r.name).pathname,bytes:r.transferSize,duration:r.duration}))}));
   async function audit(route){const data=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();report.accessibility.push({route,violations:data.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>n.target)}))});}
   await audit('overview-midnight');await page.screenshot({path:out+'/desktop-dark.png'});await page.click('#theme');await audit('overview-daylight');await page.click('#theme');
   await page.setViewportSize({width:1200,height:700});await page.screenshot({path:out+'/orbit-social.png',clip:{x:0,y:0,width:1200,height:630}});
   for(const width of [320,390,768,1280,1440,1920]){
    await page.setViewportSize({width,height:870});if(width===390)await page.screenshot({path:out+'/mobile.png',fullPage:true});
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);if(overflow)report.overflows.push({route:'overview',width,elements:await page.evaluate(()=>[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).slice(0,16).map(e=>e.tagName+'.'+e.className))});
   }
   for(const theme of ['dark','light']){
    if(theme==='light')await page.click('#theme');
    for(const width of [320,390,768,1280,1440,1920]){
     await page.setViewportSize({width,height:870});
     const actual=await page.evaluate(()=>document.documentElement.scrollWidth);
     assert.ok(actual<=width+1);
     report.viewports.push({theme,width,actual});
     await page.screenshot({path:out+'/overview-'+theme+'-'+width+'.png'});
    }
   }
   await page.click('#theme');
   const touch=await browser.newPage({viewport:{width:320,height:844},hasTouch:true});
   await touch.goto(origin+'#floor-preview');
   await touch.locator('.order-picker summary').tap();
   const selected=await touch.locator('#floororder').inputValue();
   await touch.locator('#floorinspect').tap();
   await touch.getByText('OFX · synthetic order '+selected).waitFor();
   await touch.locator('#dna-prev').tap();await touch.locator('#dna-next').tap();
   await touch.screenshot({path:out+'/touch-order-dna.png'});
   await touch.close();
   await page.setViewportSize({width:1280,height:900});
  }
  await orbitChecks(page,origin,out,name==='chromium');
  await page.goto(origin+'#floor-preview');await page.click('#quick');await page.waitForFunction(()=>document.querySelector('#caption')?.textContent.includes('Bought'));
  await page.click('a[href="#exchange"].primary');await page.waitForSelector('#levels button');
  if(name==='chromium')await page.screenshot({path:out+'/exchange.png'});
  await page.click('#ticket button');await page.waitForFunction(()=>document.querySelector('#notice')?.textContent.includes('Order '));
  await page.locator('#levels button').first().click();await page.waitForSelector('#dnastep');await page.selectOption('#dnastep',{index:0});await page.click('#dismiss');
  await page.click('#fork');await page.waitForFunction(()=>document.querySelector('#branchstats')?.textContent.includes('Hypothetical'));
  await page.click('#step');await page.click('#returnbook');await page.click('#toggledepth');await page.click('#reset');
  await page.keyboard.press('Control+k');await page.fill('#query','liquidity');await page.click('[data-route="replay"]');await page.waitForSelector('[data-c="step"]');
  await page.locator('[data-c="step"]').click();await page.locator('[data-c="fork"]').click();await page.waitForSelector('#ticket');
  await page.goto(origin+'#workspace');await page.click('#save');await page.click('#load');await page.waitForSelector('#levels');
  await page.goto(origin+'#lab');await page.selectOption('#scenario','5');await page.fill('#parameter','50');await page.click('#run');assert.match(await page.locator('#outcome').innerText(),/insufficient liquidity/);
  await page.selectOption('#scenario','8');await page.click('#startTrial');await page.waitForFunction(()=>document.querySelector('#outcome')?.textContent.includes('zero discrepancies'));
  for(const route of ['quant','strategy','derivatives','risk','trading','network','engine','journal','settings','about']){
   await page.goto(origin+'#'+route);await page.waitForSelector('main h1');assert.doesNotMatch(await page.locator('main h1').innerText(),/unavailable|Unable to open/i);
   if(['quant','strategy','derivatives','risk'].includes(route))await verifyQuantRoute(page,route);
   if(route==='journal'){await page.locator('.paper summary').nth(2).click();await page.getByText(/Accuracy was 74.80% and macro F1 was 0.2853/).waitFor();}
   if(route==='trading'){await page.getByRole('button',{name:'Preview ticket'}).click();await page.locator('[data-action="confirm"]').click();await page.waitForFunction(()=>document.querySelector('[data-field="fills"]')?.textContent.includes('Counterparty'));}
   if(route==='network'){await page.locator('[data-action="next"]').click();}
   if(route==='engine'){await page.selectOption('#workload','cancel');await page.waitForSelector('#benchresult table');await page.locator('.of-perf [data-for=section]').selectOption({index:1});await page.locator('.of-perf [data-for=scale]').selectOption('relative');}
   if(name==='chromium'){
    if(['replay','derivatives','trading','quant'].includes(route))await page.screenshot({path:out+'/'+route+'.png'});
    const audit=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();report.accessibility.push({route,violations:audit.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>n.target)}))});
    await page.setViewportSize({width:390,height:850});await page.waitForTimeout(150);
    if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2))report.overflows.push(route+' 390');
    await page.setViewportSize({width:1280,height:900});
   }
  }
  await page.goto(origin+'mini.html');await page.click('#consume');await page.getByText('Filled 12 against #41.').waitFor();await page.goto(origin);
  await page.click('#analyst');await page.click('[data-q="spread"]');await page.waitForFunction(()=>document.querySelector('#answer')?.textContent.includes('orbit-41'));await page.click('#dismiss');
  report.runs.push({browser:name,version:browser.version(),status:'passed'});
 }catch(e){report.runs.push({browser:name,status:'failed',error:e.message});console.error(name,e.message);}
 finally{await browser.close();writeFileSync(out+'/report.json',JSON.stringify({...report,errors},null,2));}
}
console.log(JSON.stringify({runs:report.runs,errors,overflows:report.overflows}));
if(report.overflows.length||report.accessibility.some(a=>a.violations.length)||errors.length||report.runs.some(r=>r.status!=='passed'))process.exitCode=1;

