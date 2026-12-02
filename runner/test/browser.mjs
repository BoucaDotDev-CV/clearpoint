// End-to-end test on a controlled HTTP fixture; does not visit third-party sites.
import http from 'node:http';
import {strict as assert} from 'node:assert';
import {chromium} from 'playwright';
import {auditPage} from '../audit.mjs';
const fixture=http.createServer((req,res)=>{
 res.setHeader('Content-Type',req.url==='/app.js'?'text/javascript':req.url==='/style.css'?'text/css':'text/html');
 res.end(req.url==='/app.js'?`document.getElementById('root').innerHTML='<button id="open" type="button">Open dialog</button><p id="ready" class="muted">Loaded by external JavaScript</p><dialog id="dialog" aria-label="Details"><button id="bad"></button><button id="close" type="button">Close</button></dialog>';document.getElementById('open').onclick=()=>document.getElementById('dialog').showModal();document.getElementById('close').onclick=()=>document.getElementById('dialog').close();`:req.url==='/style.css'?'body{background:#fff;color:#111}.muted{color:#aaa;font:16px Arial}':'<!doctype html><html lang="en"><head><title>Live runner fixture</title><link rel="stylesheet" href="/style.css"></head><body><main><h1>Browser fixture</h1><div id="root"></div></main><script src="/app.js"></script></body></html>');
});
await new Promise(r=>fixture.listen(0,'127.0.0.1',r));
const port=fixture.address().port;
// Test-only transport serves a controlled fixture. Production always uses the pinned egress proxy.
const proxy=http.createServer((req,res)=>{const request=http.request({host:'127.0.0.1',port,path:new URL(req.url).pathname},response=>{res.writeHead(response.statusCode,response.headers);response.pipe(res);});request.on('error',()=>res.end());request.end();});
await new Promise(r=>proxy.listen(0,'127.0.0.1',r));
try{
 const result=await auditPage({url:'http://clearpoint-fixture.com/',target:'AA',viewport:'mobile',waitFor:'#ready',keyboard:true,steps:[{type:'click',label:'Dialog open',selector:'#open'}]},{launch:opts=>chromium.launch({...opts,...(process.env.CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.CHROMIUM_EXECUTABLE_PATH}:{})}),proxyFactory:async()=>({url:`http://127.0.0.1:${proxy.address().port}`,stats:()=>({requests:3,bytes:0,blocked:0}),close:async()=>{}})});
 assert.equal(result.completion,'complete');assert.equal(result.states.length,2);assert.equal(result.keyboard.length,12);assert.ok(result.states[0].axe.violations.some(x=>x.id==='color-contrast'));assert.ok(result.states[1].axe.violations.some(x=>x.id==='button-name'));assert.equal(result.states[0].axe.testEnvironment.windowWidth,390);assert.ok(result.states[0].screenshot.startsWith('data:image/jpeg;base64,'));console.log('PASS actual Chromium: external JavaScript + CSS, mobile viewport, dialog state, axe evidence, screenshot, keyboard trace.');
}finally{proxy.closeAllConnections();fixture.closeAllConnections();await new Promise(r=>proxy.close(r));await new Promise(r=>fixture.close(r));}
