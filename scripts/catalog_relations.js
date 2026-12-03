/* Shared catalog combobox, embedded contribution forms and relationship reports. */
(()=>{
 let sequence=0;
 const make=(tag,text,className)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(className)n.className=className;return n;};
 function combo(host,{label,items,onSelect,onMissing,missingLabel,placeholder='Auswählen oder eintippen …',retainSelection=false,onInput,keepOpenOnSelect=false,inlineList=false}){
  const id='catalog-combo-'+(++sequence),field=make('input'),arrow=make('button','⌄'),list=make('div'),wrap=make('div',null,'ux-symptom-input-wrap'),caption=make('label',label);
  host.classList.add('ux-symptom-picker');caption.htmlFor=id;field.id=id;field.type='text';field.placeholder=placeholder;field.autocomplete='off';field.setAttribute('role','combobox');field.setAttribute('aria-autocomplete','list');field.setAttribute('aria-controls',id+'-list');field.setAttribute('aria-expanded','false');arrow.type='button';arrow.setAttribute('aria-label',label+' – Liste öffnen');list.id=id+'-list';list.setAttribute('role','listbox');list.setAttribute('aria-label',label);list.hidden=true;wrap.append(field,arrow);host.append(caption,wrap,list);if(onMissing){const missing=make('button',missingLabel||(label.startsWith('Behandler:innen')?'＋ Behandler:in neu vorschlagen':'＋ Neue Therapie ergänzen'),'catalog-new-entry');missing.type='button';missing.addEventListener('click',()=>{open=false;render();const value=field.value.trim(),existing=items().find(item=>window.LCNSymptomSearch.normalize(item.name)===window.LCNSymptomSearch.normalize(value));if(existing)choose(existing);else onMissing(value);});host.append(missing);}
  let active=-1,open=false,matches=[],busy=false;
  list.classList.add('catalog-floating-list');
  if(inlineList)list.classList.add('catalog-inline-list');
  else list.setAttribute('popover','manual');
  function positionList(){if(!open)return;const rect=wrap.getBoundingClientRect(),below=innerHeight-rect.bottom-12,above=rect.top-12,up=below<240&&above>below,height=Math.max(60,Math.min(300,up?above:below));Object.assign(list.style,{position:'fixed',inset:'auto',left:Math.max(8,Math.min(rect.left,innerWidth-rect.width-8))+'px',width:Math.min(rect.width,innerWidth-16)+'px',maxHeight:height+'px',top:up?'auto':(rect.bottom+4)+'px',bottom:up?(innerHeight-rect.top+4)+'px':'auto',margin:'0',boxSizing:'border-box'});}
  function syncList(){list.hidden=!open;if(inlineList)return;if(open){if(list.showPopover&&!list.matches(':popover-open'))list.showPopover();positionList();}else if(list.hidePopover&&list.matches(':popover-open'))list.hidePopover();}
  if(!inlineList){window.addEventListener('resize',positionList);window.addEventListener('scroll',positionList,true);}
  function render(){const source=items();matches=window.LCNSymptomSearch.search(source.map(item=>({...item,name:item.name+(item.meta?' · '+item.meta:'')})),field.value);list.replaceChildren();list.hidden=!open;field.setAttribute('aria-expanded',String(open));field.removeAttribute('aria-activedescendant');if(active>=matches.length)active=-1;
   matches.forEach((item,i)=>{const option=make('button',item.name);option.type='button';option.setAttribute('role','option');option.setAttribute('aria-selected',String(i===active));option.id=id+'-option-'+i;option.tabIndex=-1;option.disabled=busy;option.addEventListener('click',()=>choose(item));list.append(option);if(i===active)field.setAttribute('aria-activedescendant',option.id);});
   if(!matches.length)list.append(make('p','Keine passenden Einträge gefunden.'));
   if(onMissing&&field.value.trim()&&!source.some(item=>window.LCNSymptomSearch.normalize(item.name)===window.LCNSymptomSearch.normalize(field.value))){const add=make('button','Nicht gefunden? Neu anlegen: '+field.value.trim(),'catalog-missing');add.type='button';add.addEventListener('click',()=>{open=false;render();onMissing(field.value.trim());});list.append(add);}syncList();
  }
  async function choose(item){if(busy)return;busy=true;field.disabled=arrow.disabled=true;try{if(await onSelect(item)!==false){if(!keepOpenOnSelect)field.value=retainSelection?(items().find(n=>n.id===item.id)?.name||item.name):'';open=keepOpenOnSelect;}}finally{busy=false;field.disabled=arrow.disabled=false;active=-1;render();}}
  field.addEventListener('click',()=>{open=true;render();});field.addEventListener('input',()=>{onInput?.(field.value);active=-1;open=true;render();});arrow.addEventListener('click',()=>{open=!open;render();field.focus();});
  field.addEventListener('keydown',event=>{if(['ArrowDown','ArrowUp'].includes(event.key)){event.preventDefault();open=true;active=matches.length?(active+(event.key==='ArrowDown'?1:-1)+matches.length)%matches.length:-1;render();list.querySelector('[aria-selected=true]')?.scrollIntoView({block:'nearest'});}else if(event.key==='Enter'){event.preventDefault();if(active>=0)choose(matches[active]);}else if(event.key==='Escape'||event.key==='Tab'){open=false;render();}});
  function closeOutside(event){
   if(inlineList&&!host.isConnected){document.removeEventListener('click',closeOutside);return;}
   if(!host.contains(event.target)){open=false;syncList();field.setAttribute('aria-expanded','false');}
  }
  document.addEventListener('click',closeOutside);render();return {refresh:render};
 }
 async function request(url,body){const r=await fetch(url,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});const data=await r.json();if(!r.ok||!data.ok)throw Error(data.error||'Die Anfrage konnte nicht gespeichert werden.');return data;}
 function entryDialog(type,prefill,context,onSaved){const dialog=make('dialog',null,'catalog-entry-dialog'),bar=make('div',null,'catalog-dialog-bar'),title=make('h3',type==='doctor'?'Behandler:innen ergänzen':'Therapie ergänzen'),close=make('button','Schließen'),iframe=make('iframe');close.type='button';close.addEventListener('click',()=>dialog.close());bar.append(title,close);const url=new URL(type==='doctor'?'behandler_vorschlagen.html':'behandlung_vorschlagen.html',location.href);url.searchParams.set('embed','1');url.searchParams.set('prefill',prefill);if(context.treatmentId)url.searchParams.set('for_treatment',context.treatmentId);if(context.doctorId)url.searchParams.set('for_doctor',context.doctorId);iframe.src=url.href;iframe.title=title.textContent;dialog.append(bar,iframe);document.body.append(dialog);let handled=false;const listener=async event=>{if(handled||event.origin!==location.origin||event.source!==iframe.contentWindow||event.data?.type!=='lcn-entry-saved'||!Number(event.data.submission_id))return;handled=true;iframe.hidden=true;const success=make('section',null,'catalog-entry-success');success.setAttribute('role','status');success.append(make('h3','Danke für deine Ergänzung!'),make('p','Dein Eintrag wurde gespeichert. Wir übernehmen ihn jetzt in die Liste.'));dialog.append(success);try{await onSaved?.(event.data);success.querySelector('p').textContent='Dein Eintrag ist gespeichert und wird in der Liste als „Prüfung ausstehend“ angezeigt.';}catch(error){success.querySelector('p').textContent='Dein Eintrag ist gespeichert. Die Liste konnte gerade nicht aktualisiert werden. Bitte lade sie erneut.';}const done=make('button','Zurück zur Liste');done.type='button';done.addEventListener('click',()=>dialog.close());success.append(done);done.focus();iframe.remove();};window.addEventListener('message',listener);dialog.addEventListener('close',()=>{window.removeEventListener('message',listener);dialog.remove();});dialog.showModal();}
 window.LCNCatalogRelations={combo,entryDialog,request};
 // Keep notifications aligned with the content column and the active navigation blue.
 document.addEventListener('DOMContentLoaded',()=>{
  const content=document.querySelector('#view-content'),nav=document.querySelector('.side-nav');
  function positionFeedback(){
   let left=0,right=innerWidth;
   if(content&&nav){const area=content.getBoundingClientRect(),side=nav.getBoundingClientRect();if(side.width>0&&side.height>0&&side.right<=area.left+2){left=Math.max(0,area.left);right=Math.min(innerWidth,area.right);}}
   document.documentElement.style.setProperty('--feedback-center',((left+right)/2)+'px');
   document.documentElement.style.setProperty('--feedback-max-width',Math.max(0,right-left-32)+'px');
   const circle=nav?.querySelector('a[aria-current] .nav-number');
   if(circle)document.documentElement.style.setProperty('--feedback-blue',getComputedStyle(circle).backgroundColor);
  }
  positionFeedback();window.addEventListener('resize',positionFeedback);
  if(window.ResizeObserver){const observer=new ResizeObserver(positionFeedback);if(content)observer.observe(content);if(nav)observer.observe(nav);}
 });
 document.addEventListener('DOMContentLoaded',()=>{
  const therapy=document.querySelector('.ux-detail[data-treatment-id]'),doctorId=Number(new URLSearchParams(location.search).get('id')),type=therapy?'treatment':'doctor',id=therapy?Number(therapy.dataset.treatmentId):doctorId;
  if(!id||(!therapy&&!document.querySelector('.detail-layout')))return;
  let catalog=null,loading=false,reloadRequested=false;const loadWaiters=[];const selected=new Set();let pendingSymptoms=[];
  async function refreshPendingSymptoms(){try{const data=await request('api/symptom_proposal.php?type='+type+'&id='+id);pendingSymptoms=data.pending;paintPendingSymptoms();}catch{}}
  function paintPendingSymptoms(){const list=document.querySelector('[data-symptom-ranking]');if(!list)return;const current=[...list.querySelectorAll('[data-pending-symptom]')].map(n=>n.dataset.pendingSymptom).join(',');if(current===pendingSymptoms.map(n=>String(n.id)).join(','))return;list.querySelectorAll('[data-pending-symptom]').forEach(n=>n.remove());pendingSymptoms.forEach(item=>{const row=make('li',null,'catalog-pending-symptom');row.dataset.pendingSymptom=String(item.id);row.append(make('span',item.name),make('small','Prüfung ausstehend'));list.append(row);});}
  document.addEventListener('lcn-propose-symptom',async event=>{
    if(type!=='treatment')return;const name=String(event.detail?.name||'').trim();if(name.length<2)return;
    try{await request('api/symptom_proposal.php',{type,id,name});await refreshPendingSymptoms();window.dispatchEvent(new Event('lcn-symptoms-updated'));const input=document.querySelector('[data-symptom-search]');if(input)input.value='';}catch(error){alert(error.message);}
  });
  request('api/symptom_proposal.php',{type,id,action:'activate_own_pending'}).then(data=>{
   if(data.activated!==0)window.dispatchEvent(new Event('lcn-symptoms-updated'));
  }).finally(refreshPendingSymptoms).catch(()=>{});
  async function load(){if(loading){reloadRequested=true;return new Promise(resolve=>loadWaiters.push(resolve));}loading=true;try{catalog=await request('api/catalog_relations.php?type='+type+'&id='+id);if(type==='treatment'){
   const toProvider=(item,pending=false)=>{const data=catalog.items.find(n=>n.id===item.id)||item,loc=item.location||{};return {dr_id:item.id||0,name:item.name||data.name,href:item.id?'arzt_detail.html?id='+item.id:'arzt_detail.html?submission_id='+item.submission_id,lat:loc.lat??(data.loc_lat==null?null:Number(data.loc_lat)),lng:loc.lng??(data.loc_lng==null?null:Number(data.loc_lng)),city:loc.city||data.loc_city||data.meta||'',country:loc.country||data.loc_country||'',place:[loc.postal_code||data.loc_plz,loc.city||data.loc_city||data.meta].filter(Boolean).join(' '),pending,own:item.own,submission_id:item.submission_id,status:pending?'Prüfung ausstehend':''};};
   const providers=(catalog.linked||[]).map(other=>catalog.items.find(item=>item.id===other)).filter(Boolean).map(item=>toProvider(item));
   providers.push(...(catalog.pending||[]).map(item=>toProvider(item,true)));
   window.dispatchEvent(new CustomEvent('lcn-provider-catalog',{detail:{providers,contributed:(catalog.pending||[]).some(item=>item.own)}}));
  }if(type==='doctor')window.dispatchEvent(new CustomEvent('lcn-pending-treatments',{detail:(catalog.pending||[]).map(item=>({...item,category:catalog.items.find(n=>n.id===item.id)?.meta||''}))}));document.querySelectorAll('[data-catalog-add]').forEach(n=>n._combo?.refresh());paintPendingRelations();}catch(error){document.querySelectorAll('[data-catalog-status]').forEach(n=>n.textContent=error.message);}finally{loading=false;if(reloadRequested){reloadRequested=false;await load();}loadWaiters.splice(0).forEach(resolve=>resolve());}}
  let feedback={};
  const relationKey=other=>{const ids=pair(other);return 'd:'+ids.doctor_id+':t:'+ids.treatment_id;};
  async function loadFeedback(){try{feedback=(await request('api/catalog_relation_feedback.php')).feedback;document.querySelectorAll('[data-relation-feedback]').forEach(updateFeedback);window.dispatchEvent(new CustomEvent('lcn-relation-feedback',{detail:feedback}));}catch{}}
  function feedbackSubject(box){
   const short=text=>text.length>40?text.slice(0,37).trimEnd()+'…':text;
   const statement=box.dataset.feedbackStatement||'';
   const names=[...statement.matchAll(/„([^“]+)“/g)].map(match=>match[1]);
   if(/^Behandler:innen „/.test(statement)&&names.length>1)return short(names[1])+' wird angeboten';
   if(/Bestandteil/.test(statement)&&names.length>1)return 'Bestandteil: '+short(names[0])+' → '+short(names[1]);
   if(/Alias/.test(statement)&&names.length>1)return 'Alias: '+short(names[0])+' ↔ '+short(names[1]);
   if(/Kombination/.test(statement)&&names.length)return 'Kombination: '+short(names[0]);
   if(names.length>1)return 'Zuordnung: '+short(names[0])+' → '+short(names[1]);
   if(names.length)return short(names[0]);
   return short(statement.replace(/ \(Vorschlag.*$/, '').replace(/\.$/,''))||'diese Zuordnung';
  }
  function feedbackTooltipSubject(box){
   if(box.closest('[data-relationship-stages]')&&box.dataset.feedbackStatement)return box.dataset.feedbackStatement;
   if(box.closest('.ux-combination-assertion')&&box.dataset.feedbackStatement)return box.dataset.feedbackStatement;
   const statement=(box.dataset.feedbackStatement||'').replace(/„[^“]*“/g,'');
   const key=box.dataset.relationFeedback||'';
   if(key.startsWith('d:')||/^Behandler:innen /.test(statement)||box.closest('.catalog-report-column,.catalog-card-report,.nd-provider-footer,[data-pending-relation]'))return type==='doctor'?'Die angezeigte Therapie wird von dieser Person oder Praxis angeboten.':'Die angezeigte Person oder Praxis bietet die oben genannte Therapie an.';
   if(box.closest('.ux-alternative-tile,.ux-alternative-feedback'))return 'Die angezeigte Therapie stellt eine Alternative zur aktuell geöffneten Therapie dar.';
   if(key.startsWith('combo:')||box.closest('[data-combination-parent]'))return 'Die angezeigten Einträge bilden zusammen diese Kombination.';
   if(/Alias/.test(statement))return 'Die angezeigten Einträge bezeichnen dieselbe Therapie.';
   if(/Bestandteil/.test(statement)||box.closest('.ux-combination-part'))return 'Die angezeigte Therapie ist Bestandteil dieser Kombination.';
   if(key.startsWith('bn:')||/Handelsname/.test(statement))return 'Die angezeigte Therapie ist ein Handelsname für den zugehörigen Wirkstoff.';
   if(/Anwendungsform/.test(statement))return 'Die angezeigte Therapie ist eine Anwendungsform der zugehörigen Substanz.';
   if(/Stoffvariante/.test(statement))return 'Die angezeigte Therapie ist eine Stoffvariante der zugehörigen Substanz.';
   if(/Anwendung/.test(statement))return 'Der angezeigte Eintrag ist eine Anwendung des zugehörigen Verfahrens.';
   if(key.startsWith('bs:'))return 'Die angezeigte Therapie ist der zugehörigen Substanz zugeordnet.';
   if(key.startsWith('ag:')||box.closest('[data-relationship-stages]'))return box.closest('[data-relationship-stages]')?.querySelector('[data-stage="0"] h4')?.textContent==='Medikamentengruppe'?'Der angezeigte Wirkstoff gehört zur zugehörigen Medikamentengruppe.':'Die angezeigte Therapie ist ein Verfahren der zugehörigen Gruppe.';
   return feedbackSubject(box);
  }
  function negateFeedbackSubject(subject){
   for(const [positive,negative] of [
    [' stellt eine Alternative',' stellt nicht eine Alternative'],
    [' bilden zusammen eine eigenständige Kombinationstherapie.',' bilden zusammen keine eigenständige Kombinationstherapie.'],
    [' werden gemeinsam durchgeführt.',' werden nicht gemeinsam durchgeführt.'],
    [' bezeichnen dieselbe',' bezeichnen nicht dieselbe'],
    [' ist ',' ist nicht '],
    [' gehört zur ',' gehört nicht zur '],
    [' wird von dieser Person oder Praxis angeboten.',' wird von dieser Person oder Praxis nicht angeboten.'],
    [' bietet die oben genannte Therapie an.',' bietet die oben genannte Therapie nicht an.']
   ])if(subject.includes(positive))return subject.replace(positive,negative);
   return 'Diese Zuordnung ist nicht korrekt.';
  }
  function feedbackMessage(box,stance){
   return (stance===1?'Bestätige: ':'Widerspreche: ')+feedbackSubject(box);
  }
  let feedbackNotice=null,feedbackNoticeTimer;
  function showFeedbackNotice(text,error=false,tone='neutral',host=document.body){
   if(!feedbackNotice){feedbackNotice=make('div',null,'catalog-feedback-notice');feedbackNotice.setAttribute('role','status');feedbackNotice.setAttribute('aria-live','polite');feedbackNotice.setAttribute('aria-atomic','true');const message=make('span'),close=make('button','×');close.type='button';close.setAttribute('aria-label','Hinweis schließen');close.addEventListener('click',()=>{clearTimeout(feedbackNoticeTimer);feedbackNotice.hidden=true;});feedbackNotice.append(message,close);}
   if(feedbackNotice.parentElement!==host)host.append(feedbackNotice);
   feedbackNotice.hidden=false;feedbackNotice.classList.toggle('is-error',error);feedbackNotice.dataset.tone=error?'oppose':tone;
   const message=feedbackNotice.firstElementChild,separator=text.indexOf(':');message.replaceChildren();
   if(separator>=0){message.append(make('strong',text.slice(0,separator+1),'catalog-feedback-action'),make('span',text.slice(separator+1).trim(),'catalog-feedback-subject'));}
   else message.textContent=text;
   clearTimeout(feedbackNoticeTimer);feedbackNoticeTimer=setTimeout(()=>{feedbackNotice.hidden=true;},2000);
  }
  window.LCNCatalogRelations.showFeedbackNotice=showFeedbackNotice;
  function updateFeedback(box){
   const value=feedback[box.dataset.relationFeedback]||{confirm:0,oppose:0,own:0};
   box.querySelectorAll('[data-stance]').forEach(button=>{
    const stance=Number(button.dataset.stance),count=stance===1?value.confirm:value.oppose;
    button.textContent=box.dataset.feedbackStatement&&!box.classList.contains('catalog-feedback-standard')?((stance===1?'Zustimmen':'Widersprechen')+' · '+count):(stance===1?'✓ ':'× ')+count;
    button.setAttribute('aria-pressed',String(value.own===stance));
    const selected=value.own===stance;
    const action=selected?(stance===1?'Zustimmung zurücknehmen':'Widerspruch zurücknehmen'):(stance===1?'Zustimmen':'Widersprechen');
    const positiveSubject=feedbackTooltipSubject(box),subject=stance===-1?negateFeedbackSubject(positiveSubject):positiveSubject;
    button.dataset.feedbackAction=action;button.dataset.feedbackSubject=subject;
    button.dataset.feedbackTone=selected?'neutral':stance===1?'confirm':'oppose';
    const description=action+': '+subject;
    button.dataset.lcnTooltip=description;button.removeAttribute('title');button.setAttribute('aria-label',description+' · '+count+' Stimmen');
   });
  }
  const pendingFeedback=new Map();
  function withStance(value,next){
   const own=value?.own||0;
   return {confirm:Math.max(0,Number(value?.confirm||0)-(own===1?1:0)+(next===1?1:0)),oppose:Math.max(0,Number(value?.oppose||0)-(own===-1?1:0)+(next===-1?1:0)),own:next};
  }
  function paintFeedbackKey(key){
   document.querySelectorAll('[data-relation-feedback]').forEach(box=>{
    if(box.dataset.relationFeedback!==key)return;
    updateFeedback(box);
   });
  }
  function feedbackControl(key,statement='',standardStyle=false){
   const box=make('span',null,'catalog-feedback');box.dataset.relationFeedback=key;
   if(statement){box.dataset.feedbackStatement=statement;box.classList.add(standardStyle?'catalog-feedback-standard':'catalog-feedback-explicit');}
   box.setAttribute('role','group');box.setAttribute('aria-label',statement?'Angabe prüfen: '+statement:'Information bestätigen oder widersprechen');
   [1,-1].forEach(stance=>{
    const button=make('button');button.type='button';button.dataset.stance=String(stance);
    button.addEventListener('click',async()=>{
     const previous=feedback[key]&&{...feedback[key]};
     const own=feedback[key]?.own||0,next=own===stance?0:stance;
     const description=next?feedbackMessage(box,stance):'Zurückgenommen: '+feedbackSubject(box);
     feedback[key]=withStance(previous,next);
     paintFeedbackKey(key);
     showFeedbackNotice(description,false,next===0?'neutral':stance===1?'confirm':'oppose');
     const pending=pendingFeedback.get(key);
     if(pending){pending.next=next;pending.revision++;return;}
     const state={next,revision:0,confirmed:previous};
     pendingFeedback.set(key,state);
     try{
      while(true){
       const sent=state.next,revision=state.revision;
       try{
        const result=await request('api/catalog_relation_feedback.php',{key,stance:sent});
        state.confirmed=result.feedback[key];
       }catch(error){
        if(revision!==state.revision)continue;
        if(state.confirmed)feedback[key]=state.confirmed;else delete feedback[key];
        showFeedbackNotice('Rückmeldung fehlgeschlagen. Bitte erneut versuchen.',true);break;
       }
       // Never let an older response undo a more recent click.
       if(revision!==state.revision){feedback[key]=withStance(state.confirmed,state.next);paintFeedbackKey(key);continue;}
       if(state.confirmed)feedback[key]=state.confirmed;else delete feedback[key];
       if(sent!==0){const section=box.closest('.ux-alternative-section,[data-relationship-stages],[data-combination-section],.nd-provider-map');if(section)document.dispatchEvent(new CustomEvent('lcn-guide-contributed',{detail:{topic:section.matches('.nd-provider-map')?'provider':section.matches('.ux-alternative-section')?'alternative':section.matches('[data-relationship-stages]')?'classification':'combination'}}));}
       break;
      }
      window.dispatchEvent(new CustomEvent('lcn-relation-feedback',{detail:feedback}));
     }finally{pendingFeedback.delete(key);paintFeedbackKey(key);}
    });box.append(button);
   });updateFeedback(box);return box;
  }
  loadFeedback();
  function paintPendingRelations(){} // Native views render pending entries.
  function pair(other){return type==='treatment'?{doctor_id:other,treatment_id:id}:{doctor_id:id,treatment_id:other};}
  function report(doctor,treatment,label){const dialog=make('dialog',null,'catalog-report-dialog'),form=make('form'),heading=make('h3','Zuordnung melden'),text=make('p','Du meldest, dass dieses Behandlungsangebot möglicherweise nicht stimmt: '+label),caption=make('label','Hinweis zur Prüfung (optional)'),note=make('textarea'),status=make('p'),send=make('button','Zur Prüfung senden'),cancel=make('button','Abbrechen');note.maxLength=2000;caption.append(note);send.type='submit';cancel.type='button';cancel.addEventListener('click',()=>dialog.close());form.append(heading,text,caption,status,send,cancel);form.addEventListener('submit',async event=>{event.preventDefault();send.disabled=true;try{await request('api/catalog_relations.php',{doctor_id:doctor,treatment_id:treatment,action:'remove',note:note.value});form.replaceChildren(make('h3','Danke für den Hinweis'),make('p','Die Zuordnung wurde zur Prüfung gemeldet.'),cancel);cancel.textContent='Schließen';}catch(error){status.textContent=error.message;send.disabled=false;}});dialog.append(form);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove());dialog.showModal();}
  let scheduled=false;
  function decorate(){scheduled=false;paintPendingSymptoms();
   document.querySelectorAll('[data-treatment-relation-feedback]').forEach(host=>{if(host.querySelector('[data-relation-feedback]'))return;const control=feedbackControl(host.dataset.treatmentRelationFeedback,host.dataset.feedbackStatement||'',host.dataset.feedbackStandard==='1'||!!host.closest('[data-relationship-stages]'));const context=host.closest('.ux-relation-entry,.ux-feedback-relation,.ux-group-membership');const label=context?.querySelector('strong,a')?.textContent?.trim();if(label&&!host.dataset.feedbackStatement){control.dataset.feedbackStatement='Die angezeigte Zuordnung „'+label+'“ ist korrekt.';control.setAttribute('aria-label','Angabe prüfen: '+control.dataset.feedbackStatement);updateFeedback(control);}host.append(control);});
   document.querySelectorAll('[data-symptom-search]').forEach(input=>{const host=input.closest('.ux-symptom-picker')||input.parentElement.parentElement;if(host.querySelector('[data-new-symptom]'))return;const add=make('button','＋ Neues Symptom ergänzen','catalog-new-entry');add.type='button';add.dataset.newSymptom='';host.append(add);add.addEventListener('click',()=>{const dialog=make('dialog',null,'catalog-report-dialog'),form=make('form'),title=make('h3','Symptom ergänzen'),label=make('label','Name des Symptoms'),name=make('input'),note=make('p','Der Vorschlag erscheint sofort mit dem Hinweis „Prüfung ausstehend“ in der Liste. Nach Freigabe kann darüber abgestimmt werden.'),status=make('p'),submit=make('button','Zur Prüfung vorschlagen'),cancel=make('button','Abbrechen');name.type='text';name.required=true;name.minLength=2;name.maxLength=100;name.value=input.value.trim();label.append(name);submit.type='submit';cancel.type='button';cancel.addEventListener('click',()=>dialog.close());form.append(title,label,note,status,submit,cancel);form.addEventListener('submit',async e=>{e.preventDefault();submit.disabled=true;try{await request('api/symptom_proposal.php',{type,id,name:name.value.trim()});await refreshPendingSymptoms();window.dispatchEvent(new Event('lcn-symptoms-updated'));form.replaceChildren(make('h3','Vorschlag gespeichert'),make('p','Das Symptom wird bereits als vorläufiger Eintrag in der Liste angezeigt und liegt zur Prüfung vor.'),cancel);cancel.textContent='Schließen';}catch(error){status.textContent=error.message;submit.disabled=false;}});dialog.append(form);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove());dialog.showModal();});});const target=type==='treatment'?document.querySelector('.nd-provider-map .doctor-results-panel'):document.querySelector('#treatment-section');if(!target)return;paintPendingRelations();
   const addContainer=target.closest('.treatment-list-layout, .nd-provider-map')||target;
   if(!addContainer.querySelector('[data-catalog-add]')){const section=make('section',null,'catalog-relation-add'),heading=make('h3',type==='treatment'?'Behandler:innen hinzufügen':'Therapie hinzufügen'),field=make('div'),status=make('p');field.dataset.catalogAdd='';status.dataset.catalogStatus='';status.setAttribute('role','status');section.append(heading,field,status);addContainer.append(section);field._combo=combo(field,{placeholder:'Name eingeben …',label:type==='treatment'?'Behandler:innen auswählen':'Therapie auswählen',items:()=>catalog?catalog.items.filter(item=>!catalog.linked.includes(item.id)&&!(catalog.pending||[]).some(p=>p.id===item.id)&&!selected.has(item.id)):[],onSelect:item=>{section.querySelector('.catalog-selection-preview')?.remove();status.textContent='';const preview=make('div',null,'catalog-selection-preview'),name=make('strong',item.name),info=make('p','Wird erst nach Freigabe öffentlich hinzugefügt.'),link=make('a','Eintrag ansehen ↗'),actions=make('div',null,'catalog-preview-actions'),send=make('button','Zur Prüfung vorschlagen'),cancel=make('button','Verwerfen');link.href=type==='treatment'?'arzt_detail.html?id='+item.id:'therapie_detail.php?treatment_id='+item.id;link.target='_blank';link.rel='noopener';send.type=cancel.type='button';cancel.addEventListener('click',()=>preview.remove());send.addEventListener('click',async()=>{send.disabled=true;try{await request('api/catalog_relations.php',{...pair(item.id),action:'add'});selected.add(item.id);window.dispatchEvent(new Event('lcn-provider-contributed'));await load();preview.remove();field._combo.refresh();status.textContent='Die Ergänzung wurde zur Prüfung gespeichert.';}catch(error){status.textContent=error.message;send.disabled=false;}});actions.append(send,cancel);preview.append(name,link,info,actions);section.insertBefore(preview,status);return true;},onMissing:query=>entryDialog(type==='treatment'?'doctor':'treatment',query,type==='treatment'?{treatmentId:id}:{doctorId:id},async data=>{window.dispatchEvent(new Event('lcn-provider-contributed'));await load();if(type==='treatment'&&!(catalog?.pending||[]).some(item=>Number(item.submission_id)===Number(data.submission_id)))throw new Error('Der gespeicherte Vorschlag konnte noch nicht aus der Liste gelesen werden.');status.textContent='Der neue Eintrag mit der Zuordnung wurde zur Prüfung gespeichert.';})});if(!catalog)load();}
   const selector=type==='treatment'?'.nd-map-results a[href*="arzt_detail"],.nd-map-results [data-catalog-feedback-key]':'a[href*="therapie_detail"],[data-catalog-feedback-key]';(target.closest('.treatment-list-layout, .nd-provider-map')||target).querySelectorAll(selector).forEach(link=>{if(link.dataset.relationReport)return;const url=new URL(link.href||location.href,location.href),other=Number(url.searchParams.get(type==='treatment'?'id':'treat_id')||url.searchParams.get('treatment_id'));if(!other&&!link.dataset.catalogFeedbackKey)return;link.dataset.relationReport='1';const profileName=document.querySelector('#header-placeholder .profile h1,#header-placeholder .profile h2,.profile-copy h1,.profile-copy h2')?.textContent?.trim();const linkedName=link.textContent.trim();const statement=type==='doctor'?'Behandler:innen „'+(profileName||'diese behandelnde Person')+'“ bietet die Therapie „'+linkedName+'“ an.':'Behandler:innen „'+linkedName+'“ bietet die Therapie „'+(profileName||document.querySelector('h1')?.textContent?.trim()||'diese Therapie')+'“ an.';const button=feedbackControl(link.dataset.catalogFeedbackKey||relationKey(other),statement,true);const row=link.closest('tr');if(row){const table=row.closest('table');if(!table.querySelector('[data-catalog-report-heading]')){const head=table.tHead?.rows[0]||table.rows[0];const th=make('th','Rückmeldungen','catalog-report-column');th.scope='col';th.dataset.catalogReportHeading='';head.append(th);table.querySelectorAll('[data-pending-relation]').forEach(row=>{if(row.cells.length<head.cells.length){const key=row.querySelector('a')?relationKey(Number(new URL(row.querySelector('a').href).searchParams.get(type==='treatment'?'id':'treatment_id'))):'s:'+row.dataset.pendingRelation;row.insertCell().append(feedbackControl(key));}});}const cell=row.querySelector(':scope > [data-catalog-report-cell]')||row.appendChild(make('td',null,'catalog-report-column'));cell.append(button);}else{const card=link.closest('article');if(card){let footer=card.querySelector('.nd-provider-footer,.catalog-card-report');if(!footer){footer=make('div',null,'catalog-card-report');card.append(footer);}footer.append(button);if(card.matches('.treatment-result-card')){let heading=card.querySelector('.treatment-card-heading');if(!heading){heading=make('div',null,'treatment-card-heading');const title=card.querySelector('h4');card.prepend(heading);if(title)heading.append(title);}heading.append(footer);}}else link.after(button);}});
  }
  new MutationObserver(()=>{if(!scheduled){scheduled=true;requestAnimationFrame(decorate);}}).observe(document.querySelector('#view-content')||document.body,{childList:true,subtree:true});decorate();
 });
})();
