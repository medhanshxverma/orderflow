// DOM contract check using jsdom and the actual desk worker logic. No visible browser.
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
const {JSDOM}=createRequire(import.meta.url)('jsdom');
const dom=new JSDOM('<main></main>',{url:'http://localhost:8000/'});
globalThis.document=dom.window.document;
globalThis.fetch=async url=>new Response(await readFile(url));
globalThis.Worker=class {
    constructor() {
        const localSelf={postMessage:data=>this.onmessage({data})};
        globalThis.self=localSelf;
        this.ready=import('../../public/desk-worker.js').then(()=>localSelf.onmessage);
    }
    async postMessage(data){await (await this.ready)({data});}
};
const {renderInstitution}=await import('../../public/institution-view.js');
const root=document.querySelector('main');
await renderInstitution(root,'network');
assert.match(root.textContent,/Event 1 \/ 11/);
root.querySelector('[data-action="next"]').click();
assert.match(root.textContent,/Event 2 \/ 11/);
const seek=root.querySelector('input[type="range"]');
seek.value=seek.max;seek.dispatchEvent(new dom.window.Event('input'));
assert.match(root.textContent,/separate damaged database copy/);
assert.ok(root.querySelector('[data-action="next"]').disabled);
const collateral=root.querySelector(".collateral-select");
collateral.value="6";collateral.dispatchEvent(new dom.window.Event("change"));
assert.match(root.textContent,/cash desk has \$5 available/);
await renderInstitution(root,'trading');
assert.match(root.textContent,/\$10,000.00/);
async function wait(fn) {
    for(let i=0;i<80;i++){if(fn())return;await delay(10);}
    throw Error('Timed out waiting for DOM update');
}
root.querySelector('form').dispatchEvent(new dom.window.Event('submit',{cancelable:true}));
await wait(()=>root.querySelector('[data-action="confirm"]'));
root.querySelector('[data-action="confirm"]').click();
await wait(()=>root.querySelector('[data-field="orders"]').textContent.includes('Filled'));
assert.match(root.querySelector('[data-field="stats"]').textContent,/5 shares/);
root.querySelector('[data-action="halt"]').click();
await wait(()=>root.textContent.includes('Resume new desk orders'));
console.log('DOM interactions passed: recorded network seek and step, collateral recovery, ticket preview/confirm, WASM fill and halt');
