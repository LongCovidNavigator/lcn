(() => {
  'use strict';
  const hosts = [...document.querySelectorAll('.nd-provider-map')];
  if (!hosts.length) return;
  const sharedKey = 'lcn_shared_location_preference';
  let origin = null;
  const valid = v => v && v.lat !== null && v.lng !== null && Number.isFinite(Number(v.lat)) && Number.isFinite(Number(v.lng)) && Math.abs(Number(v.lat)) <= 90 && Math.abs(Number(v.lng)) <= 180 && !(Number(v.lat) === 0 && Number(v.lng) === 0);
  try { const saved = JSON.parse(localStorage.getItem(sharedKey)); if (valid(saved)) origin = {...saved, label:saved.location || saved.label || 'Gespeicherter Standort'}; } catch {}
  let relationFeedback={};window.addEventListener('lcn-relation-feedback',event=>{relationFeedback=event.detail||{};entries.forEach(renderProviders);});let ratings={},ratingsLoaded=false;const positiveNode=point=>{
    const container=document.createElement('div'),grid=document.createElement('div'),r=ratings[point.dr_id];
    container.className='nd-provider-rating-summary';grid.className='treatment-card-ratings';grid.setAttribute('role','group');grid.setAttribute('aria-label','Erfahrungen mit Behandler:innen');
    for(const [key,label,tone] of [['healing','Heilung','healing'],['improvement','Verbesserung','improvement'],['neutral','Neutral','neutral'],['worsening','Verschlechterung','negative']]){
      const field=document.createElement('div');field.className='treatment-card-rating treatment-card-rating-'+tone;
      const value=document.createElement('strong');value.textContent=r?Math.round(r[key+'_percent']).toLocaleString('de-DE')+' %':'—';
      const caption=document.createElement('span');caption.textContent=label==='Verschlechterung'?'Verschlech\u00ADterung':label;
      field.append(value,caption);grid.append(field);
    }
    const total=document.createElement('small');total.className='treatment-card-rating-total';total.textContent=r?r.total+' Bewertungen':ratingsLoaded?'Noch keine Bewertungen':'Bewertungen werden geladen …';
    container.append(grid,total);return container;
  };

  const touchViewport = matchMedia('(pointer: coarse)');
  const phoneViewport = matchMedia('(max-width: 600px)');
  let view='cards';try{view=localStorage.getItem('lcn_result_view_preference')==='table'?'table':'cards';}catch{}
  const entries = hosts.map(host => {const providers=JSON.parse(host.querySelector('.nd-map-data').textContent);return {host,providers,points:providers.filter(valid),map:null};});
  const isVisible = ({host}) => !host.closest('[hidden]');
  window.addEventListener('lcn-pending-providers',event=>{entries.forEach(entry=>{entry.providers=entry.providers.filter(p=>!p.pending);const ids=new Set(entry.providers.map(p=>Number(p.dr_id)));entry.providers.push(...(event.detail||[]).filter(p=>!p.dr_id||!ids.has(Number(p.dr_id))));entry.points=entry.providers.filter(valid);const citySelect=entry.host.querySelector('[data-provider-city]');[...new Set(entry.providers.map(p=>p.city).filter(Boolean))].forEach(city=>{if(![...citySelect.options].some(o=>o.value===city)){const option=document.createElement('option');option.value=option.textContent=city;citySelect.append(option);}});render(entry);});});
  const cityLocations=new Map();
  async function approximateCities(entry){
    for(const provider of entry.providers){
      if(!isVisible(entry))return;
      if(valid(provider)||!provider.city)continue;
      const country=({'Deutschland':'de','Österreich':'at','Schweiz':'ch'}[provider.country]||provider.country||'de').toLowerCase();
      const key=country+':'+provider.city;
      if(!cityLocations.has(key))cityLocations.set(key,fetch('api/geocode_location.php?q='+encodeURIComponent(provider.city)+'&country='+encodeURIComponent(country)+'&city_only=1').then(r=>r.json()).then(data=>data.ok&&valid(data.result)?data.result:null).catch(()=>null));
      const point=await cityLocations.get(key);
      if(point&&entry.providers.includes(provider)&&!valid(provider)){
        provider.lat=Number(point.lat);provider.lng=Number(point.lng);provider.approximate=true;
        entry.points=entry.providers.filter(valid);render(entry);
      }
    }
  }
  window.addEventListener('lcn-provider-catalog',event=>{
    entries.forEach(entry=>{
      const existing=new Map(entry.providers.filter(p=>p.dr_id).map(p=>[Number(p.dr_id),p]));
      entry.providers=(event.detail?.providers||[]).map(p=>({...existing.get(Number(p.dr_id)),...p}));
      entry.points=entry.providers.filter(valid);
      const select=entry.host.querySelector('[data-provider-city]');
      for(const city of new Set(entry.providers.map(p=>p.city).filter(Boolean))){if(![...select.options].some(o=>o.value===city)){const option=document.createElement('option');option.value=option.textContent=city;select.append(option);}}
      render(entry);approximateCities(entry);
    });
  });
  const demoButton=document.getElementById('nd-demo-header-toggle');
  let ratingRequest=0,lastRatingMode=null;
  async function loadRatings(){
    if(!entries.some(isVisible))return;
    const demo=demoButton?.getAttribute('aria-pressed')==='true';
    if(lastRatingMode===demo)return;
    lastRatingMode=demo;
    const request=++ratingRequest;
    try{
      const response=await fetch('api/provider_positive_ratings.php?include_dummy='+(demo?'1':'0'));
      const data=await response.json();
      if(!response.ok||!data.ok)throw new Error();
      if(request!==ratingRequest)return;
      ratings=data.ratings;ratingsLoaded=true;entries.forEach(render);
    }catch{if(request===ratingRequest)lastRatingMode=null;}
  }
  if(demoButton)new MutationObserver(loadRatings).observe(demoButton,{attributes:true,attributeFilter:['aria-pressed']});
  function distance(point) {
    const rad = v => Number(v)*Math.PI/180, a = rad(point.lat)-rad(origin.lat), b = rad(point.lng)-rad(origin.lng);
    const h = Math.sin(a/2)**2+Math.cos(rad(origin.lat))*Math.cos(rad(point.lat))*Math.sin(b/2)**2;
    return 6371*2*Math.asin(Math.sqrt(Math.min(1,h)));
  }
  const travelBands=[[20,'Bis 20 km','Unter 30 Min.',5.6],[50,'Über 20–50 km','30–60 Min.',4.2],[100,'Über 50–100 km','Etwa 1–2 Std.',2.8],[300,'Über 100–300 km','Mehrere Stunden',1.4],[800,'Über 300–800 km','Tagesreise',0.7],[Infinity,'Über 800 km','Tagesreise oder länger / ggf. Flug',0]];
  const travelBand=km=>travelBands.findIndex(([limit])=>km<=limit);
  const isOnlineAtHome = (entry, provider) => entry.host.dataset.canTreatAtHome === "1"
    && !provider.pending && Boolean(window.LCNOnline?.get(provider.dr_id).complete);
  function renderTravel(entry,closest){
    let box=entry.host.querySelector('[data-travel-estimate]');
    if(!box){box=document.createElement('section');box.className='travel-estimate';box.dataset.travelEstimate='';entry.host.querySelector('.top-map-location-layout').before(box);}
    const heading=document.createElement('div');heading.className='travel-estimate-heading';
    const title=document.createElement('strong');title.textContent='Anreiseaufwand';
    const result=document.createElement('span');
    heading.append(title,result);box.replaceChildren(heading);
    if(entry.host.dataset.independentAtHome==='1'){
      result.textContent='Für die eigenständige Durchführung zu Hause ist keine Anreise erforderlich.';
      return;
    }
    const online=filteredProviders(entry).find(p=>isOnlineAtHome(entry,p));
    if(!online && entry.host.dataset.homeVisitSetting==='1'){
      result.textContent='Bei einem Hausbesuch kommt die behandelnde Person zu dir. Für dich entfällt die Anreise.';
      return;
    }
    const km=closest?distance(closest):null,index=online||km===null?-1:travelBand(km);
    result.textContent=online?online.name+' · Online-Behandlung (ortsunabhängig)':closest?closest.name+' · '+km.toLocaleString('de-DE',{maximumFractionDigits:1})+' km Luftlinie':origin?'Keine Behandler:innen mit Koordinaten im gewählten Filter.':'Standort eingeben, um die Entfernung einzuordnen.';
    const scale=document.createElement('ol');scale.className='travel-scale';scale.setAttribute('aria-label','Entfernung und Anreiseaufwand');
    const remote=document.createElement('li');remote.className='travel-online-level'+(online?' is-current':'');remote.innerHTML='<strong>Online-Behandlung (ortsunabhängig)</strong><span class="travel-scale-bar" aria-hidden="true"></span><span>Keine Anreise zu Erst- und Folgetermin</span>';scale.append(remote);
    travelBands.forEach(([,range,time,points],i)=>{
      const li=document.createElement('li');li.className='travel-level-'+(i+1)+(i===index?' is-current':'');
      const label=document.createElement('strong');label.textContent=range;
      const bar=document.createElement('span');bar.className='travel-scale-bar';bar.setAttribute('aria-hidden','true');
      const timing=document.createElement('span');timing.textContent=time;
      li.append(label,bar,timing);
      if(i===index){li.setAttribute('aria-current','true');const current=document.createElement('b');current.textContent='Nächste behandelnde Person im Filter';li.append(current);}
      scale.append(li);
    });box.append(scale);
    const details=document.createElement('details'),summary=document.createElement('summary'),note=document.createElement('p');summary.textContent='Wie wird eingeordnet?';
    note.textContent='Die Einordnung zeigt die Luftlinienentfernung zur nächstgelegenen behandelnden Person im aktuellen Filter. Fahrzeiten sind grobe Orientierungswerte, keine Routenberechnung. Sind Erst- und Folgetermin online möglich, entfällt die Anreise zu diesen Terminen. Ob Untersuchungen oder Behandlungen vor Ort nötig sind, muss zusätzlich mit der Praxis geklärt werden.';
    details.append(summary,note);box.append(details);
  }
  function filteredProviders(entry) {
    const {host,providers}=entry;
    const query=host.querySelector('[data-provider-search]').value.trim().toLocaleLowerCase('de');
    const mode=host.dataset.locationMode||'radius';
    const city=mode==='city'?host.querySelector('[data-provider-city]').value:'';
    const radius=host.querySelector('[data-radius]');
    const enabled=mode==='radius'&&host.querySelector('[data-radius-enabled]').checked;
    const includeUnknown=host.querySelector('[data-include-no-coords]');
    if(includeUnknown)includeUnknown.disabled=!enabled;
    host.querySelectorAll('[data-location-mode]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.locationMode===mode)));
    const radiusControls=host.querySelector('[data-location-radius-controls]'),cityControls=host.querySelector('[data-location-city-controls]');
    if(radiusControls)radiusControls.hidden=mode!=='radius';if(cityControls)cityControls.hidden=mode!=='city';
    radius.disabled=false;
    const usable=Boolean(origin && radius.value && radius.validity.valid);
    host.querySelector('[data-location-filter-note]').textContent=enabled && !origin ? 'Bitte zuerst PLZ oder Ort eingeben und einen Ausgangsort übernehmen.' : enabled && !usable ? 'Bitte einen ganzen Radius zwischen 1 und 2000 km eingeben.' : '';
    const specialty=host.querySelector('[data-provider-specialty]')?.value||'';
    const limits=[...host.querySelectorAll('[data-rating-filter]')];
    const matchesRatings=p=>limits.every(input=>{const threshold=Number(input.value),maximum=input.dataset.ratingFilter==='worsening';if(threshold===(maximum?100:0))return true;const value=ratings[p.dr_id]?.[input.dataset.ratingFilter+'_percent'];return value!=null&&(maximum?value<=threshold:value>=threshold);});
    return providers.filter(p=>(!specialty||(p.specialties||[]).includes(specialty)) && matchesRatings(p) && (p.name+' '+p.place).toLocaleLowerCase('de').includes(query) && (!city || p.city?.toLocaleLowerCase('de')===city.toLocaleLowerCase('de')) && (!enabled || !usable || isOnlineAtHome(entry,p) || (valid(p)?distance(p)<=Number(radius.value):Boolean(includeUnknown?.checked))));
  }
  function syncResultsLayout() {
    const filterWidth = touchViewport.matches ? Math.min(screen.width, screen.height) : innerWidth;
    const tablet = document.body.classList.contains('therapy-tablet-layout');
    const layout = tablet ? 'tablet' : filterWidth <= 760 ? 'mobile' : '';
    entries.forEach(({host}) => {
      const results = host.querySelector('.doctor-results-panel');
      results.dataset.providerLayout = layout;
      results.toggleAttribute('data-provider-filters-stacked', filterWidth <= 600);
    });
  }
  touchViewport.addEventListener('change', syncResultsLayout);
  phoneViewport.addEventListener('change', () => {
    if(view==='table')entries.forEach(renderProviders);
  });
  window.addEventListener('resize', syncResultsLayout);
  window.addEventListener('lcn-therapy-layout-changed', syncResultsLayout);
  syncResultsLayout();

  function renderProviders(entry){
    entry.providerResultsPending = !isVisible(entry);
    if(entry.providerResultsPending)return;
    const activeView=view;
    const {host,providers,map}=entry,list=host.querySelector('.nd-map-results');
    const navigation=host.querySelector('.doctor-results-panel');
    const previousParent = list.parentElement;
    if(activeView==='table'){
      if(list.parentElement===navigation)navigation.after(list);
    }else if(list.parentElement!==navigation){
      navigation.append(list);
    }
    if (list.parentElement !== previousParent) {
      list.dispatchEvent(new Event('lcn-treatment-provider-layout-changed', {bubbles: true}));
    }
    list.replaceChildren();
    const [sort,direction]=host.querySelector('[data-provider-sort]').value.split(':');
    const onlineGroup=p=>{const access=window.LCNOnline?.get(p.dr_id);return access?.first&&access.follow?0:2;};
    const defaultOrder=[...providers].sort((a,b)=>onlineGroup(a)-onlineGroup(b)||(origin?(valid(a)&&valid(b)?distance(a)-distance(b):valid(a)?-1:valid(b)?1:0):0)||a.name.localeCompare(b.name,'de'));
    const numbers=new Map(defaultOrder.map((p,i)=>[p,i+1]));
    const feedbackScore=p=>{const v=relationFeedback[p.dr_id?'d:'+p.dr_id+':t:'+document.querySelector('.ux-detail[data-treatment-id]').dataset.treatmentId:'s:'+p.submission_id];return (v?.confirm||0)-(v?.oppose||0);};
    const value=(p,key)=>key==='number'?numbers.get(p):key==='city'?(p.city||''):key==='distance'?(origin&&valid(p)?distance(p):null):['worsening','improvement','healing'].includes(key)?(ratings[p.dr_id]?.[key+'_percent']??null):key==='feedback'?feedbackScore(p):p.name;
    const rows=filteredProviders(entry).sort((a,b)=>{const group=onlineGroup(a)-onlineGroup(b);if(group)return group;const x=value(a,sort),y=value(b,sort);if(x===null)return y===null?0:1;if(y===null)return -1;const cmp=typeof x==='string'?x.localeCompare(y,'de',{numeric:true}):x-y;return cmp*(direction==='desc'?-1:1)||a.name.localeCompare(b.name,'de');});
    function changeSort(key){const next=sort===key?(direction==='asc'?'desc':'asc'):(['improvement','healing','feedback'].includes(key)?'desc':'asc');host.querySelector('[data-provider-sort]').value=key+':'+next;renderProviders(entry);}
    const sortNote = sort === 'distance' && !origin ? 'Für die Entfernungssortierung bitte oben einen Standort eingeben.' : '';
    host.querySelector('[data-provider-total]').textContent = providers.length;
    const count = host.querySelector('[data-provider-count]');
    count.toggleAttribute('data-full-count', rows.length === providers.length);
    count.querySelector('[data-provider-count-label]').textContent = rows.length + ' von ' + providers.length + ' Behandler:innen';
    count.querySelector('[data-provider-sort-note]').textContent = sortNote ? ' · ' + sortNote : '';
    host.querySelector('[data-provider-sort-help]').textContent = sortNote;
    const sidebarCount=host.querySelector('[data-location-provider-count]');if(sidebarCount)sidebarCount.textContent=rows.length+' von '+providers.length;
    host.querySelectorAll('[data-provider-view]').forEach(b=>{const active=b.dataset.providerView===activeView;b.classList.toggle('is-active',active);b.setAttribute('aria-pressed',String(active));});
    if(!rows.length){
      list.className='nd-map-results nd-provider-empty'+(activeView==='table'?' nd-provider-list-results':'');
      const message=document.createElement('p');message.textContent='Keine passende behandelnde Person gefunden.';
      const link=document.createElement('a');link.textContent='Behandler:innen hinzufügen →';
      const targetId='add-provider-'+document.querySelector('.ux-detail[data-treatment-id]').dataset.treatmentId;
      link.href='#'+targetId;
      link.addEventListener('click',event=>{
        const section=host.querySelector('.catalog-relation-add');if(!section)return;
        event.preventDefault();section.id=targetId;section.scrollIntoView({behavior:'smooth',block:'center'});
        section.querySelector('input')?.focus({preventScroll:true});
      });
      list.append(message,link);return;
    }
    function nameNode(point){const node=document.createElement(point.href?'a':'strong');node.textContent=point.name;if(point.href)node.href=point.href;if(point.pending&&!point.dr_id&&point.submission_id)node.dataset.catalogFeedbackKey='s:'+point.submission_id;return node;}
    function pendingNote(point){const note=document.createElement('small');note.className='catalog-pending-note';note.textContent='Prüfung ausstehend';if(point.own)note.title='Dein Vorschlag · Prüfung ausstehend';return note;}
    function showButton(point, compact=false){const button=document.createElement('button');button.type='button';button.className='nd-show-provider';button.title=valid(point)?'Auf Karte zeigen':'Standort nicht verfügbar';button.textContent=compact?(valid(point)?'Karte':'—'):button.title;button.setAttribute('aria-label',button.title);button.disabled=!valid(point);button.addEventListener('click',()=>{if(!map)return;host.querySelector('.top-map-content').classList.remove('is-collapsed');map.invalidateSize();if(origin)map.fitBounds([[origin.lat,origin.lng],[point.lat,point.lng]],{padding:[64,64],maxZoom:12});else map.setView([point.lat,point.lng],12);entry.markers.get(point)?.openPopup();host.querySelector('.nd-map-canvas').scrollIntoView({block:'center'});});return button;}
    const km=p=>origin&&valid(p)?Math.round(distance(p)).toLocaleString('de-DE')+' km':'';
    entry.renderProviderCard = renderProviderCard;
    if(activeView==='table'){
      const detailed=!phoneViewport.matches;
      list.className=detailed?'nd-map-results nd-provider-table-wrap':'nd-map-results nd-provider-list-results';
      const table=document.createElement('table');
      table.className=detailed?'nd-provider-table':'nd-provider-list';
      table.setAttribute('aria-label','Behandler:innen');
      const head=table.createTHead().insertRow();
      const detailColumns=[['Ort','city'],['Ent\u00ADfer\u00ADnung','distance'],['Ver\u00ADschlech\u00ADte\u00ADrung','worsening'],
        ['Ver\u00ADbes\u00ADse\u00ADrung','improvement'],['Hei\u00ADlung','healing'],['Karte',null]];
      for(const [label,key] of [['Nr.','number'],[detailed?'Be\u00ADhand\u00ADler:innen':'Behandler:innen','name'],
        ...(detailed?detailColumns:[]),[detailed?'Rück\u00ADmel\u00ADdun\u00ADgen':'Rückmeldung','feedback']]){
        const th=document.createElement('th');
        th.scope='col';
        head.append(th);
        if(!key){
          th.textContent=label;
          th.className='nd-provider-map-column';
          continue;
        }
        th.setAttribute('aria-sort',sort===key?(direction==='asc'?'ascending':'descending'):'none');
        if(key==='feedback')th.dataset.catalogReportHeading='';
        const button=document.createElement('button');
        button.type='button';
        button.textContent=label;
        button.disabled=key==='distance'&&!origin;
        button.setAttribute('aria-label','Nach '+label.replaceAll('\u00AD','')+' sortieren');
        button.addEventListener('click',()=>{
          changeSort(key);
          list.querySelector('thead tr').cells[th.cellIndex]?.querySelector('button')?.focus({preventScroll:true});
        });
        th.append(button);
      }
      const body=table.createTBody();
      rows.forEach(point=>{
        const row=body.insertRow();
        row.insertCell().textContent=String(numbers.get(point));
        row.dataset.mapResultKey=point.dr_id||'s:'+point.submission_id;
        const nameCell=row.insertCell();
        nameCell.append(nameNode(point));
        if(point.pending)nameCell.append(pendingNote(point));
        if(detailed){
          row.insertCell().textContent=point.city||'Keine Ortsangabe';
          const distanceCell=row.insertCell();
          distanceCell.className='provider-distance-cell';
          distanceCell.textContent=km(point)||'—';
          for(const key of ['worsening','improvement','healing']){
            const value=ratings[point.dr_id]?.[key+'_percent'];
            const rating=document.createElement('span');
            rating.className=key==='worsening'?'catalog-rating-number catalog-rating-negative':'catalog-rating-number';
            rating.textContent=value!=null?Math.round(value).toLocaleString('de-DE')+' %':'—';
            row.insertCell().append(rating);
          }
          row.insertCell().append(showButton(point,true));
        }
        const feedbackCell=row.insertCell();
        feedbackCell.className='catalog-report-column';
        feedbackCell.dataset.catalogReportCell='';
      });
      list.append(table);
    }else{
      list.className='nd-map-results doctor-card-grid';
      rows.forEach(point=>list.append(entry.renderProviderCard(point)));
    }
    function renderProviderCard(point){
        const card=document.createElement('article');card.dataset.mapResultKey=point.dr_id||'s:'+point.submission_id;card.className='doctor-card';if(point.pending){card.classList.add('catalog-pending-provider-card');card.append(pendingNote(point));}
        const header=document.createElement('div');header.className='nd-provider-heading';
        const heading=document.createElement('h4');heading.append(nameNode(point));
        const distanceLabel=document.createElement('span');distanceLabel.className='nd-provider-distance';distanceLabel.textContent=km(point);
        header.append(heading);if(distanceLabel.textContent)header.append(distanceLabel);card.append(header);
        const place=document.createElement('p');place.className='nd-provider-place';place.textContent=point.place||'Keine Ortsangabe';card.append(place);
        const footer=document.createElement('div');footer.className='nd-provider-footer';
        const status=document.createElement('span');status.className='nd-provider-status';status.textContent=point.status;
        card.append(positiveNode(point));footer.append(showButton(point));card.append(footer);
        return card;
    }
  }
  function render(entry) {
    const {host,map} = entry;
    const points=filteredProviders(entry).filter(valid);
    host.querySelector('input').value = origin?.label || '';
    host.querySelector('[data-map-clear]').classList.toggle('is-hidden',!origin);
    renderProviders(entry);
    const closest=origin ? [...points].sort((a,b)=>distance(a)-distance(b))[0] : null;
    renderTravel(entry,closest);
    host.querySelector('[data-map-status]').textContent='';
    if (!map) return;
    syncMarkers(entry,points);
    if(entry.radiusCircle) {
      map.removeLayer(entry.radiusCircle);
      entry.radiusCircle = null;
    }
    if(entry.originMarker) map.removeLayer(entry.originMarker);
    if(origin){entry.originMarker=L.marker([origin.lat,origin.lng],{icon:window.LCNMapViewport.originIcon(),lcnOwnLocation:true}).bindPopup(document.createTextNode('Dein Ausgangsort: '+origin.label)).addTo(map);}
    const radius=host.querySelector('[data-radius]');
    if(origin && (host.dataset.locationMode||'radius')==='radius' && host.querySelector('[data-radius-enabled]').checked && radius.value && radius.validity.valid){
      entry.radiusCircle=L.circle([origin.lat,origin.lng],{radius:Number(radius.value)*1000,color:'#0875ee',weight:2,fillOpacity:0.06}).addTo(map);
    }
    map._lcnViewport?.apply();
  }
  entries.forEach(entry=>{
    const filterPanel=document.createElement('div');filterPanel.className='nd-provider-filter-panel';
    const specialtyLabel=document.createElement('label');specialtyLabel.textContent='Fachrichtung';
    const specialtySelect=document.createElement('select');specialtySelect.dataset.providerSpecialty='';
    const allSpecialties=document.createElement('option');allSpecialties.value='';allSpecialties.textContent='Alle Fachrichtungen';specialtySelect.append(allSpecialties);
    [...new Set(entry.providers.flatMap(p=>p.specialties||[]))].sort((a,b)=>a.localeCompare(b,'de')).forEach(value=>{const option=document.createElement('option');option.value=option.textContent=value;specialtySelect.append(option);});
    specialtyLabel.append(specialtySelect);filterPanel.append(specialtyLabel);
    specialtySelect.addEventListener('change',()=>render(entry));
    const ratingBlock=document.createElement('fieldset');ratingBlock.className='nd-provider-rating-block';
    const legend=document.createElement('legend');legend.textContent='Bewertung';ratingBlock.append(legend);
    for(const [key,title,initial] of [['improvement','Verbesserung (mind.)',0],['healing','Heilung (mind.)',0],['worsening','Verschlechterung (höchstens)',100]]){
      const label=document.createElement('label');label.textContent=title;
      const row=document.createElement('div');row.className='nd-provider-rating-row';
      const slider=document.createElement('input');slider.type='range';slider.min='0';slider.max='100';slider.step='1';slider.value=initial;slider.dataset.ratingFilter=key;slider.setAttribute('aria-label',title);
      const number=document.createElement('input');number.type='number';number.min='0';number.max='100';number.step='1';number.value=initial;number.setAttribute('aria-label',title+' in Prozent');
      const unit=document.createElement('span');unit.textContent='%';
      slider.addEventListener('input',()=>{number.value=slider.value;render(entry);});
      number.addEventListener('input',()=>{if(number.value===''||!number.validity.valid)return;slider.value=number.value;render(entry);});
      row.append(slider,number,unit);label.append(row);ratingBlock.append(label);
    }
    const searchPanel=entry.host.querySelector('.doctor-results-search-panel');
    const filterToggle = entry.host.querySelector('.nd-provider-filter-toggle');
    filterToggle.addEventListener('click', () => {
      filterToggle.setAttribute('aria-expanded', String(filterToggle.getAttribute('aria-expanded') === 'false'));
    });
    const searchRow=searchPanel.querySelector('.doctor-results-search-row');
    const leftColumn=document.createElement('fieldset');leftColumn.className='nd-provider-search-fields';
    const parameterLegend=document.createElement('legend');parameterLegend.textContent='Parameter';leftColumn.append(parameterLegend);
    leftColumn.append(searchRow.querySelector('.doctor-results-search-field'),specialtyLabel,searchRow.querySelector('.doctor-results-sort-field'));
    searchRow.remove();filterPanel.append(leftColumn,ratingBlock);searchPanel.append(filterPanel);
    const {host}=entry;const sorting=host.querySelector('[data-provider-sort]');[['number','Nummer'],['city','Ort'],['worsening','Verschlechterung'],['improvement','Verbesserung'],['healing','Heilung'],['feedback','Rückmeldungen']].forEach(([key,label])=>['asc','desc'].forEach(direction=>{const option=document.createElement('option');option.value=key+':'+direction;option.textContent=label+(direction==='asc'?' ↑':' ↓');sorting.append(option);}));sorting.value='distance:asc';
    const layout=document.createElement('div');layout.className='top-map-location-layout';const controls=host.querySelector('.top-map-location-controls'),panel=host.querySelector('.top-map-panel');controls.before(layout);layout.append(controls,panel);const notes=document.createElement('div');notes.className='nd-map-notes';layout.append(notes);notes.append(host.querySelector('[data-map-status]'));
    const cities=[...new Set(entry.providers.map(p=>p.city).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'de'));
    cities.forEach(city=>{const option=document.createElement('option');option.value=city;option.textContent=city;host.querySelector('[data-provider-city]').append(option);});
    host.querySelectorAll('[data-location-mode]').forEach(button=>button.addEventListener('click',()=>{host.dataset.locationMode=button.dataset.locationMode;render(entry);}));
    host.querySelector('[data-include-no-coords]')?.addEventListener('change',()=>render(entry));
    host.querySelector('[data-provider-city]').addEventListener('change',()=>render(entry));
    host.querySelector('[data-radius-enabled]').addEventListener('change',()=>render(entry));
    host.querySelector('[data-radius]').addEventListener('input',event=>{if(event.target.validity.valid){host.querySelector('[data-radius-enabled]').checked=true;render(entry);}});
    render(entry);
    const resetFilters = document.createElement('button');
    resetFilters.type = 'button';
    resetFilters.className = 'nd-provider-reset-filters';
    resetFilters.textContent = 'Zurücksetzen';
    ratingBlock.append(resetFilters);
    resetFilters.addEventListener('click', () => {
      host.dataset.locationMode = 'radius';
      const includeUnknown = host.querySelector('[data-include-no-coords]');
      if (includeUnknown) includeUnknown.checked = true;
      specialtySelect.value = '';
      sorting.value = 'distance:asc';
      host.querySelectorAll('[data-rating-filter]').forEach(slider => {
        slider.value = slider.dataset.ratingFilter === 'worsening' ? 100 : 0;
        slider.nextElementSibling.value = slider.value;
      });
      host.querySelector('[data-provider-search]').value = '';
      host.querySelector('[data-provider-city]').value = '';
      host.querySelector('[data-radius-enabled]').checked = false;
      render(entry);
    });
    host.querySelector('[data-provider-search]').addEventListener('input',()=>render(entry));
    host.querySelector('[data-provider-sort]').addEventListener('change',()=>renderProviders(entry));
    host.querySelectorAll('[data-provider-view]').forEach(button=>button.addEventListener('click',()=>{view=button.dataset.providerView;try{localStorage.setItem('lcn_result_view_preference',view);}catch{}entries.forEach(renderProviders);}));
    const input = host.querySelector('input');
    const dismiss = window.LCNMapViewport.bindLocationSuggestions(
      input, host.querySelector('.top-map-location-suggestions'), { valid, onSelect: setOrigin }
    );
    entry.dismiss = dismiss;
    document.addEventListener('click', event => { if (!event.target.closest('.top-map-location-input-row')) dismiss(); });
    host.querySelector('form').addEventListener('submit',async event=>{
      event.preventDefault();dismiss();if(!input.value.trim()){clearOrigin();return;}
      const query=host.querySelector('input').value.trim();host.querySelector('[data-map-status]').textContent='Ausgangsort wird gesucht …';
      try{const response=await fetch('api/geocode_location.php?q='+encodeURIComponent(query));const data=await response.json();if(!response.ok||!data.ok||!valid(data.result))throw new Error();
        setOrigin(data.result,query);
      }catch{host.querySelector('[data-map-status]').textContent='Ausgangsort konnte nicht gefunden werden. Bitte Ort oder PLZ prüfen und erneut versuchen.';}
    });
    host.querySelector('[data-map-clear]').addEventListener('click',clearOrigin);
    input.addEventListener('input',()=>host.querySelector('[data-map-clear]').classList.toggle('is-hidden',!input.value.trim()));
  });
  function clearOrigin(){
    origin=null;
    try{window.LCNMapViewport.clearLocation(String(Date.now()));}catch{}
    entries.forEach(entry=>{entry.dismiss();entry.host.querySelector('[data-provider-city]').value='';entry.host.querySelector('[data-radius-enabled]').checked=false;render(entry);});
    window.dispatchEvent(new CustomEvent('homepage:location-changed'));
  }
  function setOrigin(result,label){
    origin={lat:Number(result.lat),lng:Number(result.lng),label:result.formatted||result.label||label,city:result.city||''};
    try{window.LCNMapViewport.saveLocation({...origin,location:origin.label});}catch{}
    entries.forEach(render);window.dispatchEvent(new CustomEvent('homepage:location-changed'));
  }
  window.addEventListener('storage',event=>{if(![sharedKey,'lcn_shared_location_cleared'].includes(event.key))return;origin=null;try{const saved=JSON.parse(localStorage.getItem(sharedKey));if(valid(saved))origin={...saved,label:saved.location||saved.label||'Gespeicherter Standort'};}catch{}entries.forEach(render);});
  function markerIcon(){
    const urls=window.LCNImages.urls;
    return L.icon({iconUrl:urls['map-marker-default'],iconRetinaUrl:urls['map-marker-default-retina'],shadowUrl:urls['map-marker-shadow'],iconSize:[25,41],iconAnchor:[12,41],popupAnchor:[1,-34],shadowSize:[41,41]});
  }
  function syncMarkers(entry,visiblePoints){
      if(entry.markers) new Set(entry.markers.values()).forEach(marker=>entry.map.removeLayer(marker));
      entry.markers=new Map();
      const groups=new Map();visiblePoints.forEach(point=>{const key=point.lat.toFixed(6)+','+point.lng.toFixed(6);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(point);});
      groups.forEach(points=>{
        const popup=document.createElement('div'),heading=document.createElement('strong');heading.textContent=points.length>1?points.length+' Einträge':points[0].name;popup.append(heading);
        const list=document.createElement('ul');list.className='top-map-popup-list';points.forEach(point=>{const li=document.createElement('li');li.textContent=point.name;const small=document.createElement('small');small.textContent=point.place+(point.approximate?' · Ungefährer Standort (Ort)':'')+(point.pending?' · Prüfung ausstehend':'');li.append(small);list.append(li);});popup.append(list);
        let icon=markerIcon();if(points.length>1)icon=window.LCNImages.countMarkerIcon(points.length);
        const marker=L.marker([points[0].lat,points[0].lng],{icon,riseOnHover:true}).bindPopup(popup,{autoPan:false}).addTo(entry.map);window.LCNMapViewport.bindResultSelection(marker, entry.host, () => points.map(point => ({
          name: point.name, href: point.href, key: point.dr_id || 's:' + point.submission_id,
          render: () => entry.renderProviderCard?.(point)
        })), { table: '.nd-map-results :is(.nd-provider-list,.nd-provider-table)', cards: '.nd-map-results.doctor-card-grid', panelClass: 'nd-map-results doctor-card-grid' });
        window.LCNOnline?.track(marker,points.map(p=>p.dr_id));points.forEach(point=>entry.markers.set(point,marker));
      });
  }
  async function init(){
    if(!window.L){const css=document.createElement('link');css.rel='stylesheet';css.href='assets/vendor/leaflet/leaflet.css';document.head.append(css);await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='assets/vendor/leaflet/leaflet.js';script.onload=resolve;script.onerror=reject;document.head.append(script);});}
    entries.forEach(entry=>{
      if(entry.map)return;
      const canvas = entry.host.querySelector('.nd-map-canvas');
      const treatmentId = new URLSearchParams(location.search).get('treatment_id');
      entry.map = window.LCNMapViewport.createMap(canvas, {
        viewKey: 'treatment:' + treatmentId + ':' + canvas.parentElement.id,
        onTileError: () => { entry.host.querySelector('[data-map-status]').textContent = 'Kartenhintergrund konnte nicht geladen werden. Behandler:innen-Marker und Entfernungsliste bleiben verfügbar.'; }
      });
      render(entry);
    });
  }
  window.addEventListener('lcn-online-ready',()=>entries.forEach(render));
  let mapLoading=false;
  function activateMap(){
    const visibleEntries=entries.filter(isVisible);
    if(!visibleEntries.length)return;
    visibleEntries.filter(entry=>entry.providerResultsPending).forEach(renderProviders);
    loadRatings();
    visibleEntries.forEach(approximateCities);
    if(mapLoading||entries.every(entry=>entry.map))return;
    mapLoading=true;
    init().catch(()=>entries.filter(entry=>!entry.map).forEach(({host})=>{
      host.querySelector('.nd-map-canvas').textContent='Karte konnte nicht geladen werden. Behandler:innen und Entfernungen stehen weiterhin in der Liste.';
    })).finally(()=>{mapLoading=false;});
  }
  document.addEventListener('lcn-treatment-view-changed',activateMap);
  activateMap();
})();


