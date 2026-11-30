(() => {
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const entryTypes = {
    doctor:'Ärzt:in', practice:'Praxis', clinic:'Klinik', other:'Anlaufstelle',
    coach:'Coach und Berater:in', content_creator:'Content-Creator:in', naturopath:'Naturheilkundler:in',
    therapist:'Therapeut:in', physiotherapist:'Physiotherapeut:in', psychotherapist:'Psychotherapeut:in',
    alternative_practitioner:'Heilpraktiker:in', occupational_therapist:'Ergotherapeut:in',
    speech_therapist:'Logopäd:in', nutrition_counsellor:'Ernährungsberater:in',
    osteopath:'Osteopath:in', psychologist:'Psycholog:in', sports_therapist:'Sporttherapeut:in'
  };
  function normalizeType(value) {
    const text=String(value||'').trim();
    if(Object.hasOwn(entryTypes,text))return text;
    const aliases={osteopath:'osteopath','osteopathin':'osteopath',psychologe:'psychologist',psychologin:'psychologist',sporttherapeut:'sports_therapist',arzt:'doctor','ärztin':'doctor','arzt / ärztin':'doctor','ärzt:innen':'doctor',praxis:'practice',klinik:'clinic',anlaufstelle:'other',coach:'coach',coaches:'coach','content creator':'content_creator',naturheilkundler:'naturopath',therapeut:'therapist',physiotherapeut:'physiotherapist',psychotherapeut:'psychotherapist',heilpraktiker:'alternative_practitioner',ergotherapeut:'occupational_therapist','logopäde':'speech_therapist','ernährungsberater':'nutrition_counsellor'};
    return aliases[text.toLocaleLowerCase('de')]||Object.keys(entryTypes).find(key=>entryTypes[key].toLocaleLowerCase('de')===text.toLocaleLowerCase('de'))||text;
  }
  const typeValues=value=>[...new Set(String(value||'').split('\n').map(normalizeType).filter(Boolean))].sort();
  const typeLabel=value=>typeValues(value).map(v=>entryTypes[v]||v).join(' · ');
  window.LCNDoctorEntryTypes={labels:entryTypes,normalize:normalizeType,format:typeLabel};
  let profile, id, own = {}, loadedId, totals = {}, options = {}, proposals = [], countryCodes = [], itemVotes = {}, fieldVotes = {}, busy = false;
  const countryNames=new Intl.DisplayNames(['de'],{type:'region'});
  const countryLabel=value=>{const text=String(value||'').trim();return /^[A-Za-z]{2}$/.test(text)?countryNames.of(text.toUpperCase()):text;};
  window.LCNDoctorCountryLabel=countryLabel;
  const termNames = values => (values || []).map(v => v.term_label).filter(Boolean).join('\n');
  function groups() {
    const d=profile.item,r=profile.research||{};
    return {
      identity: {title:'Name und Praxis',fields:[['name','Name',d.dr_display_name],['organization','Praxis / Organisation',d.dr_org_name],['type','Einordnung der behandelnden Person',typeValues(d.dr_type).join('\n')]]},
      medical: {title:'Medizinisches Profil',fields:[['specialty','Fachrichtungen',termNames(r.specialty||profile.terms?.specialty)],['specializations','Spezialisierungen',termNames(r.specializations)],['qualifications','Zusatzqualifikationen',termNames(r.qualifications)]]},
      location: {title:'Standort',fields:[['address','Adresse',[[d.loc_street,d.loc_housenumber].filter(Boolean).join(' '),[d.loc_plz,d.loc_city].filter(Boolean).join(' ')].filter(Boolean).join(', ')],['country','Land',countryCodes.find(code=>code===String(d.loc_country||'').toUpperCase()||countryLabel(code).toLocaleLowerCase('de')===String(d.loc_country||'').toLocaleLowerCase('de'))||d.loc_country],['additional','Weitere Standorte',(r.locations||[]).filter(l=>Number(l.loc_id)!==Number(d.loc_id)).map(l=>[l.loc_label,l.loc_street,l.loc_plz,l.loc_city,l.loc_country].filter(Boolean).join(', ')).join('\n')]]},
      contact: {title:'Kontakt',fields:[['phone','Telefon',d.loc_phone||d.dr_phone],['email','E-Mail',d.loc_email||d.dr_email],['website','Website',d.loc_website||d.dr_website]]}
    };
  }
  async function request(body) {
    const response=await fetch('api/doctor_profile_feedback.php'+(body?'':'?id='+id),body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,...body})}:{});
    const data=await response.json();if(!response.ok||!data.ok)throw Error(data.error||'Rückmeldung konnte nicht geladen werden.');
    own=data.own||{};totals=data.totals||{};options=data.options||{};proposals=data.proposals||[];countryCodes=data.country_codes||[];fieldVotes=data.field_votes||{};itemVotes=data.item_votes||{};paint();return data;
  }
  function paint() {
    document.querySelectorAll('[data-profile-feedback]').forEach(el=>{
      const key=el.dataset.profileFeedback, vote=own[key]?.stance;
      const title=groups()[key].title;
      el.innerHTML=`<div class="catalog-feedback catalog-feedback-standard" role="group" aria-label="${esc(title)} prüfen">${[1,-1].map(stance=>{
        const selected=vote===stance, count=totals[key]?.[stance===1?'confirm':'oppose']||0;
        const action=stance===1?(selected?'Zustimmung zurücknehmen':'Zustimmen'):(vote===-1?'Widerspruch zurücknehmen':'Widersprechen');
        const subject=stance===1?`Die Angaben im Bereich „${title}“ sind korrekt.`:`Die Angaben im Bereich „${title}“ sind nicht korrekt oder unvollständig. Du kannst sie korrigieren und ergänzen.`;
        return `<button type="button" data-profile-${stance===1?'confirm':'oppose'}="${key}" data-stance="${stance}" aria-pressed="${selected}" data-feedback-action="${esc(action)}" data-feedback-subject="${esc(subject)}" data-feedback-tone="${selected?'neutral':stance===1?'confirm':'oppose'}" data-lcn-tooltip="${esc(action+': '+subject)}" aria-label="${esc(action+': '+subject)} · ${count} Stimmen" ${busy?'disabled':''}>${stance===1?'✓':'×'} ${count}</button>`;
      }).join('')}</div>`;
      el.querySelectorAll('button').forEach(button=>{button.lcnTooltipAction={label:'Vorschläge ansehen',onClick:()=>showProposals(key)};});
    });
  }
  function notify(message, error=false, tone='neutral', dialog) {
    if(window.LCNCatalogRelations?.showFeedbackNotice){window.LCNCatalogRelations.showFeedbackNotice(message,error,tone,dialog);return;}
    const el=document.getElementById('feedback');if(el){el.textContent=message;el.classList.add('show');}
  }
  async function showProposals(key, field) {
    if(busy)return;
    busy=true;paint();
    try{await request();open(key, field);}catch(err){notify(err.message,true);}finally{busy=false;paint();}
  }
  function confirmWithdrawal(key,field) {
    return new Promise(resolve=>{
      const dialog=document.createElement('dialog');dialog.className='catalog-report-dialog ux-taxonomy-withdraw';
      const title=document.createElement('h3');title.id='profile-withdraw-title';title.textContent='Wirklich zurücknehmen?';dialog.setAttribute('aria-labelledby',title.id);
      const text=document.createElement('p');
      text.textContent=field?`Nur dein Änderungsvorschlag für „${groups()[key].fields.find(f=>f[0]===field)[1]}“ wird zurückgenommen. Deine Stimmen und Änderungen bei den anderen Feldern bleiben erhalten.`:own[key]?.stance===1?`Deine Bestätigung für „${groups()[key].title}“ wird zurückgenommen.`:`Dein Widerspruch und alle deine Änderungsvorschläge für „${groups()[key].title}“ werden gestrichen. Die anderen Bereiche bleiben erhalten.`;
      const actions=document.createElement('div');actions.className='ux-taxonomy-withdraw-actions';let confirmed=false,viewRequested=false;
      for(const [label,action] of [['Änderungen ansehen','view'],['Änderungen behalten','keep'],['Ja, zurücknehmen','remove']]){
        const button=document.createElement('button');button.type='button';button.textContent=label;
        if(action==='remove')button.className='ux-taxonomy-withdraw-confirm';if(action==='keep')button.autofocus=true;
        button.onclick=()=>{confirmed=action==='remove';viewRequested=action==='view';dialog.close();};actions.append(button);
      }
      dialog.append(title,text,actions);document.body.append(dialog);dialog.onclose=()=>{dialog.remove();resolve(confirmed);if(viewRequested&&!document.querySelector('.doctor-profile-dialog[open]'))showProposals(key);};dialog.showModal();
    });
  }
  async function saveStance(key,stance) {
    busy=true;paint();
    try{await request({section:key,stance});notify(stance===1?'Bestätige: Die Angaben im Bereich „'+groups()[key].title+'“ sind korrekt.':'Zurückgenommen: Deine Rückmeldung für „'+groups()[key].title+'“ wurde zurückgenommen.',false,stance===1?'confirm':'neutral');}
    catch(err){notify(err.message,true);}finally{busy=false;paint();}
  }
  const lines=value=>[...new Set(String(value||'').split('\n').map(v=>v.trim()).filter(Boolean))];
  function open(key, field) {
    const group=groups()[key],dialog=document.createElement('dialog');
    const mobile=window.matchMedia('(max-width: 600px)').matches;
    const drafts=new Map();
    let selectedField=field,saving=false;
    dialog.className='catalog-report-dialog ux-taxonomy-dialog ux-taxonomy-community doctor-profile-dialog';
    dialog.classList.toggle('doctor-profile-mobile-dialog',mobile);
    dialog.setAttribute('aria-labelledby','profile-correction-title');
    dialog.innerHTML=`<h3 id="profile-correction-title">${esc(group.title)} korrigieren</h3><p>Schlage eine Änderung vor oder unterstütze einen Vorschlag der Community.</p><div class="ux-taxonomy-community-fields"></div><p role="status" aria-live="polite"></p><div class="ux-taxonomy-dialog-footer"><small>Änderungen und Stimmen werden direkt gespeichert. Mit Enter oder Zustimmen (✓) bestätigen.</small><button type="button" data-close>Schließen</button></div>`;
    const content=dialog.querySelector('.ux-taxonomy-community-fields'),status=dialog.querySelector('[role="status"]');
    const title=dialog.querySelector('h3'),intro=title.nextElementSibling;
    const footer=dialog.querySelector('.ux-taxonomy-dialog-footer'),closeButton=footer.querySelector('[data-close]');
    let otherFields,saveButton;
    if(mobile){
      title.tabIndex=-1;
      title.autofocus=true;
      otherFields=document.createElement('button');
      otherFields.type='button';
      otherFields.textContent='Zurück zur Übersicht';
      otherFields.onclick=()=>showField();
      footer.prepend(otherFields);
      footer.querySelector('small').hidden=true;
      saveButton=document.createElement('button');
      saveButton.type='button';
      saveButton.className='doctor-profile-save';
      saveButton.textContent='Speichern';
      saveButton.onclick=()=>saveDrafts();
      footer.append(saveButton);
    }
    const display=(field,value)=>field==='type'?typeLabel(value):field==='country'?countryLabel(value):value;
    const currentValue=field=>String(group.fields.find(([key])=>key===field)[2]??'');
    const savedValue=field=>own[key]?.corrections?.[field]??currentValue(field);
    const comparable=(field,value)=>field==='type'?typeValues(value).join('\n'):value.trim();
    const hasDraft=field=>{
      const draft=drafts.get(field);
      return draft&&(draft.error||comparable(field,draft.value)!==comparable(field,savedValue(field)));
    };
    function updateDraftActions(){
      if(!mobile)return;
      const pending=[...drafts.keys()].some(hasDraft);
      const showActions=Boolean(selectedField)||pending;
      dialog.classList.toggle('doctor-profile-draft-actions',showActions);
      saveButton.hidden=!showActions;
      saveButton.disabled=saving||!pending;
      const confirm=content.querySelector('[data-draft-confirm]');
      if(confirm)confirm.disabled=saving||!hasDraft(selectedField);
    }
    function setDraft(field,value,details){
      drafts.set(field,{value,...details});
      updateDraftActions();
    }
    function setSaving(active){
      saving=busy=active;
      paint();
      dialog.querySelectorAll('button,input,select,textarea').forEach(el=>el.disabled=active);
      updateDraftActions();
    }
    async function saveDrafts(onlyField){
      if(saving||busy)return;
      const fields=[...drafts.keys()].filter(field=>(!onlyField||field===onlyField)&&hasDraft(field));
      if(!fields.length)return;
      const invalid=fields.find(field=>drafts.get(field).error);
      if(invalid){
        if(selectedField!==invalid)showField(invalid);
        status.textContent=drafts.get(invalid).error;
        return;
      }
      const corrections={},clear_fields=[];
      for(const field of fields){
        const value=comparable(field,drafts.get(field).value);
        if(value===comparable(field,currentValue(field)))clear_fields.push(field);
        else corrections[field]=value;
      }
      setSaving(true);
      try{
        await request({section:key,stance:-1,corrections,clear_fields});
        fields.forEach(field=>drafts.delete(field));
        if(!dialog.open)return;
        render();
        status.textContent=Object.keys(corrections).length>1?'Deine Vorschläge wurden zur Prüfung gespeichert.':Object.keys(corrections).length?'Dein Vorschlag wurde zur Prüfung gespeichert.':'Deine Änderung wurde zurückgenommen.';
      }catch(err){status.textContent=err.message;}
      finally{setSaving(false);}
    }
    function draftButton(field,label,type='button'){
      const button=document.createElement('button');
      button.type=type;
      button.dataset.draftConfirm='';
      button.textContent='✓';
      button.setAttribute('aria-label',label+': Vorschlag speichern und bestätigen');
      if(type==='button')button.onclick=()=>saveDrafts(field);
      return button;
    }
    function tooltip(button,action,subject,tone='confirm'){
      button.dataset.feedbackAction=action;button.dataset.feedbackSubject=subject;button.dataset.feedbackTone=tone;button.dataset.lcnTooltip=action+': '+subject;button.setAttribute('aria-label',action+': '+subject);
    }
    async function save(field,stance,value,supporting=false){
      if(saving||busy)return false;
      if(stance!==-1&&fieldVotes[key]?.[field]?.own===-1&&!await confirmWithdrawal(key,field))return false;
      if(stance===-1){
        value=String(value??'').trim();
        const current=String(group.fields.find(f=>f[0]===field)[2]||'').trim();
        if(value===current){status.textContent='Diese Angabe entspricht dem aktuellen Eintrag. Du kannst ihn mit Zustimmen (✓) bestätigen.';return false;}
        if(value===own[key]?.corrections?.[field]){status.textContent='Diese Auswahl ist bereits gespeichert.';return false;}
      }
      setSaving(true);
      try{
        await request({section:key,field,stance,...(stance===-1?{corrections:{[field]:value}}:{})});
        if(!dialog.open)return true;
        render();status.textContent=supporting?'Deine Bestätigung für den Vorschlag wurde gespeichert.':stance===-1?'Dein Vorschlag wurde zur Prüfung gespeichert.':stance===1?'Deine Bestätigung wurde gespeichert.':'Deine Stimme wurde zurückgenommen.';
        notify((stance===1||supporting?'Bestätige: ':stance===-1?'Widerspreche: ':'Zurückgenommen: ')+group.fields.find(f=>f[0]===field)[1],false,stance===1||supporting?'confirm':stance===-1?'oppose':'neutral',dialog);
        return true;
      }catch(err){status.textContent=err.message;return false;}
      finally{setSaving(false);}
    }
    async function voteEntry(field,entry,stance){
      if(saving||busy)return;
      setSaving(true);
      try{await request({section:key,field,entry,stance});if(dialog.open){render();status.textContent=stance===1?'„'+display(field,entry)+'“ wurde bestätigt.':'Deine Bestätigung für „'+display(field,entry)+'“ wurde zurückgenommen.';}}
      catch(err){status.textContent=err.message;}
      finally{setSaving(false);}
    }
    function entryControls(field,entry){
      const vote=itemVotes[key]?.[field]?.[entry]||{confirm:0,own:0};
      const controls=document.createElement('span');controls.className='catalog-feedback catalog-feedback-standard ux-taxonomy-proposal-actions profile-entry-votes';
      const button=document.createElement('button');button.type='button';button.dataset.entryConfirm=entry;button.textContent='✓ '+vote.confirm;button.setAttribute('aria-pressed',String(vote.own===1));
      tooltip(button,vote.own===1?'Zustimmung zurücknehmen':'Zustimmen',display(field,entry),vote.own===1?'neutral':'confirm');button.onclick=()=>voteEntry(field,entry,vote.own===1?0:1);controls.append(button);return controls;
    }
    function showField(field){
      selectedField=field;
      status.textContent='';
      render();
      dialog.scrollTop=0;
      title.focus({preventScroll:true});
    }
    function render(){
      content.replaceChildren();
      if(mobile){
        const choice=group.fields.find(([field])=>field===selectedField);
        dialog.classList.toggle('doctor-profile-field-picker',!choice);
        title.textContent=choice?.[1]||group.title+' korrigieren';
        intro.textContent='Welche Angabe möchtest du korrigieren?';
        intro.hidden=Boolean(choice);
        otherFields.hidden=!choice;
        updateDraftActions();
        if(!choice){
          for(const [field,label] of group.fields){
            const button=document.createElement('button');
            button.type='button';
            button.textContent=label;
            button.onclick=()=>showField(field);
            content.append(button);
          }
          return;
        }
      }
      for(const [field,label,current] of group.fields){
        if(mobile && field!==selectedField)continue;
        const correction=own[key]?.corrections?.[field],vote=fieldVotes[key]?.[field]||{confirm:0,oppose:0,own:0};
        const section=document.createElement('section');section.dataset.profileField=field;
        section.innerHTML=`<h4 class="ux-taxonomy-field-title">${esc(label)}</h4><p class="ux-taxonomy-current">${esc(display(field,current)||'Noch keine Angabe')}</p><button type="button" class="ux-taxonomy-edit">${esc(label)} ändern</button><div class="ux-taxonomy-editor" hidden></div><div class="ux-taxonomy-proposals"><h5>Aktuelle Angabe und Vorschläge</h5><article class="ux-taxonomy-current-option"><strong>${esc(display(field,current)||'Noch keine Angabe')}</strong><small>Aktueller Eintrag · Bestätigungen dieser Angabe</small><span class="catalog-feedback catalog-feedback-standard ux-taxonomy-proposal-actions"><button type="button" data-current-confirm aria-pressed="${vote.own===1}">✓ ${vote.confirm}</button></span></article></div>`;
        const confirm=section.querySelector('[data-current-confirm]');tooltip(confirm,vote.own===1?'Zustimmung zurücknehmen':'Zustimmen',mobile?display(field,current)||'Noch keine Angabe':label);
        confirm.onclick=()=>save(field,vote.own===1?0:1);
        if(!mobile&&correction!==undefined){const selected=document.createElement('p');selected.className='ux-taxonomy-selected';selected.textContent='Deine Auswahl: '+(display(field,correction)||'Angabe entfernen');section.prepend(selected);}
        const list=section.querySelector('.ux-taxonomy-proposals');
        let pending=proposals.filter(p=>p.section===key&&p.field===field);
        if((key==='medical'||field==='type'||field==='additional')){
          const baseline=lines(current),grouped=new Map();
          for(const proposal of pending){
            const proposed=lines(proposal.value);
            const deltas=[...baseline.filter(v=>!proposed.includes(v)).map(term=>({term,operation:'remove'})),...proposed.filter(v=>!baseline.includes(v)).map(term=>({term,operation:'add'}))];
            for(const delta of deltas){const hash=delta.operation+':'+delta.term;const existing=grouped.get(hash)||{...delta,count:0,own:false};existing.count+=proposal.count;existing.own=existing.own||proposal.own||correction===proposal.value;grouped.set(hash,existing);}
          }
          pending=[...grouped.values()];
        }
        if(!pending.length){const empty=document.createElement('p');empty.className='ux-taxonomy-no-alternatives';empty.textContent='Keine vorhanden.';list.append(empty);}
        for(const proposal of pending){
          const supported=proposal.own||(proposal.value!==undefined&&correction===proposal.value),row=document.createElement('article');
          if((key==='medical'||field==='type'||field==='additional')){
            row.dataset.changeOperation=proposal.operation;row.dataset.changeTerm=proposal.term;
            const action=proposal.operation==='remove'?'entfernen':'hinzufügen';
            row.innerHTML=`<strong>${esc(display(field,proposal.term))} <span class="profile-change-label ${proposal.operation}">${action}</span></strong><small>${supported?'Deine Änderung · ':''}Prüfung ausstehend</small><span class="catalog-feedback catalog-feedback-standard ux-taxonomy-proposal-actions"><button type="button" data-proposal-confirm aria-pressed="${supported}">✓ ${proposal.count}</button></span>`;
            const apply=()=>{
              const values=lines(own[key]?.corrections?.[field]??current),include=proposal.operation==='add'?!supported:supported;
              const next=include?[...new Set([...values,proposal.term])]:values.filter(v=>v!==proposal.term);
              // Restore original order so undoing one delta keeps the other deltas intact.
              const baseline=lines(current),ordered=[...baseline.filter(v=>next.includes(v)),...next.filter(v=>!baseline.includes(v))];
              return ordered.join('\n')===baseline.join('\n')?save(field,0):save(field,-1,ordered.join('\n'),mobile&&!supported);
            };
            const join=row.querySelector('[data-proposal-confirm]');tooltip(join,supported?'Änderung zurücknehmen':'Änderung unterstützen',display(field,proposal.term)+' '+action,supported?'neutral':proposal.operation==='remove'?'oppose':'confirm');join.onclick=apply;
            list.append(row);continue;
          }
          row.innerHTML=`<strong>${esc(display(field,proposal.value)||'Angabe entfernen')}</strong><small>Prüfung ausstehend</small><span class="catalog-feedback catalog-feedback-standard ux-taxonomy-proposal-actions"><button type="button" data-proposal-confirm aria-pressed="${supported}">✓ ${proposal.count}</button></span>`;
          const join=row.querySelector('[data-proposal-confirm]');tooltip(join,supported?'Vorschlag zurücknehmen':'Zustimmen',display(field,proposal.value)||'Angabe entfernen',supported?'neutral':'confirm');join.onclick=()=>save(field,supported?0:-1,proposal.value,mobile&&!supported);
          list.append(row);
        }
        const edit=section.querySelector('.ux-taxonomy-edit'),editor=section.querySelector('.ux-taxonomy-editor');
        const currentRow=section.querySelector('.ux-taxonomy-current-option');
        edit.onclick=event=>{
          editor.hidden=!editor.hidden;edit.setAttribute('aria-expanded',String(!editor.hidden));
          if(editor.hidden)return;if(editor.childElementCount){editor.querySelector('input,select')?.focus();return;}
          if(key==='medical'){
            editor.classList.add('doctor-profile-medical-editor');
            const draft=drafts.get(field);
            const values=draft?.terms??lines(correction??current),terms=document.createElement('div');terms.className='doctor-profile-terms';
            const updateTerms=(next,query='')=>{
              const term=query.trim();
              setDraft(field,lines([...next,term].join('\n')).join('\n'),{terms:next,query,error:term.length===1?'Bitte mindestens zwei Zeichen eingeben.':''});
            };
            const saveTerms=next=>{
              if(mobile){updateTerms(next);render();return true;}
              return next.join('\n')===lines(current).join('\n')&&correction!==undefined?save(field,0):save(field,-1,next.join('\n'));
            };
            for(const term of values){const row=document.createElement('div');row.className='profile-term';const name=document.createElement('span');name.textContent=term;const remove=document.createElement('button');remove.type='button';remove.textContent='×';remove.setAttribute('aria-label',term+': als falsch markieren');remove.onclick=()=>{if(mobile){updateTerms(values.filter(v=>v!==term),editor.querySelector('input').value);render();}else saveTerms(values.filter(v=>v!==term));};row.append(name,remove);terms.append(row);}editor.append(terms);
            const picker=document.createElement('div');picker.className='doctor-profile-inline-add';editor.append(picker);
            const choices=()=>((options[field]||[]).filter(v=>!values.some(x=>x.toLocaleLowerCase('de')===v.toLocaleLowerCase('de'))).map((name,id)=>({id:id+1,name})));
            const add=term=>{term=term.trim();if(term.length<2){status.textContent='Bitte mindestens zwei Zeichen eingeben.';return false;}return saveTerms([...values,term]);};
            window.LCNCatalogRelations.combo(picker,{label:label+' ergänzen',items:choices,missingLabel:'＋ Neuen Eintrag hinzufügen',onSelect:item=>add(item.name),onMissing:add,onInput:mobile?query=>updateTerms(values,query):undefined});
            const input=picker.querySelector('input');input.placeholder='Weiteren Eintrag hinzufügen …';
            if(mobile){
              input.value=draft?.query??'';
              editor.append(draftButton(field,label));
            }
            input.addEventListener('keydown',async e=>{
              if(e.isComposing||!['Enter','Tab'].includes(e.key)||e.shiftKey)return;
              const text=input.value.trim();if(!text)return;
              const active=input.getAttribute('aria-activedescendant');
              if(e.key==='Enter'&&active)return; // Shared picker handles the highlighted option.
              e.preventDefault();e.stopImmediatePropagation();
              const highlighted=active?picker.querySelector('[id="'+active+'"]')?.textContent:null;
              const exact=choices().find(v=>v.name.toLocaleLowerCase('de')===text.toLocaleLowerCase('de'));
              const saved=await add(highlighted||exact?.name||text);
              if(saved){
                const index=group.fields.findIndex(f=>f[0]===field),next=e.key==='Tab'?group.fields[index+1]?.[0]:field;
                (mobile&&e.key==='Tab'?otherFields:next?dialog.querySelector(`[data-profile-field="${next}"] input[role="combobox"]`):closeButton)?.focus();
              }
            },true);
            if(mobile&&event!==false)input.focus();
            return;
          }
          if(field==='country'){
            const picker=document.createElement('div');editor.append(picker);
            const choices=()=>countryCodes.map(code=>({id:code,name:countryLabel(code)})).sort((a,b)=>a.name.localeCompare(b.name,'de'));
            const findCountry=query=>{
              const normalized=query.trim().toLocaleLowerCase('de');
              return choices().find(item=>item.id.toLowerCase()===normalized||item.name.toLocaleLowerCase('de')===normalized);
            };
            const choose=item=>{
              if(!mobile)return save(field,-1,item.id);
              setDraft(field,item.id,{query:item.name});
              return true;
            };
            window.LCNCatalogRelations.combo(picker,{label:'Land suchen oder auswählen',items:choices,retainSelection:true,onSelect:choose,onInput:mobile?query=>{
              const item=findCountry(query);
              setDraft(field,item?.id??savedValue(field),{query,error:item||!query.trim()&&!savedValue(field)?'':'Bitte ein Land aus der Länderauswahl auswählen.'});
            }:undefined});
            const input=picker.querySelector('input');input.placeholder='Land suchen oder auswählen …';
            if(mobile){
              input.value=drafts.get(field)?.query??countryLabel(savedValue(field));
              editor.append(draftButton(field,label));
            }
            input.addEventListener('keydown',e=>{
              if(e.key!=='Enter'||e.isComposing||input.hasAttribute('aria-activedescendant'))return;
              e.preventDefault();
              const item=findCountry(input.value);
              if(item)choose(item);else status.textContent='Bitte ein Land aus der Länderauswahl auswählen.';
            });if(event!==false)input.focus();return;
          }
          const form=document.createElement('form');form.className='ux-taxonomy-name-form';
          const initial=mobile?drafts.get(field)?.value??savedValue(field):correction??current??'';
          if(field==='address'){
            form.classList.add('doctor-profile-address-form');
            const value=String(initial),comma=value.lastIndexOf(',');
            const streetLine=(comma>=0?value.slice(0,comma):value).trim(),cityLine=comma>=0?value.slice(comma+1).trim():'';
            const streetMatch=streetLine.match(/^(.*?)\s+(\d+[\p{L}]?(?:\s*[-/–]\s*\d+[\p{L}]?)?)$/u),cityMatch=cityLine.match(/^(\S*\d\S*)\s+(.+)$/);
            const parts=drafts.get(field)?.parts??{street:streetMatch?streetMatch[1]:streetLine,house_number:streetMatch?streetMatch[2]:'',postal_code:cityMatch?cityMatch[1]:'',city:cityMatch?cityMatch[2]:cityLine};
            form.innerHTML=`<div class="doctor-profile-address-fields">${[['street','Straße'],['house_number','Hausnummer'],['postal_code','Postleitzahl'],['city','Stadt']].map(([name,caption])=>`<label>${caption}<input type="text" name="${name}" aria-label="${caption}" maxlength="${name==='street'||name==='city'?200:30}" value="${esc(parts[name])}" autocomplete="off"></label>`).join('')}</div>`;
          }else if(field==='type'){
            const selected=typeValues(initial),choices=[...new Set([...Object.keys(entryTypes),...typeValues(current),...selected])];
            form.classList.add('doctor-profile-type-form');
            form.innerHTML=`<fieldset><legend>${esc(label)} · Mehrfachauswahl möglich</legend><div class="doctor-profile-type-choices">${choices.map(v=>`<label><input type="checkbox" name="provider_type" value="${esc(v)}" ${selected.includes(v)?'checked':''}><span>${esc(entryTypes[v]||v)}</span></label>`).join('')}</div></fieldset>`;
          }else if(mobile&&field==='additional')form.innerHTML=`<label><textarea aria-label="${esc(label)}" maxlength="2000" rows="2">${esc(initial)}</textarea></label>`;
          else form.innerHTML=`<label><input type="text" aria-label="${esc(label)}" maxlength="2000" value="${esc(initial)}"></label>`;
          const apply=mobile?draftButton(field,label,'submit'):document.createElement('button');
          if(!mobile){apply.type='submit';apply.textContent='✓';apply.setAttribute('aria-label',label+': Korrektur übernehmen');}
          form.append(apply);
          const input=form.querySelector('input,textarea');
          function readForm(){
            if(field==='address'){
              const parts=Object.fromEntries(new FormData(form));
              const line=(...keys)=>keys.map(key=>parts[key].trim()).filter(Boolean).join(' ');
              return {value:[line('street','house_number'),line('postal_code','city')].filter(Boolean).join(', '),parts};
            }
            if(field==='type'){
              const selected=[...form.querySelectorAll('[name="provider_type"]:checked')].map(el=>el.value).sort();
              return {value:selected.join('\n'),error:selected.length?'':'Bitte mindestens eine Einordnung auswählen.'};
            }
            return {value:input.value};
          }
          if(mobile)form.oninput=()=>{const {value,...details}=readForm();setDraft(field,value,details);};
          form.onsubmit=e=>{
            e.preventDefault();
            const {value,error,...details}=readForm();
            if(mobile){
              setDraft(field,value,{error,...details});
              saveDrafts(field);
            }else if(error)status.textContent=error;
            else save(field,-1,value);
          };
          if(field==='type')form.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();form.requestSubmit();}});
          editor.append(form);
          if(event!==false){
            input.focus();
            if(mobile&&input.type==='text'&&field!=='address')input.select();
          }
        };
        if(field==='type'||field==='additional'||key==='medical'){
          const entries=lines(current);
          if(entries.length){
            for(const entry of entries){
              const row=document.createElement('article');row.className='ux-taxonomy-current-option';
              const name=document.createElement('strong');name.textContent=display(field,entry);
              row.append(name);
              if(!mobile){const note=document.createElement('small');note.textContent='Aktueller Eintrag';row.append(note);}
              row.append(entryControls(field,entry));
              currentRow.before(row);
            }
            currentRow.remove();
          }
        }
        content.append(section);
        if(field==='address'){
          section.classList.add('doctor-profile-address-section');
        }
        if(key==='medical'){
          section.classList.add('doctor-profile-medical-field');
          section.querySelector('.ux-taxonomy-selected')?.remove();
        }
        list.querySelector('h5').textContent='Vorschläge aus der Community';
        const currentTitle=document.createElement('h5');
        currentTitle.textContent='Aktuelle Angabe';
        list.prepend(currentTitle,...list.querySelectorAll('.ux-taxonomy-current-option'));
        if(mobile){
          section.querySelector('.ux-taxonomy-field-title').hidden=true;
          section.querySelector('.ux-taxonomy-current').hidden=true;
          list.querySelectorAll('article>small').forEach(element=>element.remove());
          const submission=document.createElement('div');
          submission.className='doctor-profile-submission';
          const submissionTitle=document.createElement('h5');
          submissionTitle.textContent='Eigener Vorschlag';
          submission.append(submissionTitle,editor);
          section.append(submission);
          edit.remove();
          edit.onclick(false);
          updateDraftActions();
        }else if(field==='address'){
          edit.hidden=true;section.querySelector('.ux-taxonomy-current').hidden=true;
          edit.onclick(false);
        }else if(key==='medical'){
          edit.hidden=true;section.querySelector('.ux-taxonomy-current').hidden=true;
          edit.onclick(false);
        }
      }
    }
    const trigger=document.activeElement;document.body.append(dialog);closeButton.onclick=()=>dialog.close();
    dialog.addEventListener('cancel',e=>{if(saving)e.preventDefault();});
    dialog.onclose=()=>{dialog.remove();const active=document.querySelector(`[data-profile-oppose="${key}"]`);(trigger?.isConnected?trigger:active)?.focus();};
    render();dialog.showModal();dialog.scrollTop=0;
    if(!mobile&&field){const section=dialog.querySelector(`[data-profile-field="${field}"]`);section?.querySelector('.ux-taxonomy-edit')?.click();section?.scrollIntoView({block:'nearest'});}
  }
  document.addEventListener('click',async e=>{
    const editType=e.target.closest('[data-profile-edit-type]');
    if(editType){if(profile&&!busy)await showProposals('identity','type');return;}
    const oppose=e.target.closest('[data-profile-oppose]');
    if(oppose&&!busy){
      const key=oppose.dataset.profileOppose;
      if(own[key]?.stance===-1){if(await confirmWithdrawal(key))await saveStance(key,0);}
      else await showProposals(key);
      return;
    }
    const confirm=e.target.closest('[data-profile-confirm]');if(!confirm||busy)return;
    const key=confirm.dataset.profileConfirm;
    if(own[key]?.stance===1){await saveStance(key,0);return;}
    if(own[key]?.stance===-1&&!await confirmWithdrawal(key))return;
    await saveStance(key,1);
  });
  window.addEventListener('lcn-doctor-rendered',async e=>{
    if(!e.detail?.data||e.detail.submission)return;profile=e.detail.data;id=e.detail.id;
    const cards = document.querySelectorAll('.overview-identity, [data-overview-group]');
    cards.forEach(card => {
      if (card.querySelector('[data-profile-feedback]')) return;
      const el = document.createElement('div');
      el.className = 'profile-feedback';
      el.dataset.profileFeedback = card.dataset.overviewGroup || 'identity';
      if (card.dataset.overviewGroup) card.append(el);
      else card.prepend(el);
    });
    paint();if(loadedId!==id){loadedId=id;try{await request();}catch{loadedId=null;}}
  });
})();
