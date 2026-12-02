document.addEventListener('DOMContentLoaded',()=>{

 const id=document.querySelector('[data-treatment-id]')?.dataset.treatmentId,host=document.querySelector('.ux-treatment-identity');if(!id||!host)return;

 const make=(tag,text)=>{const el=document.createElement(tag);if(text)el.textContent=text;return el;};

 const fields={treatmentname:['Name',host.querySelector('h3')?.textContent||''],typ:['Kategorie',host.querySelector('.ux-identity-category-field strong')?.dataset.categoryValue??host.querySelector('.ux-identity-category-field strong')?.textContent??''],unterkategorie:['Unterkategorie',host.closest('#ueberblick')?.querySelector('.ux-identity-subcategory-field strong')?.textContent||'']};

 const controls=make('div'),notice=make('small');controls.className='catalog-feedback catalog-feedback-standard ux-taxonomy-feedback';controls.setAttribute('aria-label','Angaben zur Therapie prüfen');notice.className='ux-taxonomy-notice';notice.setAttribute('role','status');host.prepend(controls);

 let data={},busy=true;const confirm=make('button'),oppose=make('button','×');confirm.type=oppose.type='button';controls.append(confirm,oppose);

 const notify=(text,error=false,tone='neutral')=>window.LCNCatalogRelations.showFeedbackNotice(text,error,tone);

 function paintSuggestedCategories(){
  const container=host.querySelector('.ux-identity-fields');if(!container)return;
  container.querySelectorAll('[data-taxonomy-preview]').forEach(el=>el.remove());
  const missing=value=>!String(value||'').trim();
  const suggestions=data.suggestions||[];
  const category=fields.typ[1]||suggestions.find(s=>s.field==='typ')?.choice||'';
  const categorySuggested=missing(fields.typ[1])&&!!category;
  const subcategory=missing(fields.unterkategorie[1])?suggestions.find(s=>s.field==='unterkategorie'&&s.category===category)?.choice: null;
  for(const [field,value] of [['typ',categorySuggested?category:null],['unterkategorie',subcategory]]){
   if(!value)continue;
   const row=make('div'),label=make('span',fields[field][0]),name=make('strong',value);
   row.className='ux-identity-field';row.dataset.taxonomyPreview=field;row.append(label,name);container.append(row);
  }
 }

 function paint(){paintSuggestedCategories();for(const [button,stance] of [[confirm,1],[oppose,-1]]){const count=(stance===1?data.confirm:data.oppose)||0,selected=data.own===stance,action=selected?(stance===1?'Bestätigung zurücknehmen':'Widerspruch zurücknehmen'):(stance===1?'Bestätigen':'Widersprechen'),subject=stance===1?'Name und Kategorien der angezeigten Therapie sind korrekt.':'Name oder Kategorien der angezeigten Therapie sind nicht korrekt.';button.textContent=(stance===1?'✓ ':'× ')+count;button.setAttribute('aria-pressed',String(selected));button.dataset.stance=String(stance);button.dataset.feedbackAction=action;button.dataset.feedbackSubject=subject;button.dataset.feedbackTone=selected?'neutral':stance===1?'confirm':'oppose';button.dataset.lcnTooltip=action+': '+subject;button.removeAttribute('title');button.setAttribute('aria-label',action+': '+subject+' · '+count+' Stimmen');button.disabled=busy;}}

 async function vote(stance){if(stance===1&&data.own===-1&&!await confirmWithdrawal())return false;busy=true;paint();try{data=await request('overview',{stance});notify((stance===0?'Zurückgenommen: ':stance===1?'Bestätige: ':'Widerspreche: ')+fields.treatmentname[1],false,stance===0?'neutral':stance===1?'confirm':'oppose');return true;}catch(error){notify(error.message,true);return false;}finally{busy=false;paint();}}

 async function request(field,body,category){const params=new URLSearchParams({id,field});if(category!==undefined)params.set('category',category);const response=await fetch('api/treatment_taxonomy_feedback.php'+(body?'':'?'+params),body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:Number(id),field,...body})}:{cache:'no-store'});const result=await response.json();if(!response.ok||!result.ok)throw Error(result.error||'Rückmeldung konnte nicht gespeichert werden.');return result;}

 confirm.addEventListener('click',()=>{if(host.querySelector('[data-taxonomy-preview]')){openDialog();return;}vote(data.own===1?0:1);});

 for(const button of [confirm,oppose])button.lcnTooltipAction={label:'Vorschläge ansehen',onClick:openDialog};

 async function confirmWithdrawal(field){

  return new Promise(resolve=>{

   const dialog=make('dialog'),title=make('h3','Wirklich zurücknehmen?'),text=make('p',field==='typ'&&data.own_choices?.unterkategorie?'Dein Vorschlag für die Kategorie und die dazugehörige Unterkategorie werden zurückgenommen.':field?'Nur dein Änderungsvorschlag für „'+fields[field][0]+'“ wird zurückgenommen. Deine Stimmen und Änderungen bei den anderen Feldern bleiben erhalten.':data.own===1?'Deine Bestätigung wird zurückgenommen.':'Dein Widerspruch und alle deine Änderungsvorschläge zu dieser Therapie werden gestrichen.'),actions=make('div'),cancel=make('button','Änderungen behalten'),remove=make('button','Ja, zurücknehmen');

   dialog.className='catalog-report-dialog ux-taxonomy-withdraw';title.id='taxonomy-withdraw-title';dialog.setAttribute('aria-labelledby',title.id);actions.className='ux-taxonomy-withdraw-actions';cancel.type=remove.type='button';remove.className='ux-taxonomy-withdraw-confirm';cancel.autofocus=true;let confirmed=false;

   cancel.addEventListener('click',()=>dialog.close());remove.addEventListener('click',()=>{confirmed=true;dialog.close();});const view=make('button','Änderungen ansehen');view.type='button';let viewRequested=false;view.addEventListener('click',()=>{viewRequested=true;dialog.close();});actions.append(view,cancel,remove);dialog.append(title,text,actions);document.body.append(dialog);dialog.addEventListener('close',()=>{dialog.remove();resolve(confirmed);if(viewRequested&&!document.querySelector('.ux-correction-therapy[open]'))openDialog();},{once:true});dialog.showModal();

  });

 }

 oppose.addEventListener('click',async()=>{if(data.own===-1){if(await confirmWithdrawal())await vote(0);return;}openDialog();});

 host.querySelector('[data-taxonomy-edit-category]')?.addEventListener('click',()=>{if(!busy)openDialog('typ');});

 function openDialog(initialField){

  const mobile=matchMedia('(max-width: 600px)').matches,drafts=new Map();
  let selectedField=typeof initialField==='string'?initialField:undefined,saving=false;
  const dialog=make('dialog');dialog.className='catalog-report-dialog ux-taxonomy-dialog ux-taxonomy-community ux-correction-therapy';
  dialog.classList.toggle('ux-correction-mobile',mobile);

  const title=make('h3','Angaben zur Therapie korrigieren'),intro=make('p','Schlage eine Änderung vor oder unterstütze einen Vorschlag der Community.'),content=make('div'),status=make('p'),cancel=make('button','Schließen');title.id='taxonomy-dialog-title';dialog.setAttribute('aria-labelledby',title.id);status.setAttribute('role','status');cancel.type='button';cancel.addEventListener('click',()=>dialog.close());const footer=make('div'),hint=make('small','Eine Auswahl je Feld. Kategorie und Unterkategorie werden gemeinsam vorgeschlagen.');footer.className='ux-taxonomy-dialog-footer';footer.append(hint,cancel);dialog.append(title,intro,content,status,footer);document.body.append(dialog);dialog.addEventListener('close',()=>{dialog.remove();oppose.focus();});

  const back=make('button','Zurück zur Übersicht');
  if(mobile){
   title.tabIndex=-1;
   title.autofocus=true;
   back.type='button';
   cancel.dataset.close='';
   back.onclick=()=>showField();
   hint.hidden=true;
   footer.prepend(back);
  }
  dialog.addEventListener('cancel',e=>{if(saving)e.preventDefault();});

  const textKey=value=>String(value??'').trim().toLocaleLowerCase('de');
  const activeCategory=()=>drafts.get('typ')?.trim()||data.category;
  const storedValue=field=>field==='unterkategorie'&&textKey(activeCategory())!==textKey(data.category)
   ?textKey(activeCategory())===textKey(fields.typ[1])?fields.unterkategorie[1]:''
   :data.own_choices?.[field]??fields[field][1];
  const draftValue=field=>drafts.get(field==='unterkategorie'?'unterkategorie:'+textKey(activeCategory()):field);
  const changed=field=>draftValue(field)!==undefined&&textKey(draftValue(field))!==textKey(storedValue(field));

  function updateDraftConfirm(){
   if(!mobile)return;
   const submit=content.querySelector('[data-draft-confirm]');
   if(submit)submit.disabled=saving||!changed(selectedField);
  }
  function showField(field){
   selectedField=field;
   status.textContent='';
   render();
   dialog.scrollTop=0;
   title.focus({preventScroll:true});
  }
  function draftInput(field,value){
   drafts.set(field==='unterkategorie'?'unterkategorie:'+textKey(activeCategory()):field,value);
   updateDraftConfirm();
  }
  function setSaving(active){
   saving=active;
   dialog.querySelectorAll('button,input,select').forEach(el=>el.disabled=active);
   updateDraftConfirm();
  }
  async function saveDrafts(onlyField){
   if(saving||!changed(onlyField))return;
   const changes=[onlyField];
   const category=activeCategory();
   if(onlyField==='unterkategorie'&&changed('typ'))changes.unshift('typ');
   const corrections={},clear_fields=[];
   for(const field of changes){
    const value=draftValue(field).trim();
    const original=field!=='unterkategorie'||textKey(category)===textKey(fields.typ[1]);
    if(original&&textKey(value)===textKey(fields[field][1])&&data.own_choices[field]){
     clear_fields.push(field);
    }else if(value.length<2||value.length>150||field!=='unterkategorie'&&textKey(value)===textKey(fields[field][1])){
     if(selectedField!==field)showField(field);
     status.textContent='Bitte eine andere Angabe mit 2 bis 150 Zeichen eingeben.';
     return;
    }else corrections[field]=value;
   }
   setSaving(true);
   try{
    data=await request('overview',{stance:-1,corrections,clear_fields});
    for(const field of changes)drafts.delete(field==='unterkategorie'?'unterkategorie:'+textKey(category):field);
    paint();
    if(!dialog.open)return;
    render();
    status.textContent=Object.keys(corrections).length>1?'Deine Vorschläge wurden zur Prüfung gespeichert.':Object.keys(corrections).length?'Dein Vorschlag wurde zur Prüfung gespeichert.':'Deine Änderung wurde zurückgenommen.';
   }catch(error){status.textContent=error.message;}finally{setSaving(false);}
  }

  async function save(field,choice){if(saving)return;setSaving(true);try{data=await request(field,{stance:-1,choice});paint();notify('Widerspreche: '+fields.treatmentname[1]+' · '+fields[field][0]+': '+choice,false,'oppose');render();status.textContent=mobile?'Deine Bestätigung für den Vorschlag wurde gespeichert.':field==='typ'?'Kategorie übernommen. Wähle jetzt eine passende Unterkategorie.':'Deine Auswahl wurde gespeichert.';if(field==='typ'&&!mobile){const next=dialog.querySelector('[data-taxonomy-field=unterkategorie] .ux-taxonomy-edit');next.click();next.scrollIntoView({block:'nearest'});}}catch(error){status.textContent=error.message;}finally{setSaving(false);}}

  function render(){
   const state=data,grid=make('div');
   grid.className='ux-taxonomy-community-fields';
   content.replaceChildren(grid);
   if(mobile){
    dialog.classList.toggle('ux-correction-picker',!selectedField);
    title.textContent=selectedField?fields[selectedField][0]:'Angaben zur Therapie korrigieren';
    intro.textContent='Welche Angabe möchtest du korrigieren?';
    intro.hidden=Boolean(selectedField);
    back.hidden=!selectedField;
    if(!selectedField){
     for(const [field,[label]] of Object.entries(fields)){
      const option=make('button',label);
      option.type='button';
      option.onclick=()=>showField(field);
      grid.append(option);
     }
     return;
    }
   }

    for(const [field,[label,current]] of Object.entries(fields)){
     if(mobile&&field!==selectedField)continue;

     const section=make('section'),heading=make('h4',label),existing=make('p','Aktuell: '+(current||'Noch keine Angabe')),list=make('div'),edit=make('button',field==='treatmentname'?'Name / Schreibweise ändern':label+' ändern'),editor=make('div');heading.className='ux-taxonomy-field-title';existing.className='ux-taxonomy-current';edit.className='ux-taxonomy-edit';editor.className='ux-taxonomy-editor';section.dataset.taxonomyField=field;list.className='ux-taxonomy-proposals';edit.type='button';editor.hidden=true;if(field==='treatmentname'){heading.textContent='Name:';existing.textContent=current;section.classList.add('ux-taxonomy-name-card');}

     if(field==='unterkategorie')existing.textContent='Zur Kategorie: '+state.category;

     if(state.own_choices[field]){const selected=make('p','Deine Auswahl: '+state.own_choices[field]);selected.className='ux-taxonomy-selected';section.append(selected);}

     const category=mobile?activeCategory():state.category;
     const proposals=state.suggestions.filter(s=>s.field===field&&(field!=='unterkategorie'||textKey(s.category)===textKey(category)||!mobile&&s.own));list.append(make('h5','Aktuelle Angabe'));

     const fieldVote=state.field_votes[field],confirmed=fieldVote.own===1;
     const currentRow=make('article'),currentName=make('strong',current||'Noch keine Angabe'),currentInfo=make('small','Aktueller Eintrag · Bestätigungen dieser Angabe'),currentActions=make('span'),currentVote=make('button','✓ '+(fieldVote.confirm||0));
     currentRow.className='ux-taxonomy-current-option';
     currentActions.className='catalog-feedback catalog-feedback-standard ux-taxonomy-proposal-actions';
     currentVote.type='button';
     currentVote.setAttribute('aria-pressed',String(confirmed));
     currentVote.setAttribute('aria-label',(confirmed?'Bestätigung zurücknehmen: ':'Aktuelle Angabe bestätigen: ')+(current||label));
     currentVote.dataset.feedbackAction=confirmed?'Bestätigung zurücknehmen':'Bestätigen';
     currentVote.dataset.feedbackSubject=label+': '+current;
     currentVote.dataset.feedbackTone=confirmed?'neutral':'confirm';
     currentVote.dataset.lcnTooltip=currentVote.dataset.feedbackAction+': '+currentVote.dataset.feedbackSubject;
     currentVote.addEventListener('click',async()=>{
      if(saving)return;
      setSaving(true);
      try{
       if(fieldVote.own===-1&&!await confirmWithdrawal(field))return;
       data=await request(field,{stance:confirmed?0:1});
       paint();
       notify((confirmed?'Zurückgenommen: ':'Bestätige: ')+label,false,confirmed?'neutral':'confirm');
       render();
       status.textContent=confirmed?'Deine Bestätigung wurde zurückgenommen.':'Deine Bestätigung wurde gespeichert.';
      }catch(error){status.textContent=error.message;}finally{setSaving(false);}
     });
     currentActions.append(currentVote);
     currentRow.append(currentName);
     if(!mobile)currentRow.append(currentInfo);
     currentRow.append(currentActions);
     list.append(currentRow);
     list.append(make('h5','Vorschläge aus der Community'));

     if(!proposals.length){const empty=make('p','Keine vorhanden.');empty.className='ux-taxonomy-no-alternatives';list.append(empty);}

     for(const proposal of proposals){

      const row=make('article'),name=make('strong',proposal.choice),count=make('small','Prüfung ausstehend'+(field==='unterkategorie'&&proposal.category!==state.category?' · Zur Kategorie: '+proposal.category:'')),actions=make('span'),join=make('button','✓ '+proposal.count);actions.className='catalog-feedback catalog-feedback-standard ux-taxonomy-proposal-actions';join.type='button';join.setAttribute('aria-pressed',String(proposal.own));join.dataset.feedbackAction=proposal.own?'Bestätigung zurücknehmen':'Bestätigen';join.dataset.feedbackSubject=proposal.choice;join.dataset.feedbackTone=proposal.own?'neutral':'confirm';join.dataset.lcnTooltip=join.dataset.feedbackAction+': '+proposal.choice;join.setAttribute('aria-label',join.dataset.lcnTooltip);

      join.addEventListener('click',async()=>{
       if(saving)return;
       if(proposal.own){
        setSaving(true);
        try{
         if(!await confirmWithdrawal(field))return;
         data=await request(field,{stance:0});
         paint();
         notify('Zurückgenommen: '+label,false,'neutral');
         render();
         status.textContent='Deine Stimme wurde zurückgenommen.';
        }catch(error){status.textContent=error.message;}finally{setSaving(false);}
       }else if(mobile&&field==='unterkategorie'&&changed('typ')){
        draftInput(field,proposal.choice);
        await saveDrafts(field);
       }else await save(field,proposal.choice);
      });
      actions.append(join);
      row.append(name);
      if(!mobile)row.append(count);
      row.append(actions);
      list.append(row);

     }

     async function openEditor(focus){
      editor.hidden=false;
      if(editor.childElementCount)return;
      const apply=make('button','✓');
      if(mobile){apply.dataset.draftConfirm='';apply.setAttribute('aria-label',label+': Vorschlag speichern und bestätigen');}
      if(field==='treatmentname'){
       const form=make('form'),caption=make('label'),input=make('input');
       form.className='ux-taxonomy-name-form';
       input.type='text';
       input.value=draftValue(field)??storedValue(field);
       input.required=true;input.minLength=2;input.maxLength=150;
       input.setAttribute('aria-label','Name bearbeiten');
       apply.type='submit';
       if(!mobile)apply.setAttribute('aria-label','Namenskorrektur übernehmen');
       else input.oninput=()=>draftInput(field,input.value);
       caption.append(input);form.append(caption,apply);
       form.addEventListener('submit',async event=>{
        event.preventDefault();
        const value=input.value.trim();
        if(mobile){draftInput(field,input.value);await saveDrafts(field);return;}
        if(value===current.trim()){status.textContent='Bitte ändere den Namen, bevor du die Korrektur übernimmst.';return;}
        await save(field,value);
       });
       editor.append(form);
       if(focus)input.focus();
       return;
      }

      const picker=make('div'),editorRow=make('div');
      editorRow.className='ux-correction-editor-row';
      if(mobile){
       apply.type='button';
       apply.onclick=()=>saveDrafts(field);
       editorRow.append(picker,apply);
       editor.append(editorRow);
      }else editor.append(picker);
      let options=[];
      async function choose(value){
       if(mobile){draftInput(field,value);return true;}
       if(value.trim().length<2){status.textContent='Bitte mindestens zwei Zeichen eingeben.';return false;}
       await save(field,value.trim());
       return true;
      }
      const combo=window.LCNCatalogRelations.combo(picker,{label:field==='unterkategorie'?'Unterkategorie für '+category:label+' suchen oder eingeben',items:()=>options.map((name,id)=>({id:id+1,name})),missingLabel:'＋ Neue '+label+' hinzufügen',retainSelection:true,onSelect:item=>choose(item.name),onMissing:choose,inlineList:mobile,onInput:mobile?value=>draftInput(field,value):undefined});
      if(mobile){
       const input=picker.querySelector('input');
       input.maxLength=150;
       input.value=draftValue(field)??storedValue(field);
      }
      try{
       const result=await request(field,undefined,mobile&&field==='unterkategorie'?category:undefined);
       if(editor.isConnected){options=result.options;combo.refresh();}
      }catch(error){if(editor.isConnected)status.textContent=error.message;}
     }
     if(mobile){
      heading.hidden=existing.hidden=true;
      const submission=make('div');
      submission.className='ux-correction-submission';
      submission.append(make('h5','Eigener Vorschlag'),editor);
      section.append(heading,existing,list,submission);
      grid.append(section);
      openEditor(false);
      updateDraftConfirm();
     }else{
      edit.addEventListener('click',()=>{
       if(field==='treatmentname')existing.hidden=editor.hidden;
       if(editor.hidden)openEditor(true);
       else editor.hidden=true;
      });
      section.append(heading,existing,edit,editor,list);
      grid.append(section);
     }
    }

  }

  dialog.showModal();
  status.textContent='Vorschläge werden geladen …';
  request('overview').then(state=>{
   if(!dialog.open)return;
   data=state;
   paint();
   status.textContent='';
   render();
   if(!mobile&&selectedField)dialog.querySelector(`[data-taxonomy-field="${selectedField}"] .ux-taxonomy-edit`)?.click();
  }).catch(error=>{status.textContent=error.message;});

 }

 paint();request('overview').then(result=>{data=result;busy=false;paint();}).catch(error=>{notify(error.message,true);});

});

