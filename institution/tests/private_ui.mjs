// In-memory DOM driving the authenticated, loopback-only private application.
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {createRequire} from "node:module";
import {setTimeout as delay} from "node:timers/promises";
const {JSDOM,CookieJar}=createRequire(import.meta.url)("jsdom");
const port=Number(process.argv[2] || 8765);
if(!Number.isInteger(port) || port<1 || port>65535)throw Error("Invalid local port");
const origin="http://127.0.0.1:"+port;
const jar=new CookieJar();
const network=async(path,init={})=>{
    const url=new URL(path,origin);
    assert.equal(url.origin,origin);
    const headers=new Headers(init.headers || {});
    headers.set("Cookie",await jar.getCookieString(origin));
    const response=await fetch(url,{...init,headers});
    for(const cookie of response.headers.getSetCookie())await jar.setCookie(cookie,origin);
    return response;
};
const dom=new JSDOM(await (await network("/")).text(),{url:origin,runScripts:"outside-only"});
dom.window.fetch=network;
const document=dom.window.document;
const user="ui_"+randomBytes(6).toString("hex"),password=randomBytes(24).toString("hex");
async function until(predicate){
    for(let i=0;i<150;i++){if(predicate())return;await delay(50);}
    throw Error("Expected private UI state was not reached.");
}
try{
    dom.window.eval(await (await network("/assets/desk.js")).text());
    await until(()=>document.querySelector("#message").textContent==="Guest");
    const credentials=document.querySelector("#credentials");
    credentials.elements.namedItem("username").value=user;
    credentials.elements.namedItem("password").value=password;
    credentials.querySelector('[value="register"]').click();
    await until(()=>document.querySelector("#message").textContent.includes(user));
    document.querySelector("#jobs-form button").click();
    await until(()=>document.querySelector("#jobs").textContent.includes("completed"));
    document.querySelector("#jobs li button").click();
    await until(()=>document.querySelector("#job-output").textContent.includes("executed_shares"));
    const {saveEvidence}=await import("../../public/orbit/notebook.mjs");
    globalThis.localStorage=dom.window.localStorage;
    const guestId=saveEvidence({title:"Queue at the open",configuration:{seed:17},summary:{orders:2}});
    const guest=JSON.parse(localStorage.getItem("orderflow.orbit.notebook.v1"))[0];
    assert.equal(guest.id,guestId);
    const input=document.querySelector("#import-notebook input");
    const bytes=JSON.stringify(guest);
    Object.defineProperty(input,"files",{value:[{name:"guest.json",size:Buffer.byteLength(bytes),text:async()=>bytes}]});
    const form=document.querySelector("#import-notebook");
    form.dispatchEvent(new dom.window.Event("submit",{bubbles:true,cancelable:true}));
    await until(()=>document.querySelector("#items").textContent.includes("Queue at the open"));
    const returned=JSON.parse(document.querySelector("#items pre").textContent);
    assert.deepEqual(returned.record,guest);
    assert.equal(returned.origin,"orbit-guest-v1");
    console.log("Guest export imported intact through the private form");
    const report=JSON.parse(document.querySelector("#job-output").textContent);
    assert.equal(report.executed_shares,18);
    assert.equal(report.resting_shares,2);
    console.log("Private DOM workflow passed: registration, durable job form, status polling, native result inspection");
}finally{
    const session=await (await network("/v1/session")).json();
    if(session.username===user){
        const response=await network("/v1/account",{method:"DELETE",headers:{"X-CSRFToken":session.csrf,"Content-Type":"application/json"},body:JSON.stringify({password})});
        assert.equal(response.status,200);
    }
    dom.window.close();
}
