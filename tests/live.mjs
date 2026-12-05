import {chromium} from 'playwright';
import {mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const dir='build/live';mkdirSync(dir,{recursive:true});
const browser=await chromium.launch();const page=await browser.newPage({viewport:{width:1440,height:1000}});
const evidence={sites:[],errors:[],network:[],coldProbes:[]};page.on('requestfailed',r=>evidence.network.push({url:r.url(),error:r.failure()?.errorText}));page.on('response',r=>{if(r.status()>=400)evidence.network.push({url:r.url(),status:r.status()});});page.on('pageerror',e=>evidence.errors.push(e.message));
try{
    const base='https://medhanshxverma.github.io/';
    for(let probe=0;probe<3;probe++){
        const cold=await browser.newPage({viewport:{width:390,height:844}}),net=[],log=[];
        cold.on('requestfailed',r=>net.push([r.url(),r.failure()?.errorText]));
        cold.on('response',r=>{if(r.status()>=400)net.push([r.url(),r.status()]);});
        cold.on('console',m=>{if(m.type()==='error')log.push(m.text().slice(0,500));});
        try{
            await cold.goto(base+'orderflow/');await cold.locator('.hero-actions .primary').click();
            await cold.waitForFunction(()=>document.querySelector('#orbit-clock')?.textContent.includes('step 200'));
            await cold.locator('[data-action=step]').click();
            await cold.waitForFunction(()=>document.querySelector('#orbit-clock')?.textContent.includes('step 201')||/fail|unavailable|error|unexpected|fetch/i.test(document.querySelector('#orbit-feedback')?.textContent||''),{},{timeout:45000});
            const state=await cold.locator('#orbit-clock').textContent(),feedback=await cold.locator('#orbit-feedback').textContent();
            evidence.coldProbes.push({probe,state,feedback,net,log});assert.match(state,/step 201/);
        }catch(err){console.error('Cold probe diagnostics',JSON.stringify({probe,net,log,body:(await cold.locator('main').innerText()).slice(-1500)}));throw err;}finally{await cold.close();}
    }
    for(const name of ['orderflow','portfolio']){
        const url=base+name+'/';const r=await page.goto(url);assert.equal(r.status(),200);
        if(name==='orderflow'){
            await page.waitForSelector('.hero-network .orbit-scene');await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:dir+'/orderflow-desktop.png'});
            await page.click('.hero-actions .primary');await page.waitForFunction(()=>document.querySelector('#orbit-clock')?.textContent.includes('step 200'));await page.locator('[data-action=step]').click();await page.waitForFunction(()=>document.querySelector('#orbit-clock')?.textContent.includes('step 201'));await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));await page.screenshot({path:dir+'/theatre-desktop.png'});await page.goto(url+'#overview');
            await page.setViewportSize({width:320,height:800});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
            await page.setViewportSize({width:390,height:844});await page.screenshot({path:dir+'/orderflow-mobile.png',fullPage:true});
            await page.goto(url+'#replay');await page.reload();await page.locator('[data-c="step"]').click();
            await page.setViewportSize({width:1440,height:1000});
            await page.goto(url+'#quant');
            const study=page.locator('.qv2');
            await study.locator('summary').click();
            await study.locator('.qv2out table').first().waitFor();
            await study.scrollIntoViewIfNeeded();
            await page.screenshot({path:dir+'/quant-study.png'});
            await page.goto(url+'#engine');
            await page.getByRole('heading',{name:'Keeping a book open'}).waitFor();
            await page.screenshot({path:dir+'/engine-study.png'});
        }else{
            const card=page.getByRole('region',{name:'OrderFlow electronic markets laboratory'});
            await card.scrollIntoViewIfNeeded();const mini=card.frameLocator('iframe');
            await mini.getByRole('button',{name:'Buy 12 shares'}).waitFor();
            assert.equal(page.workers().length,0,'Portfolio miniature started an idle worker');
            await mini.getByRole('button',{name:'Buy 12 shares'}).click();await mini.getByText('Filled 12 against #41.').waitFor();
            await card.screenshot({path:dir+'/portfolio-card.png'});
            await page.screenshot({path:dir+'/portfolio-desktop.png'});
            await page.setViewportSize({width:390,height:844});await card.scrollIntoViewIfNeeded();await card.screenshot({path:dir+'/portfolio-mobile.png'});
            await page.setViewportSize({width:320,height:844});
            assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
            await mini.getByRole('button',{name:'Reset'}).click();
            await mini.getByText('Three FIFO asks at $100.01. Front of queue on the left.').waitFor();
            await page.goto(url+'projects/');await page.locator('iframe[title="OrderFlow miniature matching engine"]').waitFor();
        }
        evidence.sites.push({url,status:r.status(),browser:browser.version(),interactions:'passed'});
    }
    assert.deepEqual(evidence.errors,[]);
}catch(err){console.error('Live visit diagnostics',JSON.stringify({network:evidence.network,errors:evidence.errors,main:(await page.locator('main').first().innerText().catch(()=>'' )).slice(-1500)}));throw err;}finally{writeFileSync(dir+'/verified.json',JSON.stringify(evidence,null,2));await browser.close();}

