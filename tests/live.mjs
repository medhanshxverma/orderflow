import {chromium} from 'playwright';
import {mkdirSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const dir='build/live';mkdirSync(dir,{recursive:true});
const browser=await chromium.launch();const page=await browser.newPage({viewport:{width:1440,height:1000}});
const evidence={sites:[],errors:[]};page.on('pageerror',e=>evidence.errors.push(e.message));
try{
    const base='https://medhanshxverma.github.io/';
    for(const name of ['orderflow','portfolio']){
        const url=base+name+'/';const r=await page.goto(url);assert.equal(r.status(),200);
        if(name==='orderflow'){
            await page.waitForSelector('.hero-network .orbit-scene');await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:dir+'/orderflow-desktop.png'});
            await page.click('.hero-actions .primary');await page.locator('[data-action=step]').click();await page.waitForFunction(()=>document.querySelector('#orbit-clock')?.textContent.includes('step 201'));await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));await page.screenshot({path:dir+'/theatre-desktop.png'});await page.goto(url+'#overview');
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
}finally{writeFileSync(dir+'/verified.json',JSON.stringify(evidence,null,2));await browser.close();}

