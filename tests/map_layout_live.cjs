const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{const b=await chromium.launch({channel:'msedge',headless:true});try{
 const p=await b.newPage({viewport:{width:1920,height:1080}});
 await p.route('https://**/*',route=>route.abort());
 await p.addInitScript(()=>localStorage.setItem('lcn_therapy_guide_disabled','1'));
 await p.goto('http://localhost/lcn/therapie_detail.php?treatment_id=1&demo=1#anreise',{waitUntil:'domcontentloaded'});
 await p.waitForSelector('.top-map-location-layout');
 const result=await p.evaluate(()=>{const canvas=document.querySelector('.nd-map-canvas'),host=document.querySelector('.top-map-location-controls'),radius=document.querySelector('[data-radius]'),city=document.querySelector('[data-provider-city]');return {map:canvas.getBoundingClientRect().toJSON(),control:host.getBoundingClientRect().toJSON(),radius:radius.getBoundingClientRect().toJSON(),city:city.getBoundingClientRect().toJSON(),styles:[...document.styleSheets].map(s=>s.href),radiusStyle:{width:getComputedStyle(radius).width,minWidth:getComputedStyle(radius).minWidth},root:document.querySelector('.ux-detail').className};});
 assert(result.map.height>=450);
 assert.equal(result.control.height,result.map.height);
 assert.equal(result.radius.width,58);
 assert(result.radius.right<=result.control.right&&result.city.right<=result.control.right);
 const sidebarPositions=()=>p.locator('.top-map-location-controls').first().evaluate(host=>{const y=host.getBoundingClientRect().top;return ['.nd-location-title','.nd-map-location','.nd-location-mode-switch','.nd-location-summary'].map(selector=>host.querySelector(selector).getBoundingClientRect().top-y);});
 const radiusPositions=await sidebarPositions();
 await p.locator('[data-location-mode=city]').click();
 assert.equal(await p.locator('[data-provider-city]').evaluate(e=>e.getBoundingClientRect().height),32);
 const cityPositions=await sidebarPositions();
 radiusPositions.forEach((position,i)=>assert(Math.abs(position-cityPositions[i])<1,'Common sidebar sections must stay in place'));
 await p.locator('[data-location-mode=radius]').click();
 assert.equal(result.radius.height,30);
 const radiusOrder=await p.locator('[data-location-radius-controls]').evaluate(e=>[...e.children].map(n=>n.className));
 assert.equal(radiusOrder[0],'nd-radius-value');assert.equal(radiusOrder[1],'nd-radius-toggle');
 console.log('PASS: shared sidebar sections stay stationary across radius/city modes; radius input precedes activation switch.');

 assert(await p.locator('.nd-location-heading [data-map-clear]').count());
 assert.match(await p.locator('[data-location-provider-count]').innerText(),/\d+ von \d+/);
 console.log('PASS: desktop map 450px high, matching controls, radius 58px wide, city selector inside sidebar.');
 const order=await p.locator('.top-map-location-controls').first().evaluate(e=>[...e.children].map(n=>n.className));
 assert(order.indexOf('nd-map-location')<order.indexOf('nd-location-mode-switch'));
 assert.equal(await p.locator('.nd-location-title').innerText(),'Standortsuche');
 await p.route('**/api/geocode_location.php**',route=>route.fulfill({contentType:'application/json',body:JSON.stringify({ok:true,result:{lat:51.65,lng:7.09,formatted:'Marl',city:'Marl'}})}));
 await p.locator('.nd-map-location input[name=location]').fill('Marl');
 await p.locator('.nd-map-location input[name=location]').press('Escape');
 await p.locator('.nd-location-submit').click();
 await p.waitForFunction(()=>JSON.parse(localStorage.getItem('lcn_shared_location_preference')||'null')?.label==='Marl');
 await p.locator('[data-radius-enabled]').check();
 assert(await p.locator('[data-radius-enabled]').isChecked());
 assert.equal(await p.locator('[data-include-no-coords]').isDisabled(),false);
 await p.waitForSelector('.nd-map-canvas svg path[stroke="#0875ee"]');
 assert.equal(await p.locator('.nd-map-canvas svg path[stroke="#0875ee"]').getAttribute('stroke-dasharray'),null);
 await p.locator('[data-radius-enabled]').uncheck();
 assert.equal(await p.locator('[data-include-no-coords]').isDisabled(),true);
 assert.equal(await p.locator('.nd-map-canvas svg path[stroke="#0875ee"]').count(),0);
 console.log('PASS: address before mode switch; radius toggle draws and removes solid circle and updates dependent controls.');
 await p.locator('[data-location-mode=city]').click();
 await p.locator('[data-provider-city]').selectOption({label:'Köln'});
 let cityCount=await p.locator('[data-location-provider-count]').innerText();
 assert.equal(Number(cityCount.split(' von ')[0]),1);
 await p.locator('[data-provider-city]').selectOption('');
 cityCount=await p.locator('[data-location-provider-count]').innerText();
 const [shown,total]=cityCount.split(' von ').map(Number);assert(shown>0);assert.equal(shown,total);
 console.log('PASS: Köln filters to one provider; All cities restores every provider despite origin Marl.');
 await p.locator('[data-location-mode=radius]').click();

 await p.locator('[data-provider-view=table]').click();
 const providerTable=p.locator('.nd-provider-list');
 await providerTable.locator('tbody .catalog-feedback').first().waitFor();
 assert.deepEqual(await providerTable.locator('th').allTextContents(),['Nr.','Behandler:innen','Rückmeldung']);
 const tableLayout=await providerTable.evaluate(table=>{
  const box=table.parentElement, navigation=box.previousElementSibling;
  const results=box.getBoundingClientRect(), controls=navigation.getBoundingClientRect();
  return {separate:navigation.matches('.doctor-results-panel')&&controls.bottom<results.top,
   sameWidth:controls.left===results.left&&controls.right===results.right,
   fits:box.scrollWidth<=box.clientWidth,
   rows:[...table.tBodies[0].rows].every(row=>{
    const rank=document.createRange();rank.selectNodeContents(row.cells[0]);
    return row.cells.length===3&&rank.getClientRects().length===1
      &&rank.getBoundingClientRect().right<=row.cells[0].getBoundingClientRect().right;
   })};
 });
 assert.deepEqual(tableLayout,{separate:true,sameWidth:true,fits:true,rows:true});
 console.log('PASS: independent provider table with three columns, single-line ranks and no horizontal overflow.');
 await p.waitForSelector('.nd-map-notes .lcn-online-legend');
 const legendPosition=await p.evaluate(()=>{const legend=document.querySelector('.nd-map-notes .lcn-online-legend').getBoundingClientRect(),map=document.querySelector('.nd-map-canvas').getBoundingClientRect();return {left:legend.left-map.left,gap:legend.top-map.bottom};});
 assert(Math.abs(legendPosition.left)<1);assert(legendPosition.gap>=0&&legendPosition.gap<=8);
 await p.locator('.nd-provider-filter-toggle').click();
 await p.locator('[data-provider-search]').fill('no-matching-provider-xyz');
 await p.waitForFunction(()=>document.querySelector('.nd-map-notes .lcn-online-legend')?.textContent==='Dein Standort');
 await p.locator('[data-map-clear]').click();
 await p.waitForFunction(()=>document.querySelector('.nd-map-notes .lcn-online-legend')?.hidden===true);
 await p.locator('[data-provider-search]').fill('');
 console.log('PASS: legend directly below map; empty provider filter shows only red, clearing own location hides the empty legend.');




 await p.setViewportSize({width:390,height:844});
 const mobile=await p.evaluate(()=>{const control=document.querySelector('.top-map-location-controls').getBoundingClientRect(),radius=document.querySelector('[data-radius]').getBoundingClientRect(),city=document.querySelector('[data-provider-city]').getBoundingClientRect();return {height:document.querySelector('.nd-map-canvas').getBoundingClientRect().height,overflow:document.documentElement.scrollWidth>innerWidth,contained:radius.right<=control.right&&city.right<=control.right};});
 assert.equal(mobile.height,380);assert(mobile.contained);assert(!mobile.overflow);
 assert(await providerTable.evaluate(table=>table.parentElement.scrollWidth<=table.parentElement.clientWidth));
 console.log('PASS: mobile map 380px high, controls contained, no page overflow.');
 await p.setViewportSize({width:1440,height:1000});
 for(const [file,prefix] of [['aerzte_karte.html','doctor'],['therapien_karte.html','treatment']]){
  await p.goto('http://localhost/lcn/'+file,{waitUntil:'domcontentloaded'});
  await p.waitForSelector('.'+prefix+'-location-mode-button.is-active');
  assert.equal(await p.locator('.'+prefix+'-location-mode-button.is-active').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(8, 120, 227)');
  assert.equal(await p.locator('.lcn-map-submit').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(8, 120, 227)');
  console.log('PASS: blue active mode and submit button on '+file);
 }


}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
