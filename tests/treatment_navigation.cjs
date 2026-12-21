const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const handlers={},historyCalls=[];
const panels=Object.fromEntries(['ueberblick','termin','wirkung'].map(id=>[id,{id,hidden:false,matches(){return false;},closest(){return this;}}]));
const links=Object.keys(panels).map(id=>({dataset:{view:id},closest(){return this;},setAttribute(){},removeAttribute(){},addEventListener(){}}));
const context={matchMedia:()=>({matches:false}),Event:class {},document:{getElementById:id=>panels[id]||null,querySelector:s=>s==='.nd-detail .detail-layout'?{contains:()=>true}:s==='.ux-detail #view-content'?{scrollIntoView(){}}:null,querySelectorAll:()=>links,addEventListener:(type,fn)=>handlers[type]=fn,dispatchEvent(){}},window:{addEventListener(){}},location:{hash:'#termin'},history:{replaceState:(...args)=>historyCalls.push(args)}};
vm.runInNewContext(fs.readFileSync('scripts/treatments_nd.js','utf8'),context);
function click(href,defaultPrevented=false){const event={defaultPrevented,target:{closest:()=>({getAttribute:()=>href})},preventDefault(){this.defaultPrevented=true;}};handlers.click(event);return event;}
assert.equal(panels.termin.hidden,false);
click('#',true);click('#');click('#missing-control');
assert.equal(historyCalls.length,0);
assert.equal(panels.termin.hidden,false);
click('#wirkung');
assert.equal(historyCalls.length,1);
assert.deepEqual(historyCalls[0].slice(1), ['', '#wirkung']);
assert.equal(panels.wirkung.hidden,false);
assert.equal(panels.termin.hidden,true);
console.log('PASS: popup close and unknown anchors preserve the active panel; content navigation still works.');
