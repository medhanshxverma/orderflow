import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const dest='build/paired', scores=[];
mkdirSync(dest,{recursive:true});
const ports={previous:8101,orbit:8102};
for(let trial=1;trial<=3;trial++)for(const edition of trial%2?['previous','orbit']:['orbit','previous'])for(const site of ['orderflow','portfolio']){
    const url='http://127.0.0.1:'+ports[edition]+'/'+site+'/';
    const path=dest+'/'+[edition,site,trial].join('-')+'.json';
    const proc=spawnSync('node_modules/.bin/lighthouse',[url,'--quiet','--only-categories=performance,accessibility','--chrome-flags=--headless --no-sandbox --disable-dev-shm-usage','--output=json','--output-path='+path],{stdio:'inherit'});
    assert.equal(proc.status,0);
    const d=JSON.parse(readFileSync(path));
    assert.ok(!d.runtimeError);
    scores.push({edition,site,trial,environment:d.environment,fetchTime:d.fetchTime,version:d.lighthouseVersion,throttling:d.configSettings.throttling,
        performance:d.categories.performance.score,accessibility:d.categories.accessibility.score,
        metrics:Object.fromEntries(['first-contentful-paint','largest-contentful-paint','cumulative-layout-shift','total-blocking-time','speed-index'].map(k=>[k,d.audits[k].numericValue])),
        mainThread:d.audits['mainthread-work-breakdown'].details.items.map(i=>[i.group,i.duration])});
    writeFileSync(dest+'/scores.json',JSON.stringify(scores,null,2));
}
const browser=await chromium.launch(), probes=[];
try{
for(const edition of ['previous','orbit'])for(const site of ['orderflow','portfolio']){
    const page=await browser.newPage({viewport:{width:390,height:844}});
    const requests=[],workers=[];
    page.on('request',r=>requests.push(r.url()));
    page.on('worker',w=>workers.push(w.url()));
    const start=Date.now();
    await page.goto('http://127.0.0.1:'+ports[edition]+'/'+site+'/');
    let root=page;
    if(site==='portfolio'){
        const iframe=page.locator('iframe[title="OrderFlow miniature matching engine"]');
        await iframe.scrollIntoViewIfNeeded();root=iframe.contentFrame();
    }
    const orbit=site==='orderflow'&&edition==='orbit';const action=root.locator(site==='portfolio'?'#consume':orbit?'.hero-actions .primary':'#quick');
    await action.waitFor();
    await page.waitForTimeout(500);
    const target=site==='portfolio'?page.frames().find(f=>f.url().endsWith('mini.html')):page.mainFrame();
    const resources=await target.evaluate(()=>performance.getEntriesByType('resource').map(r=>({path:new URL(r.name).pathname,bytes:r.transferSize,ms:r.duration})));
    const before={workers:[...workers],wasm:requests.filter(x=>x.endsWith('.wasm')).length,resources,elapsedMs:Date.now()-start};
    const at=Date.now();await action.click();
    if(site==='portfolio')await root.getByText('Filled 12 against #41.').waitFor();
    else if(orbit){await page.locator('[data-action=step]').click();await page.waitForFunction(()=>document.querySelector('#orbit-clock')?.textContent.includes('step 201'));await page.goto('http://127.0.0.1:'+ports[edition]+'/orderflow/#orbit-floor');await page.locator('[data-opt=hub]').selectOption('LUX');await page.locator('[data-opt=type]').selectOption('market');await page.locator('#human-ticket button').click();await page.locator('#send-human').click();await page.getByText('Instruction delivered through the simulation scheduler.').waitFor();assert.ok(await page.evaluate(async()=>{const m=await import('./orbit/session.mjs');return (await m.execute('ledger')).events.some(e=>e.eventType==='trade'&&e.buyerId==='human'&&e.quantity===4);}));}
    else await page.waitForFunction(()=>document.querySelector('#caption')?.textContent.includes('Bought 12'));
    const firstFillMs=Date.now()-at;
    if(edition==='orbit'){assert.equal(before.workers.length,0);assert.equal(before.wasm,0);}
    // Measure fresh compile/instantiate independently of the end-to-end interaction.
    const moduleCost=await target.evaluate(async()=>{
        const bytes=await (await fetch('assets/matcher.wasm')).arrayBuffer();
        const t=performance.now(), compiled=await WebAssembly.compile(bytes),after=performance.now();
        const imports={};for(const dep of WebAssembly.Module.imports(compiled))(imports[dep.module]??={})[dep.name]=()=>0;
        const instance=await WebAssembly.instantiate(compiled,imports);instance.exports._initialize();instance.exports.reset();
        return {bytes:bytes.byteLength,compileMs:after-t,instantiateAndResetMs:performance.now()-after};
    });
    probes.push({edition,site,before,firstFillMs,workersAfter:workers.length,moduleCost});
    await page.close();
}
}finally{await browser.close();writeFileSync(dest+'/probes.json',JSON.stringify(probes,null,2));}
