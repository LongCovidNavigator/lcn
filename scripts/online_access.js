/* One shared online-appointment indicator for all maps and provider lists. */
(()=>{
 if(window.LCNOnline)return;
 const profileOnly = document.currentScript?.hasAttribute('data-profile-online');
 let doctors={},scheduled=false;const markers=new Set();
 const get=id=>doctors[Number(id)]||{first:false,follow:false,complete:false};
 const appointmentLabel=document.documentElement.classList.contains('gp-search-page') || document.body.matches('.doctor-map-page,.nd-detail,.symptom-detail,.symptom-overview,[data-recommendation="doctors"]')
   ? 'Erst- und Folgetermin online'
   : 'Online-Behandlung (ortsunabhängig)';
 const appointmentHint='Online-Behandlung ohne Präsenz möglich, da die behandelnde Person sowohl den Erst- als auch den Folgetermin per Video oder Telefon anbietet.';
 const therapyRemoteCondition='Eine Behandlung ohne Präsenz kommt infrage, falls die Therapie aus der Ferne durchführbar ist.';
 const therapyHint=canTreatAtHome=>'Für diese Therapie gibt es eine behandelnde Person, die Erst- und Folgetermine per Video oder Telefon anbietet. '
   +(canTreatAtHome
     ? 'Die Therapie kann zu Hause durchgeführt werden.'
     : therapyRemoteCondition);
 const therapyResults='#treatment-card-results-section,#treatment-table-results-section,#featured-treatments-list';
 const therapyMapPage='.treatment-map-page,.nd-page,body[data-recommendation="treatments"]';
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="25" height="41" viewBox="0 0 25 41"><path fill="#248965" stroke="#176748" d="M12.5 40C10 34 1 23 1 13a11.5 11.5 0 0 1 23 0c0 10-9 21-11.5 27Z"/><circle cx="12.5" cy="13" r="5" fill="white"/></svg>';
 const green='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
 function paint(record){if(!window.L)return;if(!record.ids.some(id=>get(id).complete)){if(record.painted)record.marker.setIcon(record.original);record.painted=false;return;}record.painted=true;const n=record.count||record.ids.length;record.marker.setIcon(n>1?window.LCNImages.countMarkerIcon(n,'#248965','#176748'):L.icon({iconUrl:green,iconSize:[25,41],iconAnchor:[12,41],popupAnchor:[0,-35]}));}
 const quietTableHints='.nd-provider-table thead,.nd-provider-table .catalog-rating-number,.nd-provider-table .nd-show-provider,.nd-provider-table .catalog-report-column';
 function clearTableHint(node){if(node.dataset.feedbackAction)return;node.removeAttribute('title');delete node.dataset.lcnTooltip;}
 function decorate(){scheduled=false;
   document.querySelectorAll(quietTableHints).forEach(host=>{clearTableHint(host);host.querySelectorAll('[title],[data-lcn-tooltip]').forEach(clearTableHint);});
   document.querySelectorAll('.doctor-card a[href*="arzt_detail"],.nearby-gp-card a[href*="arzt_detail"],.nd-map-results a[href*="arzt_detail"],.doctor-table-name a[href*="arzt_detail"],.leaflet-popup-content a[href*="arzt_detail"],#featured-experts-list a[href*="arzt_detail"]').forEach(link=>{
     if(link.closest('[data-doctor-online-managed],.lcn-experience'))return;
     const id=new URL(link.href,location.href).searchParams.get('id'),access=get(id);const cardHeader=link.closest('.nd-provider-heading');let badge=cardHeader?.querySelector('.lcn-online-badge')||(link.nextElementSibling?.classList.contains('lcn-online-badge')?link.nextElementSibling:null);
     if(!access.complete){badge?.remove();return;}if(!badge){badge=document.createElement('span');badge.className='lcn-online-badge';link.after(badge);}if(badge.textContent!==appointmentLabel)badge.textContent=appointmentLabel;
   });
   document.querySelectorAll('.lcn-online-badge').forEach(badge=>{
     if(badge.textContent.trim()!==appointmentLabel)return;
     badge.dataset.lcnTooltip=badge.closest(therapyResults)?therapyHint(true):appointmentHint;
     badge.dataset.lcnTooltipAccent='text';
     badge.tabIndex=0;
   });
   const isTherapyMapPage=document.body.matches(therapyMapPage);
   document.querySelectorAll('#profile-map + .lcn-online-legend').forEach(legend=>legend.remove());
   document.querySelectorAll('.leaflet-container:not(#profile-map)').forEach(canvas=>{
     const provider=canvas.closest('.nd-provider-map');
     const legendHint=isTherapyMapPage
       ? therapyRemoteCondition
       : appointmentHint;
     const legendHtml='<span tabindex="0" data-lcn-tooltip="'+legendHint+'" data-lcn-tooltip-accent="dot"><i class="online-green" aria-hidden="true"></i>'+appointmentLabel+'</span>'
       +'<span><i class="online-blue" aria-hidden="true"></i>Weitere Standorte</span>'
       +'<span><i class="online-red" aria-hidden="true"></i>Dein Standort</span>';
     let legend=provider?.querySelector('.lcn-online-legend')||canvas.parentElement.querySelector(':scope > .lcn-online-legend');
     if(!legend){legend=document.createElement('div');legend.className='lcn-online-legend';if(provider?.querySelector('.nd-map-notes'))provider.querySelector('.nd-map-notes').prepend(legend);else canvas.after(legend);}
     if(legend.innerHTML!==legendHtml)legend.innerHTML=legendHtml;
   });
 }
 const queue=()=>{if(!scheduled){scheduled=true;requestAnimationFrame(decorate);}};
 window.LCNOnline={get,appointmentLabel,track:(marker,ids,count)=>{const record={count,marker,original:marker.options.icon,painted:false,ids:[...new Set((Array.isArray(ids)?ids:[ids]).map(Number).filter(Boolean))]};markers.add(record);marker.on('remove',()=>markers.delete(record));paint(record);return marker;},update:(id,access)=>{doctors[id]=access;markers.forEach(paint);queue();},fromQuestions:(id,questions)=>{const access=profileOnly?{first:false,follow:false}:{...get(id)};for(const [kind,key] of [['first','appointment-0-2'],['follow','appointment-1-2']]){const options=questions?.[key]?.options||[],yes=Number(options[0]?.count||0),no=Number(options[1]?.count||0);if(yes+no>=10)access[kind]=yes>no;}access.complete=access.first&&access.follow;return access;}};
 // Use the same styled explanation for native title hints throughout these pages.
 const tooltip=document.createElement('div');tooltip.className='lcn-shared-tooltip';tooltip.id='lcn-shared-tooltip';tooltip.role='tooltip';tooltip.hidden=true;document.body.append(tooltip);
 let tooltipTarget=null,tooltipHideTimer;
 function scheduleTooltipHide(){clearTimeout(tooltipHideTimer);tooltipHideTimer=setTimeout(hideTooltip,250);}
 tooltip.addEventListener('mouseenter',()=>clearTimeout(tooltipHideTimer));
 tooltip.addEventListener('mouseleave',()=>{if(!touchInput)scheduleTooltipHide();});
 function hideTooltip(){clearTimeout(tooltipHideTimer);tooltip.hidden=true;if(tooltip.classList.contains('lcn-tooltip-inline')){tooltip.classList.remove('lcn-tooltip-inline');document.body.append(tooltip);}if(tooltipTarget){const ids=(tooltipTarget.getAttribute('aria-describedby')||'').split(' ').filter(id=>id&&id!==tooltip.id);if(ids.length)tooltipTarget.setAttribute('aria-describedby',ids.join(' '));else tooltipTarget.removeAttribute('aria-describedby');}tooltipTarget=null;}
 function showTooltip(target,touchText,hasDescription=false){if(!target||target.closest('.leaflet-container'))return;if(target.closest(quietTableHints)&&!target.dataset.feedbackAction){clearTableHint(target);hideTooltip();return;}const text=touchText||target.getAttribute('title')||target.dataset.lcnTooltip;if(!text)return;if(target.hasAttribute('title')){target.dataset.lcnTooltip=text;target.removeAttribute('title');}hideTooltip();tooltipTarget=target;tooltip.style.removeProperty('border-left');if(target.dataset.lcnTooltipAccent==='text')tooltip.style.borderLeft='4px solid '+getComputedStyle(target.querySelector('strong,small')||target).color;else if(target.dataset.lcnTooltipAccent==='dot')tooltip.style.borderLeft='4px solid '+getComputedStyle(target.querySelector('.online-green')).backgroundColor;tooltip.textContent=text;tooltip.classList.toggle('lcn-feedback-tooltip',!!target.dataset.feedbackAction);delete tooltip.dataset.tone;if(target.dataset.feedbackAction){tooltip.dataset.tone=target.dataset.feedbackTone;const action=document.createElement('strong'),subject=document.createElement('span');action.className='catalog-feedback-action';action.textContent=target.dataset.feedbackAction+':';subject.className='catalog-feedback-subject';subject.textContent=target.dataset.feedbackSubject;if(target.dataset.stance==='-1'){const text=target.dataset.feedbackSubject||'',index=text.indexOf('nicht');if(index>=0){const negation=document.createElement('u');negation.textContent='nicht';subject.replaceChildren(document.createTextNode(text.slice(0,index)),negation,document.createTextNode(text.slice(index+5)));}}tooltip.replaceChildren(action,subject);}tooltip.classList.toggle('is-interactive',!!target.lcnTooltipAction);tooltip.setAttribute('role',target.lcnTooltipAction?'dialog':'tooltip');if(target.lcnTooltipAction){const button=document.createElement('button');button.type='button';button.className='lcn-tooltip-action';button.textContent=target.lcnTooltipAction.label;button.addEventListener('click',()=>{const callback=target.lcnTooltipAction.onClick;hideTooltip();callback();});tooltip.append(button);}tooltip.hidden=false;positionTooltip(target);if(!tooltip.hidden&&!hasDescription)target.setAttribute('aria-describedby',((target.getAttribute('aria-describedby')||'')+' '+tooltip.id).trim());}
 // Place explanations outside their chart, filter group or control.
 const headingHintSelector='.ux-heading-info > button,.heading-help-trigger';
 const navigationHintSelector='.doctor-nav-info[data-tooltip],.treatment-nav-info[data-tooltip]';
 function hintDescription(target){
   if(!target.matches(headingHintSelector))return null;
   return (target.getAttribute('aria-describedby')||'').split(/\s+/).map(id=>document.getElementById(id)).find(node=>node?.getAttribute('role')==='tooltip');
 }
 function explainedArea(target){
   return target.closest('.lcn-experience,.ux-chart,.effect-chart,.doctor-gamechanger-chart,.interactive-dot-scale,.travel-scale,.dashboard-travel-scale,[data-answer-scale],.doctor-nav-section,.treatment-nav-section,.ux-stage-block,[data-question],[data-dashboard-question],.appointment-variant,.card,.assessment-card') || target;
 }
 function positionTooltip(target){
   const area=explainedArea(target), bounds=area.getBoundingClientRect(), anchor=target.getBoundingClientRect();
   const margin=12,gap=8,viewportWidth=document.documentElement.clientWidth,viewportHeight=innerHeight;
   const header=document.querySelector('#header-placeholder');
   const headerBottom=header&&['fixed','sticky'].includes(getComputedStyle(header).position)?header.getBoundingClientRect().bottom:0;
   const topLimit=Math.max(margin,headerBottom+gap), rightLimit=viewportWidth-margin, bottomLimit=viewportHeight-margin;
   tooltip.style.removeProperty('max-height');tooltip.style.removeProperty('max-width');
   const width=tooltip.offsetWidth,height=tooltip.offsetHeight;
   const x=Math.max(margin,Math.min(anchor.right+gap,rightLimit-width));
   const y=Math.max(topLimit,Math.min(anchor.top-height,bottomLimit-height));
   const candidates=[
     [x,bounds.top-gap-height],
     [bounds.right+gap,y],
     [bounds.left-gap-width,y],
     [x,bounds.bottom+gap]
   ];
   const fit=candidates.find(([left,top])=>left>=margin&&top>=topLimit&&left+width<=rightLimit&&top+height<=bottomLimit);
   if(fit){tooltip.style.left=fit[0]+'px';tooltip.style.top=fit[1]+'px';return;}
   // With no free space, reserve a row in the card immediately after its heading.
   if(target.matches(headingHintSelector)&&area!==target){
     let heading=target;
     while(heading.parentElement!==area)heading=heading.parentElement;
     tooltip.classList.add('lcn-tooltip-inline');heading.after(tooltip);return;
   }
   // Keep complete chart explanations visible even when the viewport is very narrow.
   if(area!==target&&area.parentElement&&!area.matches('tr,td,th')){
     tooltip.classList.add('lcn-tooltip-inline');area.after(tooltip);return;
   }
   // For a small control, use the largest free strip.
   const strips=[
     {left:margin,top:topLimit,width:rightLimit-margin,height:bounds.top-gap-topLimit},
     {left:bounds.right+gap,top:topLimit,width:rightLimit-bounds.right-gap,height:bottomLimit-topLimit},
     {left:margin,top:topLimit,width:bounds.left-gap-margin,height:bottomLimit-topLimit},
     {left:margin,top:bounds.bottom+gap,width:rightLimit-margin,height:bottomLimit-bounds.bottom-gap}
   ].filter(strip=>strip.width>=100&&strip.height>=40);
   const strip=strips.sort((a,b)=>Math.min(width,b.width)*Math.min(height,b.height)-Math.min(width,a.width)*Math.min(height,a.height))[0];
   if(strip){
     tooltip.style.maxWidth=strip.width+'px';tooltip.style.maxHeight=strip.height+'px';
     tooltip.style.left=Math.max(strip.left,Math.min(x,strip.left+strip.width-tooltip.offsetWidth))+'px';
     tooltip.style.top=Math.max(strip.top,Math.min(y,strip.top+strip.height-tooltip.offsetHeight))+'px';
     return;
   }
   hideTooltip();
 }
 // Use the current pointer, including on devices that support both touch and mouse.
 const root=document.documentElement;root.setAttribute('data-lcn-shared-hints','');
 const hintSelector='[title],[data-lcn-tooltip],'+headingHintSelector+','+navigationHintSelector;
 const touchHintSelector=hintSelector;
 const actionSelector='a[href],button,input,select,textarea,summary,label,[role="button"],[role="link"]';
 let touchInput=false, pressType='';
 function updatePointer(event){
   if(!event.pointerType)return;
   const isTouch=event.pointerType==='touch';
   if(touchInput===isTouch)return;
   touchInput=isTouch;
   root.toggleAttribute('data-lcn-touch-input',isTouch);
   hideTooltip();
   if(!isTouch&&event.type!=='pointerdown')showHoverHint(event);
 }
 document.addEventListener('pointerover',updatePointer,true);
 document.addEventListener('pointermove',updatePointer,true);
 document.addEventListener('pointerdown',event=>{pressType=event.pointerType;updatePointer(event);},true);
 document.addEventListener('pointercancel',()=>{pressType='';},true);
 document.addEventListener('pointerup',event=>{
   // A tap on plain text or empty space may not dispatch a click in WebKit.
   if(event.pointerType==='touch'&&!tooltip.contains(event.target)&&!event.target.closest(touchHintSelector))hideTooltip();
 },true);
 function showHoverHint(event){
   if(touchInput)return;
   if(tooltip.contains(event.target)){clearTimeout(tooltipHideTimer);return;}
   const target=event.target.closest(hintSelector);
   if(!target||target===tooltipTarget)return;
   if(event.type==='focusin'&&!target.matches(':focus-visible'))return;
   const description=hintDescription(target);
   showTooltip(target,description?.textContent||target.dataset.tooltip,!!description);
 }
 document.addEventListener('mouseover',showHoverHint);
 document.addEventListener('focusin',showHoverHint);
 document.addEventListener('mouseout',event=>{
   if(!touchInput&&tooltipTarget&&!tooltipTarget.contains(event.relatedTarget)&&!tooltip.contains(event.relatedTarget)){
     if(tooltipTarget.lcnTooltipAction)scheduleTooltipHide();else hideTooltip();
   }
 });
 document.addEventListener('focusout',event=>{
   if(touchInput)return;
   if(tooltipTarget?.lcnTooltipAction){
     if(!tooltip.contains(event.relatedTarget)&&!tooltipTarget.contains(event.relatedTarget))scheduleTooltipHide();
   }else hideTooltip();
 });
 document.addEventListener('click',event=>{
   // WebKit can label the click after a touch press as a mouse event.
   const isTouch=(event.detail>0&&pressType||event.pointerType)==='touch';
   pressType='';
   if(!isTouch){hideTooltip();return;}
   if(tooltip.contains(event.target))return;
   const target=event.target.closest(touchHintSelector);
   if(!target||target===tooltipTarget){hideTooltip();return;}
   const headingHelp=target.matches(headingHintSelector);
   // A tap on a voting, sorting or navigation control still performs its action.
   if(!headingHelp&&event.target.closest(actionSelector)){hideTooltip();return;}
   const description=hintDescription(target);
   showTooltip(target,description?.textContent||target.dataset.tooltip,!!description);
 });
 document.addEventListener('keydown',event=>{
   if(event.key==='Escape')hideTooltip();
   if(event.key==='Tab'&&touchInput){
     touchInput=false;
     root.removeAttribute('data-lcn-touch-input');
     hideTooltip();
   }
 });
 window.addEventListener('scroll',event=>{if(!tooltip.contains(event.target)&&!tooltip.classList.contains('lcn-tooltip-inline'))hideTooltip();},true);
 window.addEventListener('resize',hideTooltip);
 const css=document.createElement('link');css.rel='stylesheet';css.href='styles/online_access.css?v=shared-hints-20261221';document.head.append(css);
 new MutationObserver(queue).observe(document.documentElement,{childList:true,subtree:true});queue();
 if (profileOnly) return;
 const primaryCare=document.documentElement.classList.contains('gp-search-page');
 let onlineRequest=0,lastDemo;
 const currentDemo=()=>window.LCNDummy?.get()??(new URLSearchParams(location.search).get('demo')==='1');
 async function loadOnline(demo){const request=++onlineRequest;try{const response=await fetch('api/doctor_online.php?demo='+(demo?'1':'0')+(primaryCare?'&scope=primary-care':''),{cache:'no-store'});const data=await response.json();if(request!==onlineRequest)return;if(!response.ok||!data.ok)throw Error();doctors=data.doctors||{};markers.forEach(paint);queue();window.dispatchEvent(new Event('lcn-online-ready'));}catch{if(request===onlineRequest)lastDemo=undefined;}}
 window.LCNOnline.loadCatalog = () => {
   const demo = currentDemo();
   if (demo !== lastDemo) { lastDemo = demo; loadOnline(demo); }
 };
 if (!document.currentScript?.hasAttribute('data-lazy-online')) window.LCNOnline.loadCatalog();
 if(primaryCare)window.addEventListener('lcn-dummy-change',()=>{lastDemo=window.LCNDummy?.get()||false;loadOnline(lastDemo);});
 document.addEventListener('DOMContentLoaded',()=>{const toggle=document.getElementById('nd-demo-header-toggle');if(!toggle)return;new MutationObserver(()=>{const demo=toggle.getAttribute('aria-pressed')==='true';if(onlineRequest && demo!==lastDemo){lastDemo=demo;loadOnline(demo);}}).observe(toggle,{attributes:true,attributeFilter:['aria-pressed']});});
})();
