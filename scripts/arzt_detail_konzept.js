// Layout prototype: read original profile/treatment data from the existing API.
// Community answers use the existing anonymous voting identity.
(() => {
  'use strict';
  const waitStages = ['Wenige Tage', 'Mehrere Wochen', 'Mehrere Monate', 'Etwa ein Jahr'];
  const scales = {
    adaptation: ['Hohe Belastung', 'Etwas belastender', 'Gut angepasst', 'Sehr gut angepasst', 'Individuell anpassbar'],
    costs: ['Komplett übernommen', 'Bis 100 €', 'Bis 500 €', 'Bis 1.000 €', 'Bis 5.000 €', 'Bis 10.000 €', 'Bis 25.000 €', 'Über 25.000 €'],
    wait: [...waitStages, 'Mehrere Jahre'],
    'wait-followup': [...waitStages, 'Mehr als ein Jahr'],
    effect: ['Verschlechterung', 'Keine Veränderung', 'Verbesserung', 'Heilung']
  };
  const adaptationCriteria = [
    ['Kurze Wartezeit', '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>'],
    ['Ruhiges Wartezimmer', '<circle cx="8" cy="7" r="3"/><circle cx="17" cy="8" r="2"/><path d="M2 20v-3a6 6 0 0 1 12 0v3zM16 14a5 5 0 0 1 6 5v1h-5"/>'],
    ['Warten im Liegen möglich', '<path d="M3 5v16M3 17h18v4M3 10h5v7M8 11h10a3 3 0 0 1 3 3v3"/><circle cx="6" cy="8" r="2"/>'],
    ['Rückzug möglich', '<path d="M4 21h16M7 21V3h10v18M11 12h1"/>']
  ];
  // Archived alternative: appointmentVariant(4) / mergedAppointmentCell.
  // Active display is appointmentVariant(3), formerly labelled Variante 2.
  const emptyAppointmentDemo = window.LCNDummy.available && new URLSearchParams(location.search).get('demo') === 'termine-null';
  const demoAppointmentAnswers = {};
  let includeDummy = window.LCNDummy.get();
  let communityLoading = false;
  let queuedDummy;
  let pendingAppointment = null;
  const dummyToggle = document.getElementById('doctor-demo-toggle');
  function updateDummyToggle() {
    if(!dummyToggle)return;
    dummyToggle.textContent = communityLoading ? 'Dummydaten werden geladen …' : 'Dummy-Daten sind '+(includeDummy?'an':'aus');
    dummyToggle.setAttribute('aria-pressed',String(includeDummy));
    dummyToggle.hidden = !window.LCNDummy.available;
    dummyToggle.disabled = dummyToggle.hidden || communityLoading || state.saving || !validId || isSubmission || emptyAppointmentDemo;
    if(isSubmission || emptyAppointmentDemo)dummyToggle.title='Für diese Test- oder Vorschlagsansicht nicht verfügbar.';
  }
  dummyToggle?.addEventListener('click',()=>{if(!communityLoading&&!state.saving) { window.LCNDummy.set(!includeDummy); }});
  window.addEventListener('lcn-dummy-change', () => { const next = window.LCNDummy.get(); if (next !== includeDummy && !isSubmission && !emptyAppointmentDemo) loadCommunityData(next); });
  window.addEventListener('storage', event => { if(event.key === window.LCNDummy.key && !isSubmission && !emptyAppointmentDemo) loadCommunityData(window.LCNDummy.get()); });
  let appointmentEditor = null;
  const content = document.getElementById('view-content');
  const sideNav = document.querySelector('.side-nav');
  const viewLinks = [...sideNav.querySelectorAll('[data-view]')];
  const symptomProgress = sideNav.querySelector('[data-view="symptome"][data-own-answers]');
  const dashboardLink = viewLinks.find(link => link.dataset.view === 'dashboard');
  let isAdmin = false;
  const livePage = document.body.dataset.doctorPage === 'live';
  const submissionParam = new URLSearchParams(location.search).get('submission_id');
  const isSubmission = submissionParam !== null;
  const idParam = submissionParam ?? new URLSearchParams(location.search).get('id');
  const doctorId = Number(idParam || (livePage ? 0 : 627));
  const validId = /^\d+$/.test(idParam || (livePage ? '' : '627')) && Number.isSafeInteger(doctorId) && doctorId > 0;
  const treatmentViewKey = 'lcn_doctor_treatment_view:' + (isSubmission ? 'submission:' : '') + doctorId;
  function savedTreatmentView() {
    try {
      const view = sessionStorage.getItem(treatmentViewKey);
      return ['categories', 'list', 'cards'].includes(view) ? view : null;
    } catch {
      return null;
    }
  }
  function saveTreatmentView(view) {
    try { sessionStorage.setItem(treatmentViewKey, view); } catch {}
  }
  const state = { view: 'ueberblick', insurance: (window.LCNCost?.get().insurance||'GKV').toLowerCase(), selections: {}, treatmentCategory: null, treatmentView: savedTreatmentView(), treatmentSort: null, treatmentSortDirection: 'desc', treatmentQuery: '', treatmentFilterCategories: null, treatmentOnlyRated: false, treatmentPositiveMin: 0, treatmentHealingMin: 0, treatmentNegativeMax: 100, data: null, loading: true, error: false, community: null, communityError: false, saving: false };
  if (isSubmission) {
    const banner=document.querySelector('.prototype-note > span');
    if(banner) for(const node of banner.childNodes) if(node.nodeType===Node.TEXT_NODE) node.textContent=node.textContent.replace('Praxis und Therapien: Originaldaten.', 'Praxisangaben aus dem Community-Eintrag.');
  }
  let detailMap = null;
  let profileMap = null;
  let leafletRequest;
  let leafletReady = false;
  const pendingMaps = new WeakSet();
  let treatmentFiltersOpen = false;
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));
  const labels = values => (values || []).map(value => value.term_label).filter(Boolean).join(' · ');
  const categoryLabel = category => category === 'Arzneimittel' ? 'Medikamente' : category;
  const question = key => state.community?.questions?.[key] || {total:0, options:[], mode:null, mean:null};
  const percent = (key, index) => question(key).options[index]?.percent ?? null;
  const percentText = value => value === null ? '–' : Number(value).toLocaleString('de-DE', {maximumFractionDigits:0}) + ' %';
  const scalePreviews = new Map();
  let pendingAccessAnswer = null;
  const changedAccessRanges = new WeakSet();
  const mobileViewport = window.matchMedia('(max-width: 600px)');
  const narrowAccess = window.matchMedia('(max-width: 1100px)');
  const touchViewport = window.matchMedia('(pointer: coarse)');
  const tabletViewport = window.matchMedia('(pointer: coarse) and (min-width: 700px)');
  const wideTabletViewport = window.matchMedia('(min-width: 834px)');
  const shortScreenSide = () => Math.min(window.screen.width, window.screen.height);
  const isTabletDetail = () => livePage && tabletViewport.matches &&
    shortScreenSide() >= 700 && Math.max(window.screen.width, window.screen.height) <= 1440;
  const usesCompactAccess = () => isTabletDetail()
    ? shortScreenSide() < 834 || !wideTabletViewport.matches
    : narrowAccess.matches;
  function syncDetailViewportClasses() {
    const tablet = isTabletDetail();
    const filterWidth = touchViewport.matches ? shortScreenSide() : window.innerWidth;
    document.body.classList.toggle('doctor-small-tablet-layout', tablet && shortScreenSide() < 834);
    document.body.classList.toggle('doctor-compact-treatment-filters', filterWidth < 810);
    document.body.classList.toggle('doctor-phone-treatment-filters', filterWidth <= 600);
    document.body.classList.toggle('doctor-mini-tablet', tablet && filterWidth >= 744 && filterWidth <= 768);
    if (document.body.classList.contains('doctor-tablet-layout') === tablet) return;
    document.body.classList.toggle('doctor-tablet-layout', tablet);
    window.dispatchEvent(new Event('lcn-doctor-tablet-layout-changed'));
  }
  syncDetailViewportClasses();
  function commonLabel(key) {
    const data = question(key);
    if (!data.total) return state.communityError ? 'Daten nicht verfügbar' : state.community ? '0 Angaben' : 'Wird geladen …';
    if (!data.mode) return 'Unterschiedliche Erfahrungen';
    return key === 'wait' || key === 'wait-followup' ? scales[key][data.mode - 1] : data.options[data.mode - 1].label;
  }
  function costSystem() {
    const raw = String(state.data?.item?.loc_country || '').toUpperCase();
    const code = window.LCNCost?.get().country || ({DEUTSCHLAND:'DE',ÖSTERREICH:'AT',SCHWEIZ:'CH'})[raw] || raw;
    const systems = {
      DE: {name:'Deutschland',options:[['gkv','GKV'],['pkv','PKV'],['de-abroad','Aus dem Ausland']]},
      AT: {name:'Österreich',options:[['at-public','Kassenarzt'],['at-elective','Wahlarzt'],['at-abroad','Aus dem Ausland']]},
      CH: {name:'Schweiz',options:[['ch-basic','Grundversicherung'],['ch-extra','Zusatzversicherung'],['ch-abroad','Aus dem Ausland']]}
    };
    return {code,...(systems[code] || {name:'Land noch nicht angegeben',options:[['other-self','Selbstzahler'],['other-abroad','Aus dem Ausland']]})};
  }
  function costContext() {
    if(!costSystem().options.some(([key])=>key===state.insurance)) state.insurance=costSystem().options[0][0];
    return state.insurance+(costSystem().code==='CH'?'-CHF':'');
  }
  function summaries() { return [commonLabel('adaptation'), commonLabel('costs-' + costContext()) + ' · ' + commonLabel('wait'), commonLabel('effect')]; }
  function communityNote(key) {
    const data = question(key);
    if (!state.community) return state.communityError ? 'Community-Daten konnten nicht geladen werden.' : 'Community-Daten werden geladen …';
    if (!data.total) return '0 Angaben';
    return data.total===1?'1 Angabe':`${data.total} Angaben`;
  }
  function needsComparisons() {
    return isAdmin && !isSubmission && ['ueberblick', 'dashboard', 'wirkung'].includes(state.view);
  }
  function loadComparisonsIfNeeded() {
    if (needsComparisons() &&
        state.community && !Object.hasOwn(state.community, 'comparison_profiles') &&
        !communityLoading && !state.saving && !state.communityError) loadCommunityData();
  }
  async function fetchProfileData(url) {
    const response = await fetch(url);
    return {ok:response.ok, data:await response.json()};
  }
  let submissionRequest;
  function fetchSubmission() {
    submissionRequest ??= fetchProfileData(`api/doctor_submission.php?id=${doctorId}`)
      .finally(() => { submissionRequest = undefined; });
    return submissionRequest;
  }
  async function loadCommunityData(requestedDummy = includeDummy) {
    if (state.saving) {
      queuedDummy = requestedDummy;
      return;
    }
    communityLoading = true;
    updateDummyToggle();
    updateAnswerControls();
    const comparisons = needsComparisons() ? '' : '&include_comparisons=0';
    try {
      const {ok, data} = await (isSubmission ? fetchSubmission() :
        fetchProfileData(`api/doctor_community.php?id=${doctorId}&include_dummy=${requestedDummy?1:0}${comparisons}`));
      if (isSubmission && ok && data.approved_target_id) return;
      if (!ok || !data.ok) throw new Error('Community unavailable');
      applyCommunityResponse(data);
      if (symptomProgress?.dataset.ownAnswers === '' && typeof data.has_own_symptom_answers === 'boolean') {
        symptomProgress.dataset.ownAnswers = String(data.has_own_symptom_answers);
      }
      includeDummy = Boolean(state.community.include_dummy);
      const url = new URL(location.href);
      if(window.LCNDummy.available && !emptyAppointmentDemo) {url.searchParams.set('demo',includeDummy?'1':'0');history.replaceState(history.state,'',url);}
      state.communityError = false;
    } catch (_) { state.communityError = true; notify('Community-Daten konnten nicht geladen werden.'); }
    communityLoading = false;
    if(!state.communityError&&Object.keys(state.selections).some(key=>key.startsWith('costs-')&&key!=='costs-'+costContext()))await saveAnswer({action:'move_cost_context',question:'costs-'+costContext()});
    updateDummyToggle();
    window.LCNOnline?.update(doctorId,onlineAppointments());
    if (document.getElementById('community-mode')) document.getElementById('community-mode').textContent = state.community ? '' : 'Community-Daten derzeit nicht verfügbar.';
    renderAfterSelection();
    if (comparisons) loadComparisonsIfNeeded();
  }
  function applyCommunityResponse(data) {
    if (isSubmission) {
      const questions={}, own={};
      for (const [key,q] of Object.entries(data.questions)) {
        const options=q.options.map(o=>({...o,percent:q.total?Math.round(o.count*1000/q.total)/10:null}));
        const highest=Math.max(...options.map(o=>o.count));
        const modes=options.filter(o=>o.count===highest);
        questions[key]={...q,options,real_count:q.total,dummy_count:0,mode:q.total&&modes.length===1?modes[0].value:null,mean:q.total?Math.round(options.reduce((sum,o)=>sum+o.value*o.count,0)*10/q.total)/10:null};
        if(q.own!==null)own[key]=q.own;
      }
      data={community:{include_dummy:false,questions,adaptation_benchmark:data.adaptation_benchmark},own_answers:own};
    }
    state.community = data.community;
    state.selections = Object.fromEntries(Object.entries(data.own_answers || {}).map(([key, value]) => [key, value - 1]));
    if(emptyAppointmentDemo) applyDemoAppointments();
  }
  function applyDemoAppointments() {
    if(!state.community)return;
    for(const [key,q] of Object.entries(state.community.questions)) {
      if(!key.startsWith('appointment-'))continue;
      const value=demoAppointmentAnswers[key];
      delete state.selections[key];if(value)state.selections[key]=value-1;
      q.options=q.options.map(o=>({...o,count:o.value===value?1:0,percent:value?(o.value===value?100:0):null}));
      q.total=value?1:0;q.real_count=0;q.dummy_count=0;q.mode=value||null;q.mean=value||null;
    }
  }
  function updateAnswerControls() {
    document.querySelectorAll('[data-choice], #reset-demo').forEach(button => {
      const appointmentPending = pendingAppointment && button.matches('.count-choice');
      if (appointmentPending) button.setAttribute('aria-disabled', 'true');
      else if (button.matches('.count-choice')) button.removeAttribute('aria-disabled');
      button.disabled = (state.saving && !appointmentPending) || communityLoading || !state.community || state.communityError || (emptyAppointmentDemo && button.dataset.choice && !button.dataset.choice.startsWith('appointment-'));
    });
    content.querySelectorAll('.access-scale input[type="range"]').forEach(input => {
      input.disabled = state.saving || communityLoading || !state.community || state.communityError;
    });
  }

  async function saveAnswer(payload, appointmentChoice = false) {
    if (emptyAppointmentDemo && (payload.question?.startsWith('appointment-') || payload.action === 'reset')) {
      if(payload.action==='reset') Object.keys(demoAppointmentAnswers).forEach(key=>delete demoAppointmentAnswers[key]);
      else if(payload.action==='clear') delete demoAppointmentAnswers[payload.question];
      else demoAppointmentAnswers[payload.question]=payload.value;
      applyDemoAppointments();render();notify('Testauswahl aktualisiert – keine echten Angaben verändert.');return;
    }
    if (state.saving || communityLoading || !state.community || state.communityError) return;
    const questionOnly = appointmentChoice && !isSubmission;
    state.saving = true;
    if (questionOnly) {
      pendingAppointment = {key: payload.question, value: payload.value === undefined ? undefined : payload.value - 1};
    }
    updateDummyToggle();
    updateAnswerControls();
    notify('Wird gespeichert …');
    try {
      if (questionOnly) refreshAppointmentCell(payload.question);
      const responseOptions = questionOnly ? '&response=question' : needsComparisons() ? '' : '&include_comparisons=0';
      const response = await fetch(isSubmission ? 'api/doctor_submission.php' : 'api/doctor_community_answer.php?include_dummy='+(includeDummy?'1':'0')+responseOptions, {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(isSubmission ? {id:doctorId,...payload} : {dr_id: doctorId, ...payload})
      });
      const data = await response.json();
      if(isSubmission&&data.approved_target_id){location.replace('arzt_detail.html?id='+Number(data.approved_target_id)+location.hash);return;}
      if (!response.ok || !data.ok) throw new Error(data.error || 'Speichern konnte nicht bestätigt werden. Bitte erneut versuchen.');
      if (questionOnly && data.question) {
        state.community.questions[payload.question] = data.question;
        if (data.own_answer === null) delete state.selections[payload.question];
        else state.selections[payload.question] = data.own_answer - 1;
      } else {
        applyCommunityResponse(data);
      }
      window.LCNOnline?.update(doctorId,onlineAppointments());
      appointmentEditor = null;
      pendingAppointment = null;
      if (questionOnly) {
        if (!refreshAppointmentCell(payload.question) && ['dashboard', 'ueberblick', 'anreise'].includes(state.view)) renderAfterSelection();
        updateOwnAnswerProgress();
        window.dispatchEvent(new Event('lcn-doctor-appointment-updated'));
      } else if (state.view !== 'wirkung' || !refreshExperienceRatings()) {
        render();
      }
      notify(payload.action === 'move_cost_context' ? 'Deine Angabe wurde gespeichert.' : payload.action === 'reset' ? 'Deine Angaben zu dieser Praxis wurden gelöscht.' : payload.action === 'clear' ? 'Deine Stimme wurde zurückgenommen.' : 'Deine Angabe wurde gespeichert.');return true;
    } catch (error) {
      if (pendingAppointment) {
        pendingAppointment = null;
        refreshAppointmentCell(payload.question);
      }
      notify('Speichern konnte nicht bestätigt werden. Bitte erneut versuchen.');return false;
    } finally {
      state.saving = false;
      updateDummyToggle();
      updateAnswerControls();
      if (queuedDummy !== undefined) {
        const requestedDummy = queuedDummy;
        queuedDummy = undefined;
        if (requestedDummy !== includeDummy) loadCommunityData(requestedDummy);
      }
      loadComparisonsIfNeeded();
    }
  }
  async function loadDoctorSelector() {
    if (!document.getElementById('demo-doctor')) return;
    try {
      const response = await fetch('api/doctors_search.php?lat=51&lng=10&radiusKm=all');
      const data = await response.json();
      if(isSubmission&&data.approved_target_id){location.replace('arzt_detail.html?id='+Number(data.approved_target_id)+location.hash);return;}
      if (!response.ok || !data.ok) return;
      document.getElementById('demo-doctor').innerHTML = data.items.map(doctor => `<option value="${Number(doctor.dr_id)}"${Number(doctor.dr_id) === doctorId ? ' selected' : ''}>${escape(doctor.dr_display_name)}</option>`).join('');
    } catch (_) { /* The current profile remains independently usable. */ }
  }
  function address(doctor = state.data?.item || {}) {
    return doctor.address_text || [[doctor.loc_street, doctor.loc_housenumber].filter(Boolean).join(' '), [doctor.loc_plz, doctor.loc_city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  }
  function isOnlinePostalAddress(doctor=state.data?.item||{}) {
    const label=String(doctor.loc_label||'');
    return /online[\s-]*praxis/i.test(label)&&/postadresse|kein.*vor[\s-]*ort/i.test(label);
  }
  function researchedRemoteAccess(){
    const editorial=state.data?.research?.online_appointments_verified===true;
    if(!editorial&&state.data?.research?.online_only_verified!==true)return {first:false,follow:false,complete:false,exclusive:false};
    const entity=state.data?.research?.entity||{};
    const yes=value=>String(value||'').trim().toLowerCase()==='ja';
    const no=value=>String(value||'').trim().toLowerCase()==='nein';
    const postal=isOnlinePostalAddress();
    const first=editorial||postal||yes(entity.ersttermin_video)||yes(entity.ersttermin_telefon);
    const follow=editorial||postal||yes(entity.folgetermin_video)||yes(entity.folgetermin_telefon);
    const exclusive=!editorial&&(postal||(first&&follow&&no(entity.ersttermin_vor_ort)&&no(entity.folgetermin_vor_ort)));
    const describe=prefix=>[yes(entity[prefix+'_video'])?'Video':'',yes(entity[prefix+'_telefon'])?'Telefon':''].filter(Boolean).join(' oder ')||'aus der Ferne';
    return {first,follow,complete:first&&follow,exclusive,firstMethod:describe('ersttermin'),followMethod:describe('folgetermin'),firstOnsite:yes(entity.ersttermin_vor_ort),followOnsite:yes(entity.folgetermin_vor_ort)};
  }
  function researchedRemoteNotice(){
    const access=researchedRemoteAccess();
    if(!access.first&&!access.follow)return '';
    const text='Nur Online-Termine möglich – laut Recherche in der Standortauswertung berücksichtigt.';
    return '<p class="researched-online-notice">'+text+'</p>';
  }
  function dataStatus() {
    return state.error ? '<p>Die Originaldaten konnten nicht geladen werden.</p><button type="button" id="retry-data">Erneut versuchen</button>' : '<p>Originaldaten werden geladen …</p>';
  }
  function contactLink(type, value, compactWebsite = false) {
    if (!value) return 'Noch keine Angabe';
    let href = '';
    if (type === 'Website' && /^https?:\/\//i.test(value)) href = value;
    if (type === 'Telefon') href = 'tel:' + value.replace(/[^+\d]/g, '');
    if (type === 'E-Mail') href = 'mailto:' + value;
    let label = escape(value);
    if (type === 'Website' && compactWebsite && href && URL.canParse?.(href)) {
      const host = new URL(href).host.replace(/^www\./i, '');
      label = `<span class="overview-website-full">${label}</span><span class="overview-website-compact">${escape(host)}</span>`;
    }
    return href ? `<a href="${escape(href)}"${type === 'Website' ? ' target="_blank" rel="noopener noreferrer"' : ''}>${label}</a>` : label;
  }
  async function loadOriginalData() {
    state.loading = true;
    state.error = false;
    render();
    try {
      let {ok, data} = await (isSubmission ? fetchSubmission() : fetchProfileData(`api/doctor_detail.php?id=${doctorId}`));
      if (isSubmission && ok && data.approved_target_id) {
        const target = new URL(location.href);
        target.searchParams.delete('submission_id');
        target.searchParams.set('id', data.approved_target_id);
        location.replace(target.href);
        return;
      }
      if(data.merged_target_id){const target=new URL(location.href);target.searchParams.set('id',data.merged_target_id);location.replace(target.href);return;}
      if(isSubmission && ok && data.ok) {
        const activities=[data.primary_care?'Hausärztlich tätig':'',data.specialist_care?'Als Spezialist tätig':''].filter(Boolean).join(' · ');
        const note=document.getElementById('submission-note');
        if(note){note.hidden=false;note.querySelector('strong').textContent=data.status==='approved'?'Community-Eintrag':'Community-Eintrag · noch nicht geprüft';}
        data={ok:true,item:{dr_display_name:data.name,dr_org_name:data.organization,dr_website:data.website,social_profiles:data.social_profiles,address_text:data.address,loc_label:data.organization||data.name,activities,has_coordinates:false,loc_lat:null,loc_lng:null},research:{},treatments_grouped:data.treatments_grouped||{}};
      }
      if (!ok || !data.ok || !data.item) throw new Error('Profile unavailable');
      state.data = data;
      window.LCNOnline?.update(doctorId,onlineAppointments());
      const doctor = data.item;
      document.querySelector('.profile h1').textContent = doctor.dr_display_name;
      document.title = `${doctor.dr_display_name} – Long Covid Navigator`;
      const suggestion = document.getElementById('suggest-doctor');
      if (suggestion) { suggestion.href = `behandler_vorschlagen.html?existing_target_id=${doctorId}`; suggestion.hidden = isSubmission; }
      document.querySelector('.avatar').textContent = [doctor.dr_firstname?.[0], doctor.dr_lastname?.[0]].filter(Boolean).join('') || 'LCN';
      document.getElementById('profile-specialty').textContent = [labels(data.research?.specialty || data.terms?.specialty), labels(data.research?.specializations)].filter(Boolean).join(' | ');
      document.getElementById('profile-address').textContent = livePage ? ([doctor.loc_plz, doctor.loc_city].filter(Boolean).join(' ') || address()) : address();
      const contact = document.querySelector('.contact');
      const restoreDummyToggle = contact.contains(dummyToggle);
      contact.innerHTML = [['Website', doctor.loc_website || doctor.dr_website], ['Telefon', doctor.loc_phone || doctor.dr_phone], ['E-Mail', doctor.loc_email || doctor.dr_email]].filter(([type, value]) => type==='E-Mail'||value).map(([type, value]) => {
        if(type==='E-Mail'&&!String(value||'').trim())return '<button type="button" class="contact-unavailable" disabled title="Keine E-Mail-Adresse hinterlegt" aria-label="E-Mail nicht hinterlegt"><span class="contact-symbol" aria-hidden="true">✉</span><span class="contact-label">E-Mail</span></button>';
        const link = contactLink(type, value);
        return link.replace('<a ', `<a aria-label="${type}" title="${type}" `).replace(`>${escape(value)}</a>`, livePage ? `><span class="contact-symbol" aria-hidden="true">${({Website:'↗',Telefon:'☎','E-Mail':'✉'})[type]}</span><span class="contact-label">${type}</span></a>` : `>${type}</a>`);
      }).join('');
      if (restoreDummyToggle) contact.prepend(dummyToggle);
      profileMap?.remove();
      profileMap = createMap(document.getElementById('profile-map'), true);
    } catch (error) {
      state.error = true;
      document.getElementById('profile-specialty').textContent = 'Praxisinformationen derzeit nicht verfügbar';
    } finally {
      state.loading = false;
      renderAfterSelection();
    }
  }
  // Same Leaflet map, tile layer, marker registry and controls as arzt_detail.js.
  function practiceLocations(){const doctor=state.data?.item;if(!doctor)return [];const all=[doctor,...(state.data?.research?.locations||[])];return all.filter((p,i)=>all.findIndex(q=>String(q.loc_id)===String(p.loc_id))===i);}
  function loadLeaflet() {
    if (leafletRequest) return leafletRequest;
    const stylesheet = document.createElement('link');
    stylesheet.rel = 'stylesheet';
    stylesheet.href = 'assets/vendor/leaflet/leaflet.css';
    const script = document.createElement('script');
    script.src = 'assets/vendor/leaflet/leaflet.js';
    const detailStyles = document.querySelector('link[href^="styles/arzt_detail_konzept.css"]');
    leafletRequest = Promise.all([stylesheet, script].map(asset => new Promise((resolve, reject) => {
      asset.onload = resolve;
      asset.onerror = reject;
      if (asset === stylesheet && detailStyles) detailStyles.before(asset);
      else document.head.append(asset);
    }))).then(() => {
      if (!window.L) throw new Error('Leaflet unavailable');
      leafletReady = true;
    }).catch(() => {
      stylesheet.remove();
      script.remove();
      leafletRequest = undefined;
    });
    return leafletRequest;
  }
  function createMap(element, compact = false) {
    if (!element) return null;
    const doctor = state.data?.item;
    if (!doctor) {
      element.textContent = 'Karte wird geladen …';
      return null;
    }
    const hasCoordinates=point=>point.loc_lat!=null&&point.loc_lng!=null&&String(point.loc_lat).trim()!==''&&String(point.loc_lng).trim()!==''&&Number.isFinite(Number(point.loc_lat))&&Number.isFinite(Number(point.loc_lng));
    const locations = (compact ? [doctor] : practiceLocations()).filter(hasCoordinates);
    const missingPosition = locations.length === 0;
    element.classList.toggle('map-position-missing',missingPosition);
    if(missingPosition){
      if(isOnlinePostalAddress(doctor)){
        const postalAddress=address(doctor);
        element.innerHTML='<div class="map-location-message"><span class="map-online-label">Online-Praxis</span><h4>Keine Vor-Ort-Behandlung</h4><p>Die angegebene Adresse ist eine Postadresse, kein Behandlungsort.</p>'+(postalAddress?'<div class="map-postal-address"><strong>Postadresse</strong><p>'+escape(postalAddress)+'</p><a href="https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(postalAddress)+'" target="_blank" rel="noopener noreferrer">Postadresse in Google Maps ansehen ↗</a></div>':'')+'<small>Für die Postadresse liegen keine Koordinaten vor.</small></div>';
      }else element.textContent='Für diese behandelnde Person liegen keine Koordinaten vor.';
      const status = !compact && document.querySelector('[data-doctor-map-status]');
      if (status) status.textContent = '';
      return null;
    }
    if (!leafletReady) {
      element.textContent = 'Karte wird geladen …';
      if (!pendingMaps.has(element)) {
        pendingMaps.add(element);
        loadLeaflet().then(() => {
          pendingMaps.delete(element);
          if (!element.isConnected || element.classList.contains('leaflet-container')) return;
          if (!leafletReady) {
            element.textContent = 'Karte konnte nicht geladen werden.';
            return;
          }
          const map = createMap(element, compact);
          if (compact) profileMap = map;
          else detailMap = map;
        });
      }
      return null;
    }
    element.replaceChildren();
    window.LCNImages?.configureLeaflet(L);
    const own = savedLocation();
    const resultLocations = locations.map(point => [Number(point.loc_lat), Number(point.loc_lng)]);
    const focusLocations = !compact && own ? [...resultLocations, [own.lat, own.lng]] : resultLocations;
    const map = window.LCNMapViewport.createMap(element, {
      viewKey: compact ? undefined : 'doctor:' + (isSubmission ? 'submission:' : '') + doctorId,
      center: null, zoomPosition: compact ? null : 'topright', wheelZoom: !compact,
      lcnViewport: !compact, lcnResultLocations: compact ? undefined : resultLocations,
      dragging: !compact, doubleClickZoom: !compact, touchZoom: !compact, keyboard: !compact
    });
    map.fitBounds(focusLocations,{padding:[32,32],maxZoom:14,animate:false});
    let practiceMarkers=[];
    function renderPracticeMarkers(){
      practiceMarkers.forEach(marker=>map.removeLayer(marker));
      practiceMarkers=[];
      const groups=[];
      locations.forEach(point=>{
        const position=map.latLngToContainerPoint([Number(point.loc_lat),Number(point.loc_lng)]);
        const group=groups.find(group=>Math.hypot(group.position.x-position.x,group.position.y-position.y)<32);
        if(group)group.points.push(point);else groups.push({position,points:[point]});
      });
      groups.forEach(({points})=>{
        const label=point=>point.loc_label||doctor.dr_display_name||'Praxis';
        const details=points.map(point=>'<strong>'+escape(label(point))+'</strong><br>'+escape(address(point))).join('<br><br>');
        const center=[points.reduce((sum,p)=>sum+Number(p.loc_lat),0)/points.length,points.reduce((sum,p)=>sum+Number(p.loc_lng),0)/points.length];
        const options={title:points.map(point=>[label(point),address(point)].filter(Boolean).join(' · ')).join(' / ')};
        if(points.length>1)options.icon=L.divIcon({className:'doctor-location-cluster',html:'<span>'+points.length+'</span>',iconSize:[34,34],iconAnchor:[17,17]});
        const marker=L.marker(center,options).addTo(map).bindTooltip(details,{direction:'top',offset:[0,-35]}).bindPopup(details);
        if(points.length>1)marker.on('click',()=>map.fitBounds(points.map(point=>[Number(point.loc_lat),Number(point.loc_lng)]),{padding:[48,48],maxZoom:16}));
        window.LCNOnline?.track(marker,doctorId,points.length);
        practiceMarkers.push(marker);
      });
    }
    renderPracticeMarkers();
    map.on('zoomend',renderPracticeMarkers);
    if (!compact) {
      const status = document.querySelector('[data-doctor-map-status]');
      if (status) status.textContent = locations.length === 1 ? '1 Praxisstandort' : locations.length + ' Praxisstandorte';
    }
    if (!compact && own) {
      const icon = window.LCNMapViewport.originIcon();
      L.marker([own.lat, own.lng], {icon, title: own.label, lcnOwnLocation: true, zIndexOffset: 1000}).addTo(map).bindPopup(`<strong>Dein Standort</strong><br>${escape(own.label)}`);
    }
    return map;
  }
  function savedLocation() {
    try {
      if (localStorage.getItem('lcn_shared_location_cleared') === '1') return null;
      const raw = localStorage.getItem('lcn_shared_location_preference') || localStorage.getItem('lcn_doctor_location_preference') || localStorage.getItem('lcn_treatment_location_preference');
      const value = raw ? JSON.parse(raw) : null;
      if (value?.lat == null || value?.lng == null || !Number.isFinite(Number(value.lat)) || !Number.isFinite(Number(value.lng)) || Math.abs(Number(value.lat)) > 90 || Math.abs(Number(value.lng)) > 180) return null;
      return {...value, lat:Number(value.lat), lng:Number(value.lng), label:String(value.label || value.location || value.city || 'Eigener Standort')};
    } catch (_) { return null; }
  }
  function distanceKm() {
    const own=savedLocation(),doctor=state.data?.item;
    if(!own||doctor?.loc_lat==null||doctor?.loc_lng==null)return null;
    const lat=Number(doctor.loc_lat),lng=Number(doctor.loc_lng);
    if(!Number.isFinite(lat)||!Number.isFinite(lng))return null;
    const rad=v=>v*Math.PI/180;
    const a=Math.sin(rad(lat-own.lat)/2)**2+Math.cos(rad(own.lat))*Math.cos(rad(lat))*Math.sin(rad(lng-own.lng)/2)**2;
    return 6371*2*Math.atan2(Math.sqrt(a),Math.sqrt(Math.max(0,1-a)));
  }
  function distanceText(km = distanceKm()) {
    if(km===null)return savedLocation()?'Entfernung nicht verfügbar':'Standort nicht gesetzt';
    return 'ca. '+km.toLocaleString('de-DE',{maximumFractionDigits:km<10?1:0})+' km (Luftlinie)';
  }
  function onlineAppointments(){
    const research=researchedRemoteAccess();
    const community=window.LCNOnline?.fromQuestions(doctorId,state.community?.questions)||{};
    const first=research.first||Boolean(community.first),follow=research.follow||Boolean(community.follow);
    return {first,follow,complete:first&&follow,source:research.complete?'research':'community'};
  }
  function travelStage(stage, current) {
    const [range, time] = stage === 0
      ? ['Online-<br class="travel-online-break">Behandlung', '<span class="travel-online-short">Keine Anreise</span><span class="travel-online-full">Keine Anreise zu Erst- und Folgetermin</span>']
      : travelBands[stage - 1].slice(1);
    const levelClass = stage === 0 ? 'travel-online-level' : 'travel-level-' + stage;
    return `<li class="${levelClass}${current ? ' is-current' : ''}"${current ? ' aria-current="true"' : ''}>
      <strong>${range}</strong><span class="travel-scale-bar" aria-hidden="true"></span><span>${time}</span>
      ${current && stage > 0 ? '<b>Deine Entfernung</b>' : ''}
    </li>`;
  }
  function travelEstimate(km, online, index) {
    let result;
    if(online) result='Erst- und Folgetermin online';
    else if(km!==null) result=km.toLocaleString('de-DE',{maximumFractionDigits:1})+' km Luftlinie';
    else result=savedLocation()?'Für diese Praxis fehlen Koordinaten zur Schätzung.':'Standort eingeben, um die Entfernung einzuordnen.';
    const bands = travelBands.map((_, i) => travelStage(i + 1, i === index)).join('');
    return `<div class="travel-estimate">
      <div class="travel-estimate-heading"><strong>Anreiseaufwand</strong><span>${result}</span></div>
      <ol class="travel-scale" aria-label="Entfernung und Anreiseaufwand">
        ${travelStage(0, online)}
        ${bands}
      </ol>
      <details><summary>Wie wird eingeordnet?</summary><p>Die Einordnung zeigt die Luftlinienentfernung zu dieser Praxis. Fahrzeiten sind grobe Orientierungswerte, keine Routenberechnung. Sind Erst- und Folgetermin online möglich, entfällt die Anreise zu diesen Terminen. Ob Untersuchungen oder Behandlungen vor Ort nötig sind, muss zusätzlich mit der Praxis geklärt werden.</p></details>
    </div>`;
  }
  const travelBands=[[20,'Bis 20 km','Unter 30 Min.'],[50,'Über 20–50 km','30–60 Min.'],[100,'Über 50–100 km','Etwa 1–2 Std.'],[300,'Über 100–300 km','Mehrere Stunden'],[800,'Über 300–800 km','Tagesreise'],[Infinity,'Über 800 km','Tagesreise oder länger / ggf. Flug']];
  function initLocationSuggestions() {
    const host=document.getElementById('location-form');
    if(!host)return;
    const valid=p=>p?.lat!=null&&p?.lng!=null&&Number.isFinite(Number(p.lat))&&Number.isFinite(Number(p.lng));
    const setOrigin=(point,label)=>{host.elements.doctor_location_query.value=label;saveLocation(host,point);};
    const dismiss = window.LCNMapViewport.bindLocationSuggestions(
      host.querySelector('input'), host.querySelector('.top-map-location-suggestions'), { valid, onSelect: setOrigin }
    );
    host.addEventListener('submit', dismiss);
    host.addEventListener('focusout', event => { if (!host.contains(event.relatedTarget)) dismiss(); });
  }
  let locationRequest = null;
  function refreshLocation() {
    const section = document.querySelector('.location-section');
    if (!section) return;
    detailMap?.remove();
    section.outerHTML = locationCard();
    decorateBoxHeadings();
    detailMap = createMap(document.getElementById('doctor-detail-map'));
    initLocationSuggestions();
  }
  async function saveLocation(form, selectedLocation = null) {
    const query = form.elements.doctor_location_query.value.trim();
    if (!query) { clearLocation(); return; }
    locationRequest?.abort();
    const controller = new AbortController();
    locationRequest = controller;
    form.setAttribute('aria-busy', 'true');
    form.querySelector('[data-location-status]').textContent = 'Standort wird gesucht …';
    try {
      const response = selectedLocation ? null : await fetch(`api/geocode_location.php?q=${encodeURIComponent(query)}`, {signal:controller.signal});
      const data = selectedLocation ? {ok:true,result:selectedLocation} : await response.json();
      if(isSubmission&&data.approved_target_id){location.replace('arzt_detail.html?id='+Number(data.approved_target_id)+location.hash);return;}
      if ((response && !response.ok) || !data.ok) throw new Error(data.message || 'Standort nicht gefunden.');
      const value = data.result;
      if (value?.lat == null || value?.lng == null || !Number.isFinite(Number(value.lat)) || !Number.isFinite(Number(value.lng))) throw new Error('Keine gültigen Koordinaten gefunden.');
      window.LCNMapViewport.saveLocation({location:value.formatted || query, label:value.formatted || query, city:value.city || '', lat:Number(value.lat), lng:Number(value.lng)});
      refreshLocation();
      notify('Standort übernommen – auch für die anderen LCN-Seiten.');
    } catch (error) {
      if (error.name !== 'AbortError') form.querySelector('[data-location-status]').textContent = 'Standort nicht gefunden oder nicht speicherbar. Bitte versuche einen genaueren Ort.';
    } finally { form.removeAttribute('aria-busy'); }
  }
  function clearLocation() {
    locationRequest?.abort();
    try {
      window.LCNMapViewport.clearLocation();
      refreshLocation();
    } catch (_) { notify('Standort konnte nicht entfernt werden.'); }
  }
  let feedbackTimer;
  function notify(message) {
    const feedback = document.getElementById('feedback');
    feedback.textContent = message;
    feedback.classList.add('visible');
    clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => feedback.classList.remove('visible'), 2000);
  }

  let helpSequence=0;
  function blockTitle(title, explanation) {
    const id='heading-info-'+(++helpSequence);
    return '<div class="block-heading adaptation-heading-help"><h3><button type="button" class="heading-help-trigger" aria-describedby="'+id+'">'+title+' <span aria-hidden="true">ⓘ</span></button></h3><div class="heading-help-info" id="'+id+'" role="tooltip">'+escape(explanation)+'</div></div>';
  }
  function decorateBoxHeadings(root=content) {
    const explanations={
      'Überblick':'Welche Angaben sind zu dieser behandelnden Person bekannt? Hier findest du die recherchierten Informationen zu Behandler:innen, medizinischem Profil und Kontakt. Fehlende Angaben sind gekennzeichnet.',
      'Medizinisches Profil':'Welches medizinische Profil hat die behandelnde Person? Hier findest du die recherchierten Fachrichtungen, Spezialisierungen und Zusatzqualifikationen.',
      'Standort':'Hier findest du die Adresse der Praxis. Karte und Entfernung findest du unter „Anreise“.',
      'Anreise':'Wähle einen Ausgangsort, um die Luftlinienentfernung zur Praxis zu sehen und den Aufwand grob einzuschätzen.',
      'Kontakt':'Wie kannst du den Behandler:innen kontaktieren? Über diese Links kannst du die Website öffnen, anrufen oder eine E-Mail schreiben.',
      'Genesungsfortschritt':'Wie hat sich dein Zustand durch die Behandlung verändert? Wähle die Antwort, die zu deiner Erfahrung passt. Die Verteilung zeigt subjektive Erfahrungen der Community und ist kein Wirksamkeitsnachweis. Erneutes Anklicken deiner Auswahl nimmt sie zurück.',
      'Gamechanger':'Hat die Behandlung bei dieser Praxis deinen Genesungsprozess entscheidend vorangetrieben? Wähle Ja oder Nein. Erneutes Anklicken deiner Auswahl nimmt sie zurück.',
      'Therapien':'Welche Therapien bietet diese Praxis an? Hier findest du die recherchierten Therapien. Suche und Filter helfen beim Eingrenzen.'
    };
    root.querySelectorAll('h3').forEach(h=>{
      if(h.querySelector('.heading-help-trigger')||h.closest('.adaptation-heading-help'))return;
      const title=h.textContent.trim();
      const key=Object.keys(explanations).find(k=>title===k||(k==='Therapien'&&title.startsWith(k)));
      if(!key)return;
      const id='heading-info-'+(++helpSequence),html=h.innerHTML;
      h.classList.add('adaptation-heading-help');
      h.innerHTML='<button type="button" class="heading-help-trigger" aria-describedby="'+id+'">'+html+' <span aria-hidden="true">ⓘ</span></button><span id="'+id+'" class="heading-help-info" role="tooltip">'+escape(explanations[key])+'</span>';
      if(['Genesungsfortschritt','Therapien'].includes(key)&&h.nextElementSibling?.tagName==='P')h.nextElementSibling.remove();
    });
    // Only the info icon is interactive; the heading stays ordinary text.
    root.querySelectorAll('.heading-help-trigger').forEach(button=>{
      if(button.dataset.iconOnly)return;
      const icon=button.querySelector('span[aria-hidden="true"]');
      if(!icon)return;
      const title=[...button.childNodes].filter(node=>node!==icon).map(node=>node.textContent).join('').trim();
      if(title)button.setAttribute('aria-label','Information zu '+title);
      button.before(...[...button.childNodes].filter(node=>node!==icon));
      button.dataset.iconOnly='true';
      button.setAttribute('aria-expanded','false');
    });
  }
  function choices(key, labels, numbered = false) {
    return `<div class="choice-grid" role="group" aria-label="Deine Auswahl: ${key === 'adaptation' ? 'Termin-Anpassung' : key.startsWith('costs') ? 'Eigene Kosten, ' + state.insurance.toUpperCase() : key.startsWith('wait') ? (key === 'wait' ? 'Wartezeit auf den Ersttermin' : 'Wartezeit auf Folgetermine') : 'Wirkung'}" style="--count:${labels.length}">${labels.map((label, index) => `<button type="button" data-choice="${key}" data-value="${index}" aria-pressed="${state.selections[key] === index}">${numbered ? `<span class="choice-number" aria-hidden="true">${index + 1}</span>` : ''}${label}</button>`).join('')}</div>`;
  }
  function accessScaleValue(key, index) {
    const cost = key.startsWith('costs-');
    const label = (cost ? scales.costs : scales[key])[index];
    const base = costSystem().code === 'CH' ? 'CHF' : 'EUR';
    const amount = cost ? window.LCNCost?.amount(label, base) || label : label;
    const conversion = cost ? window.LCNCost?.converted(label, base, 0) || '' : '';
    const share = percent(key, index);
    return {amount, conversion, share: share === null ? communityNote(key) : percentText(share) + ' der Angaben in dieser Stufe'};
  }

  function dotScale(key, labels) {
    const cost = key.startsWith('costs-');
    const title = cost ? 'Eigenanteil ' + state.insurance.toUpperCase()
      : key === 'wait' ? 'Wartezeit auf den Ersttermin' : 'Wartezeit auf Folgetermine';
    const base = costSystem().code === 'CH' ? 'CHF' : 'EUR';
    return `<p class="community-label">${communityNote(key)}</p><div class="interactive-dot-scale" role="group" aria-label="Deine Auswahl: ${title}" style="--count:${labels.length}">${labels.map((label, index) => {
      const conversion = cost ? window.LCNCost?.converted(scales.costs[index], base) : '';
      return `<button type="button" data-choice="${key}" data-value="${index}" aria-pressed="${state.selections[key] === index}"><span class="dot" aria-hidden="true"></span><strong class="scale-percent">${percentText(percent(key, index))}</strong><span>${escape(label)}</span>${conversion ? `<small class="cost-converted">${escape(conversion)}</small>` : ''}</button>`;
    }).join('')}</div>`;
  }

  function accessScale(key, title, labels) {
    const own = state.selections[key];
    const pending = pendingAccessAnswer?.key === key ? pendingAccessAnswer.index : undefined;
    const selected = pending ?? own ?? scalePreviews.get(key);
    const index = selected ?? Math.max(0, (question(key).mode ?? 1) - 1);
    const value = accessScaleValue(key, index);
    const cost = key.startsWith('costs-');
    const count = communityNote(key);
    return `<p class="community-label">${count}</p>
      <div class="access-scale" data-answer-scale="${key}"${own === undefined ? '' : ' data-guide-own-answer'}${selected === undefined ? ' data-access-scale-idle' : ''}${own !== index ? ' data-access-scale-preview' : ''}>
        <div class="access-scale-readout">
          <label for="access-scale-${key}"><span data-scale-label>Deine Angabe</span><span class="access-scale-preview-label">Gewählte Stufe</span><span class="access-scale-idle-label">Keine eigene Angabe</span></label>
          <output for="access-scale-${key}" aria-live="off">${escape(value.amount)}</output>
          ${cost ? `<small class="cost-converted" data-scale-conversion>${escape(value.conversion)}</small>` : ''}
        </div>
        <div class="access-scale-track">
          <div class="access-scale-ticks" aria-hidden="true">${labels.map((_, tick) =>
            `<span${tick === index ? ' class="is-current"' : ''}>${percentText(percent(key, tick))}</span>`
          ).join('')}</div>
          <input id="access-scale-${key}" type="range" min="0" max="${labels.length - 1}" step="1" value="${index}" aria-label="${escape(title)}" aria-valuetext="${escape(value.amount)}" aria-describedby="access-scale-share-${key}">
          <div class="access-scale-dots" aria-hidden="true">${labels.map((_, tick) =>
            `<span${tick === index ? ' class="is-current"' : ''}></span>`
          ).join('')}</div>
        </div>
        <div class="access-scale-ends" aria-hidden="true"><span>${escape(labels[0])}</span><span>${escape(accessScaleValue(key, labels.length - 1).amount)}</span></div>
        <span class="sr-only" id="access-scale-share-${key}" data-scale-share aria-live="polite">${escape(value.share)}</span>
      </div>`;
  }

  content.addEventListener('input', event => {
    const input = event.target;
    if (!input.matches('.access-scale input[type="range"]')) return;
    changedAccessRanges.add(input);
    const scale = input.closest('[data-answer-scale]');
    const key = scale.dataset.answerScale;
    const index = input.valueAsNumber;
    scalePreviews.set(key, index);
    scale.removeAttribute('data-access-scale-idle');
    scale.toggleAttribute('data-access-scale-preview', state.selections[key] !== index);
    const {amount, conversion, share} = accessScaleValue(key, index);
    input.setAttribute('aria-valuetext', amount);
    scale.querySelector('output').textContent = amount;
    scale.querySelector('[data-scale-share]').textContent = share;
    const converted = scale.querySelector('[data-scale-conversion]');
    if (converted) converted.textContent = conversion;
    for (const row of scale.querySelectorAll('.access-scale-ticks, .access-scale-dots')) {
      [...row.children].forEach((tick, position) => tick.classList.toggle('is-current', position === index));
    }
  });

  async function commitAccessScale(input, toggle = false) {
    if (!input.isConnected || input.disabled || emptyAppointmentDemo || input.closest('[data-access-scale-read-only]')) return;
    const scale = input.closest('[data-answer-scale]');
    const key = scale.dataset.answerScale;
    const index = input.valueAsNumber;
    const isOwn = state.selections[key] === index;
    if (isOwn && !toggle) return;
    const hadFocus = document.activeElement === input;
    scalePreviews.delete(key);
    if (!isOwn) {
      pendingAccessAnswer = {key, index};
      scale.removeAttribute('data-access-scale-idle');
    }
    const saved = await saveAnswer(isOwn ? {action: 'clear', question: key} : {question: key, value: index + 1});
    pendingAccessAnswer = null;
    if (!saved) render();
    if (hadFocus && document.activeElement === document.body) {
      document.getElementById(input.id)?.focus({preventScroll: true});
    }
  }

  content.addEventListener('pointerdown', event => {
    changedAccessRanges.delete(event.target);
  });
  content.addEventListener('pointerup', event => {
    const input = event.target;
    if (event.pointerType === 'touch' && input.matches('.access-scale input[type="range"]') && !changedAccessRanges.has(input)) {
      // Some mobile browsers omit click when the native thumb stays in place.
      changedAccessRanges.add(input);
      commitAccessScale(input, true);
    }
  });
  content.addEventListener('click', event => {
    if (event.target.matches('.access-scale input[type="range"]') && !changedAccessRanges.has(event.target)) {
      commitAccessScale(event.target, true);
    }
  });
  content.addEventListener('keydown', event => {
    if (event.key === 'Enter' && event.target.matches('.access-scale input[type="range"]')) {
      event.preventDefault();
      commitAccessScale(event.target, true);
    }
  });
  function locationCard() {
    if (!state.data) return `<section class="card"><h3>Anreise</h3>${dataStatus()}</section>`;
    const own = savedLocation();
    const km = distanceKm();
    const online = onlineAppointments().complete;
    const index = online || km === null ? -1 : travelBands.findIndex(([limit]) => km <= limit);
    let travelLevel;
    if (km !== null) {
      const stage = online ? 0 : index + 1;
      travelLevel = `<div class="doctor-location-travel-level">
        <span>Stufe ${stage + 1} von ${travelBands.length + 1}</span>
        <ol class="travel-scale" start="${stage + 1}" aria-label="Deine Anreisestufe">${travelStage(stage, true)}</ol>
      </div>`;
    } else {
      const hint = own ? 'Für diese Praxis fehlen die Koordinaten.' : 'Gib eine Adresse, eine PLZ oder einen Ort ein, um deine Entfernung zur Praxis zu berechnen.';
      travelLevel = `<span class="doctor-location-travel-level">${hint}</span>`;
    }
    return `<section class="card location-section"><h3>Anreise</h3>${travelEstimate(km, online, index)}${researchedRemoteNotice()}<div class="doctor-detail-location-grid"><div class="doctor-detail-location-address top-map-location-controls"><h4 class="nd-location-title">Standortsuche</h4><form id="location-form" role="search" autocomplete="off" aria-label="Standortsuche"><div class="nd-location-heading"><label for="own-location">Adresse, PLZ oder Ort</label><button type="button" id="clear-location" aria-label="Standort entfernen"${own ? '' : ' hidden'}>×</button></div><div class="own-location-control top-map-location-input-row"><input id="own-location" name="doctor_location_query" type="search" placeholder="z. B. Musterstadt" autocomplete="off" data-lpignore="true" data-1p-ignore="true" spellcheck="false" enterkeyhint="search" maxlength="200" value="${escape(own?.label || '')}"></div><button type="submit" class="nd-location-submit">Standort übernehmen</button><div class="top-map-location-suggestions is-hidden"></div><span data-location-status role="status" aria-live="polite"></span></form><div class="nd-location-summary"><div class="doctor-location-distance"><span class="doctor-location-distance-label">Entfernung zu deinem Standort</span><span class="doctor-location-distance-label-compact">Deine Entfernung</span><strong id="own-distance">${distanceText(km)}</strong><span data-doctor-map-status role="status"></span></div>${travelLevel}</div></div><div id="doctor-detail-map" class="doctor-detail-map" aria-label="Karte des Praxisstandorts"></div></div></section>`;
  }
  function socialProfileLinks(doctor) {
    const social = window.LCNDoctorSocialProfiles;
    if (!social) return '';
    const demo = social.demo && isAdmin && !isSubmission;
    const profiles = demo ? social.examples : (doctor.social_profiles || []);
    const links = profiles.map(({url}) => {
      const account = social.describe(url);
      if (!account) return '';
      const accessibleName = account.name === account.profile ? account.name : account.name + ' · ' + account.profile;
      const href = demo ? 'https://example.com/' : url;
      return `<a href="${escape(href)}" target="_blank" rel="noopener noreferrer" aria-label="${escape(accessibleName)}">${account.icon}<span>${escape(account.profile)}</span></a>`;
    });
    return links.some(Boolean) ? `<div class="doctor-social-links"><dt>Social Media${demo ? ' · Demo' : ''}</dt><dd>${links.join('')}</dd></div>` : '';
  }

  function editSocialProfiles(trigger) {
    const social = window.LCNDoctorSocialProfiles;
    const dialog = document.createElement('dialog');
    dialog.className = 'doctor-social-dialog';
    dialog.setAttribute('aria-labelledby', 'doctor-social-dialog-title');
    dialog.innerHTML = `<form>
      <h2 id="doctor-social-dialog-title">Social-Media-Profile hinzufügen</h2>
      <div data-social-editor></div>
      <p role="status"></p>
      <footer><button type="submit" class="doctor-social-action">Profile speichern</button><button type="button" class="doctor-social-action" data-close>Schließen</button></footer>
    </form>`;
    const profiles = social.setup(dialog.querySelector('[data-social-editor]'));
    const form = dialog.querySelector('form');
    const status = dialog.querySelector('[role="status"]');
    const save = form.querySelector('[type="submit"]');
    dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => {
      dialog.remove();
      (trigger.isConnected ? trigger : content.querySelector('[data-add-doctor-social]'))?.focus();
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const socialProfiles = profiles();
      if (!socialProfiles.length) {
        status.textContent = 'Bitte gib mindestens einen Profil-Link ein.';
        return;
      }
      if (social.demo) {
        status.textContent = 'In der Demo werden keine Profile gespeichert.';
        return;
      }
      save.disabled = true;
      status.textContent = 'Wird gespeichert …';
      try {
        const response = await fetch('api/create_submission.php', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({type: 'doctor', action: 'add_doctor_social_profiles', existing_target_id: doctorId, social_profiles: socialProfiles})
        });
        const data = await response.json();
        if (!response.ok || !data.ok) throw new Error(data.error || 'Die Profile konnten nicht gespeichert werden.');
        state.data.item.social_profiles = data.social_profiles;
        render();
        dialog.close();
        notify('Social-Media-Profile gespeichert.');
      } catch (error) {
        status.textContent = error.message;
      } finally {
        save.disabled = false;
      }
    });
    document.body.append(dialog);
    dialog.showModal();
  }

  function profileFacts() {
    if (!state.data) return `<section class="card overview-facts"><h3>Überblick</h3>${dataStatus()}</section>`;
    const doctor = state.data.item;
    const research = state.data.research || {};
    const organization = (doctor.dr_org_name || '').trim();
    const displayName = doctor.dr_display_name || '';
    const normalizeName = value => value.normalize('NFKC').replace(/\s+/g, ' ').trim().toLocaleLowerCase('de');
    const organizationHtml = organization && normalizeName(organization) === normalizeName(displayName)
      ? ''
      : `<div class="overview-organization"><span>Einrichtung</span><strong>${escape(organization) || '—'}</strong></div>`;
    const icons={person:'<circle cx="12" cy="8" r="4"/><path d="M4 22v-2a8 8 0 0 1 16 0v2"/>',medical:'<path d="M5 3v6a5 5 0 0 0 10 0V3M3 3h4M13 3h4M10 14v3a5 5 0 0 0 10 0v-3"/><circle cx="20" cy="11" r="3"/>',location:'<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',contact:'<path d="m7 3 3 5-3 3a16 16 0 0 0 6 6l3-3 5 3-1 4C10 22 2 14 3 4Z"/>'};
    const icon=name=>`<span class="overview-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg></span>`;
    const fields=(rows,extra='')=>`<dl>${rows.map(([label,value])=>`<div><dt>${label}</dt><dd${!value ? ' class="overview-missing"' : ''}>${value||'Noch keine Angabe'}</dd></div>`).join('')}${extra}</dl>`;
    const section=(title,key,rows,extra='',action='')=>`<section class="overview-group" data-overview-group="${key}">${icon(key)}<div class="overview-group-content"><h3>${title}</h3>${fields(rows,extra)}${action}</div></section>`;
    const type=window.LCNDoctorEntryTypes?.format(doctor.dr_type)||({doctor:'Ärzt:innen',practice:'Praxis',clinic:'Klinik',other:'Anlaufstelle'})[doctor.dr_type]||doctor.dr_type||'';
    const country=window.LCNDoctorCountryLabel?.(doctor.loc_country)||({AT:'Österreich',DE:'Deutschland',CH:'Schweiz'})[doctor.loc_country]||doctor.loc_country;
    const locations=[['Adresse',escape(address())],['Land',escape(country)]];
    const additionalLocations=(research.locations||[]).filter(location=>Number(location.loc_id)!==Number(doctor.loc_id));
    if(additionalLocations.length)locations.push(['Weitere Standorte',additionalLocations.map(location=>escape([location.loc_label,address(location)].filter(Boolean).join(' · '))).join('<br>')]);
    const medicalSection = section('Medizinisches Profil', 'medical', [
      ['Fachrichtungen',escape(labels(research.specialty||state.data.terms?.specialty))],
      ['Spezialisierungen',escape(labels(research.specializations))],
      ['Zusatzqualifikation',escape(labels(research.qualifications))]
    ]);
    const locationSection = section('Standort', 'location', locations);
    const profileSections = livePage && !isAdmin ? locationSection + medicalSection : medicalSection + locationSection;
    return `<section class="card overview-facts overview-structured"><h3 class="overview-heading">Überblick</h3><div class="overview-profile-grid"><aside class="overview-identity">${icon('person')}<h3>${escape(doctor.dr_display_name)}</h3>${organizationHtml}${doctor.activities?`<p class="overview-activities">${escape(doctor.activities)}</p>`:''}<button type="button" class="detail-classification-box" data-profile-edit-type aria-label="Einordnung der behandelnden Person ${type ? 'bearbeiten' : 'ergänzen'}"><span>Einordnung</span><strong>${escape(type)||'—'}</strong></button></aside><div class="overview-groups">${profileSections}${section('Kontakt','contact',[
      ['Telefon',contactLink('Telefon',doctor.loc_phone||doctor.dr_phone)],
      ['E-Mail',contactLink('E-Mail',doctor.loc_email||doctor.dr_email)],
      ['Website',contactLink('Website',doctor.loc_website||doctor.dr_website,true)]
    ], socialProfileLinks(doctor), isAdmin && !isSubmission && window.LCNDoctorSocialProfiles
      ? '<div class="doctor-social-admin"><button type="button" class="doctor-social-action" data-add-doctor-social>+ Social-Media-Link hinzufügen</button></div>' : '')}</div></div></section>`;
  }

  function overview() {
    const welcome = livePage ? '<div data-doctor-welcome></div>' : '';
    const facts = profileFacts();
    return isAdmin ? welcome + facts + dashboardScore(true) : facts + welcome;
  }

  const tabletOverview = window.matchMedia('(601px <= width <= 1200px), (1200px < width <= 1400px) and (pointer: coarse)');
  const portraitOverview = window.matchMedia('(orientation: portrait)');
  function syncOverviewLayout() {
    const panel = content.querySelector('#ueberblick[data-profile-loaded]');
    const grid = panel?.querySelector('.overview-profile-grid');
    const welcome = grid?.parentElement.nextElementSibling;
    if (!welcome?.matches('[data-doctor-welcome]')) return;

    const groups = panel.querySelector('.overview-groups');
    const contact = panel.querySelector('[data-overview-group="contact"]');
    const tabletLayout = isTabletDetail() || tabletOverview.matches;
    const tabletPortrait = isTabletDetail() || (tabletLayout && portraitOverview.matches);
    if (tabletPortrait && contact.parentElement !== grid) grid.append(contact);
    if (!tabletPortrait && contact.parentElement !== groups) groups.append(contact);

    if (tabletLayout) {
      grid.dataset.tabletLayout = tabletPortrait ? 'portrait' : 'landscape';
    } else {
      delete grid.dataset.tabletLayout;
    }

    const separate = mobileViewport.matches && !!welcome.querySelector('.therapy-guide-personal, .therapy-guide-collapsed');
    if (separate === (groups.parentElement === panel)) return;

    for (const className of ['card', 'overview-facts', 'overview-structured']) {
      groups.classList.toggle(className, separate);
    }
    if (separate) welcome.after(groups);
    else grid.insertBefore(groups, tabletPortrait ? contact : null);
  }
  const overviewLayoutObserver = new MutationObserver(syncOverviewLayout);
  mobileViewport.addEventListener('change', syncOverviewLayout);
  tabletOverview.addEventListener('change', syncOverviewLayout);
  tabletViewport.addEventListener('change', syncOverviewLayout);
  portraitOverview.addEventListener('change', syncOverviewLayout);

  function adaptationSegments(count) {
    const segments = adaptationCriteria.map((_, index) =>
      `<span${index < count ? ' class="adaptation-segment-filled"' : ''}></span>`).join('');
    return `<span class="adaptation-segments" aria-hidden="true">${segments}</span>`;
  }

  function adaptationCount(count) {
    return `${count} von ${adaptationCriteria.length} Kriterien erfüllt`;
  }

  function adaptationHelp() {
    const criteria = adaptationCriteria.map(([label, icon]) => `
      <li class="adaptation-fact"><span class="adaptation-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${icon}</svg></span><strong>${escape(label)}</strong></li>`).join('');
    return `<section class="adaptation-explanation" aria-labelledby="adaptation-criteria-heading">
      <p class="adaptation-explanation-heading" id="adaptation-criteria-heading">Kriterien für die Einstufung</p>
      <ul class="adaptation-facts" role="list">${criteria}</ul>
    </section>`;
  }

  function syncAdaptationCriteria() {
    const card = content.querySelector('.adaptation-card');
    if (!card) return;
    const body = card.querySelector('.block-content');
    const criteria = body.querySelector('.adaptation-explanation');
    const meta = card.querySelector('.assessment-meta');
    if (mobileViewport.matches) {
      body.prepend(criteria, meta);
    } else {
      const lastResult = body.querySelector('.adaptation-own-selection') || body.querySelector('.adaptation-matched');
      lastResult.after(criteria);
      card.querySelector('.assessment-header').append(meta);
    }
  }
  mobileViewport.addEventListener('change', syncAdaptationCriteria);

  function appointment() {
    const choices = scales.adaptation.map((_, count) => {
      const share = percent('adaptation', count);
      const label = count === 0 ? 'Keins erfüllt' : count === adaptationCriteria.length ? 'Alle erfüllt' : `${count} erfüllt`;
      const shareLabel = share === null ? 'keine Angaben' : `${percentText(share)} der Angaben`;
      return `<button type="button" data-choice="adaptation" data-value="${count}" aria-pressed="${state.selections.adaptation === count}" aria-label="${adaptationCount(count)}, ${shareLabel}">
        ${adaptationSegments(count)}<strong>${percentText(share)}</strong><strong class="adaptation-title">${label}</strong>
      </button>`;
    }).join('');
    const selected = state.selections.adaptation;
    const selection = Number.isInteger(selected) ? `
      <div class="adaptation-own-selection">
        <p class="adaptation-explanation-heading">Das bedeutet deine gewählte Stufe</p>
        <p class="adaptation-selection">${adaptationSegments(selected)}<strong>${adaptationCount(selected)}</strong></p>
      </div>` : '';
    const comparison = ratingComparison('adaptation',10,5,'Vergleich: Behandler:innen mit mindestens zehn Angaben zur Termin-Anpassung.');
    return `<section class="card adaptation-card">
      <div class="block-heading adaptation-heading-help">
        <h3><button type="button" class="heading-help-trigger" aria-describedby="adaptation-heading-info">Long-Covid-gerechter Termin <span aria-hidden="true">ⓘ</span></button></h3>
        <div id="adaptation-heading-info" class="heading-help-info" role="tooltip">Die Segmente zeigen, wie viele Kriterien für einen Long-Covid-gerechten Termin erfüllt waren. Die Prozentwerte zeigen den Anteil der Community-Angaben je Stufe. Wähle die Stufe, die auf deine Erfahrung zutrifft. Erneutes Anklicken nimmt deine Auswahl zurück.</div>
      </div>
      <div class="block-content">
        <p class="community-label">${communityNote('adaptation')}</p>
        <div class="adaptation-matched" role="group" aria-label="Termin-Anpassung: Verteilung und eigene Auswahl">${choices}</div>
        ${selection}${adaptationHelp()}${comparison}
      </div>
    </section>` + appointmentVariant(3);
  }

  const appointmentTypes = ['Ersttermin', 'Folgetermin'];
  const appointmentForms = ['Vor Ort', 'Telefon', 'Video'];

  function appointmentMeter(key) {
    const {options} = question(key);
    const confirmed = state.selections[key];
    const own = pendingAppointment?.key === key ? pendingAppointment.value : confirmed;
    const counts = [0, 1].map(value => (options[value]?.count || 0)
      + Number(own === value) - Number(confirmed === value));
    const [yes, no] = counts;
    const total = yes + no;
    const [, row, column] = key.split('-');
    const label = appointmentTypes[row] + ', ' + appointmentForms[column];
    const choices = counts.map((count, value) => {
      const text = value === 0 ? 'Möglich' : 'Nicht möglich';
      const selected = own === value;
      return {count, selected, leading: count > counts[1 - value], label: `${label}: ${text}, ${count} Stimmen`,
        hint: text + (selected ? ' – deine Auswahl; erneut klicken zum Zurücknehmen' : '')};
    });
    return {choices, label, total, point: total ? 100 * no / total : 50,
      meterLabel: `${yes} Stimmen möglich, ${no} Stimmen nicht möglich`};
  }

  function refreshAppointmentCell(key) {
    const card = content.querySelector('.appointment-variant[data-variant="3"]');
    if (!card) return false;
    const buttons = card.querySelectorAll(`.count-choice[data-choice="${key}"]`);
    if (!buttons.length) return false;
    const meter = appointmentMeter(key);
    for (const button of buttons) {
      const {count, selected, leading, label, hint} = meter.choices[Number(button.dataset.value)];
      const number = button.querySelector('.appointment-count');
      if (number.textContent !== String(count)) number.textContent = count;
      button.classList.toggle('is-leading', leading);
      button.setAttribute('aria-pressed', String(selected));
      button.setAttribute('aria-label', label);
      if (button.dataset.lcnTooltip) button.dataset.lcnTooltip = hint;
      else button.title = hint;
    }
    const desktopMeter = card.querySelector(`.appointment-table [data-choice="${key}"]`)
      .closest('.inline-vote-meter').querySelector('.vote-meter');
    desktopMeter.setAttribute('aria-label', meter.meterLabel);
    desktopMeter.style.setProperty('--appointment-boundary', meter.point + '%');
    const total = appointmentAnswerCount();
    const note = card.querySelector('.community-label');
    if (note) note.textContent = appointmentCountNote(total - question(key).total + meter.total);
    if (livePage && !pendingAppointment) card.dataset.guideAnswerCount = total;
    return true;
  }

  function appointmentCountButton(key, value, {count, selected, leading, label, hint}) {
    return `<button type="button" class="agreement-answer count-choice ${value===0?'count-yes':'count-no'}${leading?' is-leading':''}" data-choice="${key}" data-value="${value}" aria-pressed="${selected}" aria-label="${label}" title="${hint}"><span class="appointment-count">${count}</span></button>`;
  }

  function appointmentMobileTables() {
    const headers = appointmentForms.map(form => `<th scope="col">${form}</th>`).join('');
    const tables = appointmentTypes.map((type, row) => {
      const keys = appointmentForms.map((form, column) => `appointment-${row}-${column}`);
      const meters = keys.map(appointmentMeter);
      const rows = ['Ja', 'Nein'].map((answer, value) => {
        const cells = keys.map((key, column) => `<td>${appointmentCountButton(key, value, meters[column].choices[value])}</td>`).join('');
        return `<tr><th scope="row">${answer}</th>${cells}</tr>`;
      }).join('');
      return `<table><caption>${type}</caption><thead><tr><td></td>${headers}</tr></thead><tbody>${rows}</tbody></table>`;
    }).join('');
    return `<div class="appointment-mobile"><p class="appointment-mobile-hint">Tippe bei deiner Terminform auf eine Zahl in der Zeile „Ja“ oder „Nein“.</p>${tables}</div>`;
  }

  function appointmentVariant(variant) {
    const description='Welche Terminformen sind bei dieser behandelnden Person möglich? Gib für Erst- und Folgetermine jeweils an, was auf deine Erfahrung zutrifft. Die Zahlen zeigen die Angaben der Community. Erneutes Anklicken deiner Auswahl nimmt sie zurück.';
    return `<section class="card appointment-variant" data-variant="${variant}">${blockTitle(variant===3?'Terminform':'Terminform · Variante '+(variant-1),description)}<div class="block-content"><div class="appointment-table" role="table" aria-label="Terminform"><div class="matrix-header" role="row"><span role="columnheader">Termin</span>${appointmentForms.map(f=>`<strong role="columnheader">${f}</strong>`).join('')}</div>${appointmentTypes.map((type,row)=>`<div class="matrix-row" role="row"><strong role="rowheader">${type}</strong>${appointmentForms.map((form,column)=>{
      const key=`appointment-${row}-${column}`,q=question(key),own=state.selections[key];
      const yes=q.options[0]?.count||0,no=q.options[1]?.count||0,total=yes+no;
      const status=!total?'0 Angaben':yes===no?'Unterschiedlich':yes>no?'Möglich':'Nicht möglich';
      const tone=!total||yes===no?'unknown':yes>no?'possible':'unlikely';
      if(variant===4) return mergedAppointmentCell(key,type,form,own,total,yes,no,status,tone);
      const buttons=`<div class="thumb-answers" role="group" aria-label="${type}, ${form}: deine Angabe">${[0,1].map(value=>`<button type="button" class="thumb-answer agreement-answer ${value===0?'agreement-yes':'agreement-no'}" data-choice="${key}" data-value="${value}" aria-pressed="${own===value}" aria-label="${type}, ${form}: ${value===0?'Möglich':'Nicht möglich'}" title="${own===value?'Stimme zurücknehmen':value===0?'Möglich':'Nicht möglich'}"><span aria-hidden="true">${value===0?'✓':'✕'}</span></button>`).join('')}</div>`;
      const ownControl=variant===2&&Number.isInteger(own)?`<button type="button" class="appointment-status agreement-answer own-result ${own===0?'possible':'unlikely'}" data-choice="${key}" data-value="${own}" aria-pressed="true" aria-label="${type}, ${form}: ${own===0?'Möglich':'Nicht möglich'}, Stimme zurücknehmen" title="Erneut klicken: Stimme zurücknehmen">${own===0?'✓ Möglich':'✕ Nicht möglich'}</button>`:buttons;
      const meter = appointmentMeter(key);
      const countButton = value => appointmentCountButton(key, value, meter.choices[value]);
      const community=variant===2?`<span class="appointment-status ${tone}" title="${escape(communityNote(key))}">${status}</span>`:`<div class="inline-vote-meter" role="group" aria-label="${meter.label}: eigene Angabe">${countButton(1)}<div class="vote-meter" role="img" aria-label="${meter.meterLabel}" style="--appointment-boundary:${meter.point}%"><span class="vote-meter-point"></span></div>${countButton(0)}</div>`;

      return `<div class="matrix-cell variant-cell variant-cell-${variant}" role="cell"><span class="mobile-form">${form}</span><div class="variant-community">${variant===2?'<span class="variant-label">Community</span>':''}${community}</div>${variant===2?`<div class="variant-own"><span class="variant-label">Deine Angabe</span>${ownControl}</div>`:''}</div>`;
    }).join('')}</div>`).join('')}</div>${livePage && variant===3 ? appointmentMobileTables() : ''}${emptyAppointmentDemo?'<p class="field-note">Testansicht: Die Terminformen starten bei 0 / 0. Deine Klicks gelten nur hier und werden beim Neuladen zurückgesetzt.</p>':''}</div></section>`;
  }
  function mergedAppointmentCell(key,type,form,own,total,yes,no,status,tone) {
    const answered=Number.isInteger(own), matched=answered&&total>0&&yes!==no&&own===(yes>no?0:1);
    const split=answered&&!matched, editing=appointmentEditor===key;
    const pill=(text,color,extra='')=>`<button type="button" class="appointment-status merged-pill ${color} ${extra}" data-edit-appointment="${key}" aria-expanded="${editing}" aria-label="${type}, ${form}: ${text}${matched?', von dir bestätigt':''}, Angabe ändern">${text}</button>`;
    if(editing) return `<div class="matrix-cell merged-cell" role="cell"><span class="mobile-form">${form}</span><div class="merged-editor" role="group" aria-label="${type}, ${form}: eigene Angabe"><div>${[0,1].map(v=>`<button type="button" class="appointment-status ${v===0?'possible':'unlikely'}" data-choice="${key}" data-value="${v}" aria-pressed="${own===v}">${v===0?'Möglich':'Nicht möglich'}</button>`).join('')}</div></div></div>`;
    return `<div class="matrix-cell merged-cell" role="cell"><span class="mobile-form">${form}</span><div class="merged-values${split?' is-split':''}"><div>${split?'<span class="variant-label">Community</span>':''}${pill(status,tone,matched?'merged-confirmed':'')}</div>${split?`<div class="merged-own"><span class="variant-label">Deine Angabe</span>${pill(own===0?'Möglich':'Nicht möglich',own===0?'possible':'unlikely')}</div>`:''}</div></div>`;

  }
  function access() {
    const instructions = 'Wähle die passende Stufe am Regler. Beim Beitragen wird die Auswahl direkt gespeichert. Tippe erneut auf deine Stufe, um die Angabe zurückzunehmen.';
    const costs = 'Behandlungskosten (Eigenanteil)';
    const first = 'Wartezeit auf den Ersttermin';
    const followup = 'Wartezeit auf Folgetermine';
    const costKey = 'costs-' + costContext();
    if (!usesCompactAccess()) {
      const choose = 'Wähle die Stufe, die auf deine Erfahrung zutrifft. Erneutes Anklicken deiner Auswahl nimmt sie zurück.';
      const base = costSystem().code === 'CH' ? 'CHF' : 'EUR';
      const labels = scales.costs.map(label => window.LCNCost?.amount(label, base) || label);
      const insurance = `<div class="cost-contexts insurance-toggle" role="group" aria-label="Versicherungs- und Abrechnungskontext">${costSystem().options.map(([value, label]) => `<button type="button" data-insurance="${value}" aria-pressed="${state.insurance === value}">${escape(label)}</button>`).join('')}</div>`;
      return `<section class="card"><div class="cost-heading">${blockTitle(costs, 'Wie hoch waren deine eigenen Aufwendungen für alle Untersuchungen und Therapien, die du bei dieser behandelnden Person bis zum aktuellen Zeitpunkt hast durchführen lassen? Wähle eine grob passende Stufe. Erneutes Anklicken deiner Auswahl nimmt sie zurück.')}</div>${insurance}${dotScale(costKey, labels)}</section>` +
        `<section class="card">${blockTitle(first, 'Wie lange musstest du auf deinen ersten Termin warten? ' + choose)}${dotScale('wait', scales.wait)}</section>` +
        `<section class="card">${blockTitle(followup, 'Wie lange musstest du bei dieser behandelnden Person auf einen Folgetermin warten? ' + choose)}${dotScale('wait-followup', scales['wait-followup'])}</section>`;
    }
    const insurance = `<label class="cost-contexts cost-preference"><span>Versicherungsart:</span><select data-cost-insurance>${costSystem().options.map(([value, label]) => `<option value="${value}"${state.insurance === value ? ' selected' : ''}>${escape(label)}</option>`).join('')}</select></label>`;
    const waitCard = (key, title, prompt) => {
      const twoLineTitle = title.replace('Wartezeit auf ', 'Wartezeit auf<br> ');
      return `<section class="card access-wait-compact">${blockTitle(twoLineTitle, prompt + instructions)}${accessScale(key, title, scales[key])}</section>`;
    };
    return `<section class="card access-cost-compact"><div class="cost-heading">${blockTitle(costs, 'Wie viel hast du bisher für Untersuchungen und Therapien bei dieser behandelnden Person selbst bezahlt? ' + instructions)}</div>${accessScale(costKey, costs, scales.costs)}${insurance}</section>` +
      waitCard('wait', first, 'Wie lange musstest du auf deinen ersten Termin warten? ') +
      waitCard('wait-followup', followup, 'Wie lange musstest du bei dieser behandelnden Person auf einen Folgetermin warten? ');
  }

  function communityRating() {
    const choices = scales.effect.map((scaleLabel, index) => {
      const label = index === 1 ? 'Neutral' : scaleLabel;
      const share = percent('effect', index);
      const barSize = livePage ? `--effect-share:${share || 0}%` : `height:${(share || 0) * 1.5}px`;
      const labelMarkup = `<span class="effect-label">${label}</span>`;
      return `<button type="button" class="effect-column" data-choice="effect" data-value="${index}" aria-pressed="${state.selections.effect === index}" aria-label="${label}: ${percentText(share)}. Als eigene Erfahrung auswählen">
        <span class="bar-area"><strong>${percentText(share)}</strong><span class="effect-bar effect-${index}" style="${barSize}"></span></span>
        ${livePage ? `<span class="doctor-effect-caption">${labelMarkup}<small class="doctor-effect-selected" aria-hidden="true">Deine Auswahl</small></span>` : labelMarkup}
      </button>`;
    });
    return `<section class="card"><div class="chart-heading"><div><h3>Genesungsfortschritt</h3></div><span>${communityNote('effect')}</span></div>
      <div class="effect-chart" role="group" aria-label="Genesungsfortschritt: Community und deine Auswahl">${choices.join('')}</div>${effectComparison()}</section>`;
  }
  function gamechangerRating() {
    const yes = percent('gamechanger', 0);
    const no = percent('gamechanger', 1);
    const choices = [yes, no].map((share, index) => {
      const label = index === 0 ? 'Ja' : 'Nein';
      const id = `doctor-gamechanger-share-${index}`;
      return `<div class="doctor-gamechanger-option">
        <button type="button" data-choice="gamechanger" data-value="${index}" aria-pressed="${state.selections.gamechanger === index}" aria-describedby="${id}">${label}</button>
        <strong id="${id}">${percentText(share)}</strong>
      </div>`;
    });
    const count = communityNote('gamechanger');
    return `<section class="card doctor-gamechanger-card">
      <div class="chart-heading"><div><h3>Gamechanger</h3></div><span>${count}</span></div>
      <div class="doctor-gamechanger-chart" role="group" aria-label="Gamechanger: Community und deine Auswahl">
        <svg viewBox="0 0 160 160" aria-hidden="true">
          <circle class="doctor-gamechanger-track" cx="80" cy="80" r="60"/>
          ${yes === null ? '' : `<circle class="doctor-gamechanger-yes" cx="80" cy="80" r="60" pathLength="100" stroke-dasharray="${yes} ${100 - yes}" transform="rotate(-90 80 80)"/>`}
          <text x="80" y="78">${percentText(yes)}</text>
          <text class="doctor-gamechanger-caption" x="80" y="98">Ja</text>
        </svg>
        ${choices.join('')}
      </div>
    </section>`;
  }
  function refreshExperienceRatings() {
    const effect = content.querySelector('.effect-chart')?.closest('.card');
    const gamechanger = content.querySelector('.doctor-gamechanger-card');
    if (!effect || (livePage && !gamechanger)) return false;

    // Keep the panel and answer buttons connected while updating their data.
    const updated = document.createElement('template');
    updated.innerHTML = communityRating() + (gamechanger ? gamechangerRating() : '');
    const refreshCard = (card, replacement, key) => {
      card.querySelector('.chart-heading .assessment-count').textContent = communityNote(key);
      if (livePage) card.dataset.guideAnswerCount = Number(question(key).total) || 0;
      replacement.querySelectorAll('[data-choice]').forEach(next => {
        const button = card.querySelector(`[data-choice="${next.dataset.choice}"][data-value="${next.dataset.value}"]`);
        button.setAttribute('aria-pressed', next.getAttribute('aria-pressed'));
        if (next.hasAttribute('aria-label')) button.setAttribute('aria-label', next.getAttribute('aria-label'));
      });
    };
    const nextEffect = updated.content.firstElementChild;
    refreshCard(effect, nextEffect, 'effect');
    const nextBars = nextEffect.querySelectorAll('.bar-area');
    effect.querySelectorAll('.bar-area').forEach((bar, index) => {
      const next = nextBars[index];
      bar.querySelector('strong').textContent = next.querySelector('strong').textContent;
      bar.querySelector('.effect-bar').setAttribute('style', next.querySelector('.effect-bar').getAttribute('style'));
    });
    const comparison = effect.querySelector('.score-comparison');
    if (comparison) {
      const next = nextEffect.querySelector('.score-comparison');
      next.querySelector('details').open = comparison.querySelector('details').open;
      comparison.replaceWith(next);
    }
    if (gamechanger) {
      const next = nextEffect.nextElementSibling;
      refreshCard(gamechanger, next, 'gamechanger');
      gamechanger.querySelector('svg').replaceWith(next.querySelector('svg'));
      next.querySelectorAll('.doctor-gamechanger-option strong').forEach(share => {
        gamechanger.querySelector(`#${share.id}`).textContent = share.textContent;
      });
    }
    updateOwnAnswerProgress();
    window.dispatchEvent(new CustomEvent('lcn-doctor-rendered', {detail:{data:state.data,id:doctorId,submission:isSubmission}}));
    return true;
  }
  function symptoms() {
    if (!state.data) return '<section class="card"><h3>Symptome</h3>' + dataStatus() + '</section>';
    if (isSubmission) return '<section class="card"><h3>Symptome</h3><p>Erfahrungen zu einzelnen Symptomen können nach der Freigabe des Profils ergänzt werden.</p></section>';
    return '<section class="card ux-symptom-help" data-doctor-symptom-help><h3><span class="doctor-symptom-contribution">Bei welchen Symptomen hat dir die behandelnde Person geholfen?</span><span class="doctor-symptom-reading" style="display:none">Symptome <span class="ux-heading-info"><button type="button" aria-label="Information zu Symptomen" aria-describedby="doctor-symptom-info">ⓘ</button><span id="doctor-symptom-info" role="tooltip">Klicke auf ein Symptom, bei dem dir die Behandlung geholfen hat. Erneutes Anklicken nimmt deine Auswahl zurück.</span></span></span></h3><p class="doctor-symptom-contribution">Klicke die Symptome an, bei denen dir die Behandlung geholfen hat. Erneutes Anklicken nimmt deine Stimme zurück.</p><div class="doctor-symptom-grid"><ol class="ux-symptom-ranking" data-symptom-ranking aria-label="Symptome nach hilfreichen Erfahrungen"></ol><div class="ux-symptom-picker" data-symptom-combobox><label for="doctor-symptom-search">Weiteres Symptom auswählen</label><div class="ux-symptom-input-wrap"><input id="doctor-symptom-search" type="text" role="combobox" data-symptom-search placeholder="Symptom auswählen oder eintippen …" autocomplete="off" aria-autocomplete="list" aria-expanded="false" aria-controls="doctor-symptom-picker"><button type="button" data-symptom-toggle aria-label="Symptomliste öffnen" aria-controls="doctor-symptom-picker" aria-expanded="false">⌄</button></div><div id="doctor-symptom-picker" role="listbox" aria-label="Weitere Symptome" data-symptom-picker hidden></div></div></div></section>';
  }
  let pendingCatalogTreatments=[],treatmentFeedback={};window.addEventListener('lcn-relation-feedback',event=>{treatmentFeedback=event.detail||{};if(state.treatmentSort==='feedback'&&document.getElementById('treatment-section'))refreshTreatmentControls();});
  window.addEventListener('lcn-pending-treatments',event=>{pendingCatalogTreatments=event.detail||[];if(document.getElementById('treatment-section'))refreshTreatmentControls();});
  mobileViewport.addEventListener('change', () => {
    if (livePage) refreshTreatmentControls(document.activeElement?.id);
  });
  function treatmentSection() {
    if (!state.data) return '<section class="card" id="treatment-section"><h3>Therapien</h3>'+dataStatus()+'</section>';
    const grouped=Object.fromEntries(Object.entries(state.data.treatments_grouped||{}).map(([category,entries])=>[category,[...entries]]));
    const existing=new Set(Object.values(grouped).flat().map(e=>Number(e.treat_id)));
    pendingCatalogTreatments.forEach(item=>{if(item.id&&existing.has(item.id))return;const category=item.category||'Kategorie unbekannt';(grouped[category]??=[]).push({...item.details,treat_id:item.id||-item.submission_id,behandlung:item.name,pending:true,pendingSubmission:item.submission_id,pendingOwn:item.own,feedbackKey:item.id?'d:'+Number(new URLSearchParams(location.search).get('id'))+':t:'+item.id:'s:'+item.submission_id,dummy_example:item.dummy_example,total_votes:item.details?.total_votes||0,provider_total:item.details?.provider_total??null});});
    const groups=Object.entries(grouped).sort((a,b)=>b[1].length-a[1].length);
    const all=[...new Map(groups.flatMap(([category,entries])=>entries.map(e=>{
      const example=state.community?.treatment_experiences?.[e.treat_id]||(includeDummy?e.dummy_example:null);
      if(!example)return [Number(e.treat_id),{...e,category,improvement_ratio:e.improvement_ratio??e.positive_ratio,positive_ratio:Number(e.improvement_ratio??e.positive_ratio??0)+Number(e.healing_ratio??0)}];
      const counts=[Number(e.contra||0)+example.worsening,Number(e.neutral||0)+example.unchanged,Number(e.pro||0)+example.improvement,Number(e.healing||0)+example.healing];
      const total=counts.reduce((sum,count)=>sum+count,0);
      const ratios=counts.map(count=>Math.round(count*1000/total)/10);
      return [Number(e.treat_id),{...e,category,total_votes:total,negative_ratio:ratios[0],neutral_ratio:ratios[1],improvement_ratio:ratios[2],positive_ratio:(counts[2]+counts[3])*100/total,healing_ratio:ratios[3]}];
    }))).values()];
    if(!all.length)return '<section class="card" id="treatment-section"><h3>Therapien</h3><p>Noch keine Therapien zugeordnet.</p></section>';
    const editorialData=state.data.analysis?.editorial;
    const editorialIds=(editorialData?.matches||[]).flatMap(e=>e.treat_ids);
    const editorial=all.filter(e=>editorialIds.includes(Number(e.treat_id)));
    const catalog=state.data.analysis?.catalog;
    const category=state.treatmentCategory;
    let rows=category==='@editorial'?editorial:category&&category!=='*'?all.filter(e=>e.category===category):all;
    const normalized=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('de').replaceAll('ß','ss');
    rows=rows.filter(e=>(state.treatmentFilterCategories===null||state.treatmentFilterCategories.includes(e.category)) && normalized(e.behandlung+' '+e.category+' '+(e.unterkategorie||'')).includes(normalized(state.treatmentQuery.trim())) && (!state.treatmentOnlyRated||Number(e.total_votes)>0) && ((state.treatmentPositiveMin===0&&state.treatmentHealingMin===0&&state.treatmentNegativeMax===100)||(Number(e.total_votes)>0&&Number(e.improvement_ratio)>=state.treatmentPositiveMin&&Number(e.healing_ratio||0)>=state.treatmentHealingMin&&Number(e.negative_ratio)<=state.treatmentNegativeMax)));
    rows=[...rows].sort((a,b)=>category==='@editorial'?editorialIds.indexOf(Number(a.treat_id))-editorialIds.indexOf(Number(b.treat_id)):Number(b.provider_total??b.provider_count)-Number(a.provider_total??a.provider_count)||a.behandlung.localeCompare(b.behandlung,'de'));
    if(state.treatmentSort){
      const value=e=>({name:e.behandlung,category:categoryLabel(e.category),experience:Number(e.improvement_ratio)||0,healing:Number(e.healing_ratio)||0,feedback:(()=>{const f=treatmentFeedback[e.feedbackKey||'d:'+Number(new URLSearchParams(location.search).get('id'))+':t:'+e.treat_id];return (f?.confirm||0)-(f?.oppose||0);})(),negative:Number(e.negative_ratio)||0,votes:Number(e.total_votes)||0,providers:Number(e.provider_total??e.provider_count)||0,editorial:editorialIds.includes(Number(e.treat_id))?1:0})[state.treatmentSort];
      rows.sort((a,b)=>{const x=value(a),y=value(b);const cmp=typeof x==='string'?x.localeCompare(y,'de'):x-y;return cmp*(state.treatmentSortDirection==='asc'?1:-1)||a.behandlung.localeCompare(b.behandlung,'de');});
    }
    const link=e=>{const name=e.treat_id>0?'<a '+(e.pending?'data-catalog-feedback-key="'+escape(e.feedbackKey)+'" ':'')+'href="therapie_detail.php?treatment_id='+Number(e.treat_id)+'&source=priority">'+escape(e.behandlung)+'</a>':'<span data-catalog-feedback-key="'+escape(e.feedbackKey)+'">'+escape(e.behandlung)+'</span>';return name+(e.pending?'<small class="catalog-inline-pending">Prüfung ausstehend</small>':'');};
    const ratingValue=(e,key)=>Number(e.total_votes)>0?Number(e[key]||0).toLocaleString('de-DE',{maximumFractionDigits:0})+' %':'—';
    const cardRatings=e=>'<div class="treatment-card-ratings" role="group" aria-label="Therapieerfahrungen">'+[['Verschlechterung','negative_ratio','negative'],['Neutral','neutral_ratio','neutral'],['Verbesserung','improvement_ratio','improvement'],['Heilung','healing_ratio','healing']].map(([label,key,tone])=>'<div class="treatment-card-rating treatment-card-rating-'+tone+'"><strong>'+ratingValue(e,key)+'</strong><span>'+label.replace('Verbesserung','Verbes&shy;serung').replace('Verschlechterung','Verschlech&shy;terung')+'</span></div>').join('')+'</div><small class="treatment-card-rating-total">'+(Number(e.total_votes)>0?Number(e.total_votes)+' Bewertungen':'Noch keine Bewertungen')+'</small>';
    const meta=e=>e.pending&&e.provider_total==null?'':Number(e.provider_total??e.provider_count??0)+' Behandler:innen';
    const card=(key,label,count)=>'<button type="button" class="treatment-category-card" data-treatment-category="'+escape(key)+'"><span>'+escape(label)+'</span><strong>'+count+'</strong><span>Therapien →</span></button>';
    const filterToggle = livePage ? '<button type="button" id="treatment-filter-toggle" aria-controls="treatment-controls" aria-expanded="'+treatmentFiltersOpen+'">'+
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true" focusable="false">'+
      '<path d="M3 8h10m6 0h2M3 16h2m6 0h10"/><circle cx="16" cy="8" r="3"/><circle cx="8" cy="16" r="3"/></svg>Filter</button>' : '';
    const sortOptions = [
      ['name:asc','Name A–Z'], ['name:desc','Name Z–A'], ['experience:desc','Verbesserung ↓'],
      ['healing:desc','Heilung ↓'], ['feedback:desc','Rückmeldungen ↓'], ['negative:desc','Negative Erfahrungen ↓'],
      ['votes:desc','Bewertungen ↓'], ['providers:desc','Behandler:innen ↓']
    ];
    const sortKey = state.treatmentSort || 'providers';
    const selectedSort = sortKey + ':' + state.treatmentSortDirection;
    const selectedSortLabel = sortOptions.find(([key]) => key === selectedSort)?.[1]
      ?? (sortOptions.find(([key]) => key.startsWith(sortKey + ':'))?.[1].replace(/ ↓$/, '') ?? 'Kategorie')
        + (state.treatmentSortDirection === 'asc' ? ' ↑' : ' ↓');
    const selectedCategories = state.treatmentFilterCategories?.length ?? groups.length;
    const categorySelection = selectedCategories === groups.length ? 'Alle'
      : selectedCategories === 0 ? 'Keine' : selectedCategories + ' ausgewählt';
    const ratingFilters = [
      ['positive','Verbesserung mindestens',state.treatmentPositiveMin],
      ['healing','Heilung mindestens',state.treatmentHealingMin],
      ['negative','Negative Erfahrungen höchstens',state.treatmentNegativeMax]
    ];
    const filterControls = `<div class="treatment-controls" id="treatment-controls">
      <div class="treatment-search-controls">
        <div>
          <span class="treatment-filter-label" id="treatment-sort-label">Sortieren nach</span>
          <details class="treatment-filter-dropdown" name="treatment-filters">
            <summary id="treatment-sort-trigger" aria-labelledby="treatment-sort-label treatment-sort-value"><span id="treatment-sort-value">${selectedSortLabel}</span></summary>
            <div class="treatment-filter-options treatment-sort-options">
              ${sortOptions.map(([key,label])=>`<button type="button" data-treatment-sort-option="${key}" aria-pressed="${selectedSort===key}">${label}</button>`).join('')}
            </div>
          </details>
        </div>
        <label>Therapie suchen<input type="search" id="treatment-query" value="${escape(state.treatmentQuery)}" placeholder="Name oder Kategorie"></label>
        <div>
          <span class="treatment-filter-label" id="treatment-category-label">Kategorien</span>
          <details class="treatment-filter-dropdown" id="treatment-category-filter" name="treatment-filters">
            <summary aria-labelledby="treatment-category-label treatment-category-value"><span id="treatment-category-value">${categorySelection}</span></summary>
            <div class="treatment-filter-options treatment-category-options">
              <button type="button" id="treatment-category-all" data-treatment-filter-all="1">Alle</button>
              <button type="button" id="treatment-category-none" data-treatment-filter-none="1">Keine</button>
              ${groups.map(([name],index)=>`<label><input type="checkbox" id="treatment-category-${index}" data-treatment-filter-category="${escape(name)}"${state.treatmentFilterCategories===null||state.treatmentFilterCategories.includes(name)?' checked':''}> ${escape(categoryLabel(name))}</label>`).join('')}
            </div>
          </details>
        </div>
        <label class="treatment-rated-toggle"><input type="checkbox" id="treatment-only-rated"${state.treatmentOnlyRated?' checked':''}> <span>Nur Therapien mit Bewertung</span></label>
      </div>
      <div class="treatment-rating-controls">
        ${ratingFilters.map(([key,label,value])=>`<div>
          <label for="treatment-${key}-range">${label}</label>
          <div class="treatment-range-row">
            <input id="treatment-${key}-range" data-treatment-rating="${key}" type="range" min="0" max="100" value="${value}">
            <input aria-label="${label} in Prozent" id="treatment-${key}-number" data-treatment-rating="${key}" type="number" min="0" max="100" value="${value}"><span>%</span>
          </div>
        </div>`).join('')}
        <button type="button" id="treatment-reset-filters">Zurücksetzen</button>
      </div>
      <div class="treatment-filter-footer"></div>
    </div>`;
    const resultCount='<p class="treatment-result-count" role="status"'+(rows.length===all.length&&!category?' data-full-count':'')+'>'+rows.length+' von '+all.length+' Therapien'+(category&&category!=='*'?' in der gewählten Auswahl':'')+'</p>';
    const categories = groups.filter(([name]) => name.trim() && !['Ohne Kategorie', 'Kategorie unbekannt'].includes(name));
    const defaultView = all.length < 6 ? 'cards' : all.length > 12 && categories.length ? 'categories' : 'list';
    const preferredView = state.treatmentView ?? defaultView;
    const treatmentView = preferredView === 'categories' && !categories.length ? 'list' : preferredView;
    const viewSwitch = '<div class="treatment-view-switch" role="group" aria-label="Therapieansicht">'+[['categories','Kategorien'],['list',isAdmin?'Tabelle':'Liste'],['cards','Kacheln']].filter(([key])=>key!=='categories'||categories.length).map(([key,label])=>'<button type="button" data-treatment-view="'+key+'" aria-pressed="'+(treatmentView===key)+'">'+label+'</button>').join('')+'</div>';
    const filterLayout = livePage ? '<div class="treatment-filter-layout">'+viewSwitch+filterToggle+filterControls+resultCount+'</div>' : viewSwitch+filterControls+resultCount;
    const recommendationLabel = isAdmin ? 'Therapien aus der Community-Empfehlung' : 'Top-Therapien';
    const separateTable = livePage && mobileViewport.matches && (treatmentView === 'list' || (treatmentView === 'categories' && !!category));
    let drilldown = '';
    let body='';
    if(treatmentView==='categories'&&!category){
      body='<div class="treatment-categories">'+groups.map(([name])=>[name,rows.filter(e=>e.category===name)]).filter(([,entries])=>entries.length).map(([name,entries])=>card(name,categoryLabel(name),entries.length)).join('')+'</div>';
    }else{
      if (!livePage || (category && category !== '*')) {
        const label=category==='@editorial'?(isAdmin?'Community-Empfehlung für Therapien':recommendationLabel):category&&category!=='*'?categoryLabel(category):'Alle Therapien';
        drilldown='<div class="treatment-drilldown"><strong>'+escape(label)+' · '+(category==='@editorial'?editorialData.matched_count+' '+recommendationLabel+', '+rows.length+' Einträge':rows.length+' Therapien')+'</strong>'+(categories.length?'<button type="button" id="treatment-back">Alle Kategorien</button>':category?'<button type="button" id="treatment-back">Alle Therapien</button>':'')+'</div>';
      }
      if (!separateTable) body = drilldown;
      if(!rows.length)body+='<p>Noch keine passenden Therapien zugeordnet.</p>';
      else if(treatmentView==='cards')body+='<div class="treatment-categories treatment-rating-cards">'+rows.map(e=>'<article class="treatment-result-card"><h4>'+link(e)+'</h4><p>'+escape(categoryLabel(e.category))+'</p><small>'+meta(e)+'</small>'+cardRatings(e)+'</article>').join('')+'</div>';
      else {
        const header=(label,key)=>'<th '+(key==='feedback'?'data-catalog-report-heading ':'')+'scope="col" aria-sort="'+(state.treatmentSort===key?(state.treatmentSortDirection==='asc'?'ascending':'descending'):'none')+'"><button type="button" class="doctor-detail-treatment-table-sort" data-treatment-sort="'+key+'">'+label+'</button></th>';
        if (separateTable) {
          const tableRows = rows.map((entry, index) =>
            '<tr><td>'+(index + 1)+'</td><td>'+link(entry)+'</td><td class="catalog-report-column" data-catalog-report-cell></td></tr>'
          ).join('');
          body = '<table class="doctor-treatment-list" aria-label="Therapien"><thead><tr>'+
            '<th scope="col" aria-label="Nummer">#</th>'+header('Therapie','name')+
            header('Rückmeldung','feedback')+'</tr></thead><tbody>'+tableRows+'</tbody></table>';
        } else {
          const providers=e=>'<span class="doctor-detail-treatment-provider-badge">'+(Number(e.provider_total??e.provider_count)||'—')+'</span>';
          body+='<p class="treatment-rating-note">Behandler:innen gesamt zählt den gesamten Katalog. Ein Strich bedeutet, dass für diese Kategorie noch keine Bewertung vorliegt.</p><div class="treatment-experience-legend"><span><i class="effect-0"></i>Verschlechterung</span><span><i class="effect-1"></i>Neutral</span><span><i class="effect-2"></i>Verbesserung</span><span><i class="effect-3"></i>Heilung</span></div><div class="doctor-detail-treatment-table-wrap"><table class="doctor-detail-treatment-table doctor-detail-treatment-table-detailed"><caption class="sr-only">Therapien mit Erfahrungen, Bewertungen und Behandler:innen</caption><thead><tr><th scope="col" aria-label="Rang">#</th>'+header('Therapie','name')+header('Kategorie','category')+header('<span class="table-heading-label">Negative<br>Er&shy;fah&shy;run&shy;gen</span>','negative')+header('Ver&shy;bes&shy;se&shy;rung','experience')+header('Hei&shy;lung','healing')+header('<span class="table-heading-label">Be&shy;wer&shy;tun&shy;gen<small>Anzahl</small></span>','votes')+header('<span class="table-heading-label">Be&shy;hand&shy;ler:innen<br>gesamt</span>','providers')+header('Rück&shy;mel&shy;dun&shy;gen','feedback')+'</tr></thead><tbody>'+rows.map((e,i)=>'<tr><td><span class="doctor-detail-treatment-rank-badge">#'+(i+1)+'</span></td><td>'+link(e)+'</td><td><span class="doctor-detail-treatment-category-inline">'+escape(categoryLabel(e.category)).replaceAll('Nahrungsergänzungsmittel','Nahrungs&shy;er&shy;gän&shy;zungs&shy;mit&shy;tel').replaceAll('Selbstmanagement','Selbst&shy;management')+'</span></td><td><span class="catalog-rating-number catalog-rating-negative">'+ratingValue(e,'negative_ratio')+'</span></td><td><span class="catalog-rating-number">'+ratingValue(e,'improvement_ratio')+'</span></td><td><span class="catalog-rating-number">'+ratingValue(e,'healing_ratio')+'</span></td><td><span class="doctor-detail-treatment-vote-total">'+Number(e.total_votes||0)+'</span></td><td>'+providers(e)+'</td></tr>').join('')+'</tbody></table><table class="doctor-detail-treatment-compact-table"><caption class="sr-only">Kompakte Therapieliste</caption><thead><tr><th scope="col">#</th>'+header('Therapie','name')+header('<span class="table-heading-label">Negative<br>Er&shy;fah&shy;run&shy;gen</span>','negative')+header('Ver&shy;bes&shy;se&shy;rung','experience')+header('Hei&shy;lung','healing')+header('Behandler:innen','providers')+header('Rück&shy;mel&shy;dun&shy;gen','feedback')+'</tr></thead><tbody>'+rows.map((e,i)=>'<tr><td>'+(i+1)+'</td><td>'+link(e)+'</td><td><span class="catalog-rating-negative">'+ratingValue(e,'negative_ratio')+'</span></td><td>'+ratingValue(e,'improvement_ratio')+'</td><td>'+ratingValue(e,'healing_ratio')+'</td><td>'+providers(e)+'</td></tr>').join('')+'</tbody></table></div>';
        }
      }
    }
    const diagnostics=all.filter(e=>e.category==='Diagnostik').length;
    const medicines=all.filter(e=>e.category==='Arzneimittel').length;
    const knownGroups=groups.filter(([name])=>name!=='Ohne Kategorie'&&name!=='Diagnostik');
    const specializations=labels(state.data.research?.specializations);
    const percentile=all.length<=5?'Wenige dokumentierte Einträge':catalog?.top_percent!=null?'Top '+catalog.top_percent+' %':'Noch kein Vergleich verfügbar';
    const preview=(editorialData?.matches||[]).slice(0,3).map(topic=>'<li><button type="button" data-treatment-category="@editorial">'+escape(topic.label)+'</button></li>').join('');
    const recommendationHeading = 'Abdeckung der Community-Empfehlung für Therapien';
    const summary=isAdmin?'<div class="treatment-profile-summary"><div><span>Umfang im Vergleich</span><strong class="'+(all.length>5&&catalog?.top_percent!=null?'score-percentile score-percentile-level-'+(catalog.top_percent<=20?4:catalog.top_percent<=40?3:catalog.top_percent<=60?2:catalog.top_percent<=80?1:0):'')+'">'+percentile+'</strong><dl class="profile-average"><div><dt>Diese Praxis</dt><dd>'+all.length+' Einträge</dd></div><div><dt>Vergleichsgruppe</dt><dd>'+(catalog?catalog.doctor_count:'–')+' Behandler:innen</dd></div></dl><small>'+(all.length<=5?'Bis einschließlich fünf Einträge: keine Prozent-Einstufung.':catalog?.top_percent!=null?catalog.at_least_count+' von '+catalog.doctor_count+' Profilen haben mindestens '+all.length+' Einträge.':'')+' Verglichen werden alle Katalogprofile mit mehr als fünf Einträgen. </small></div><div><span>Häufigste Kategorien</span><strong>'+categories.length+' Kategorien</strong><ul class="profile-summary-list">'+categories.slice(0,3).map(([name,entries])=>'<li><button type="button" data-treatment-category="'+escape(name)+'">'+escape(categoryLabel(name))+' <b>'+entries.length+'</b></button></li>').join('')+'</ul>'+(categories.length?'<button type="button" class="profile-summary-more" data-treatment-view="categories">Alle Kategorien anzeigen →</button>':'')+'</div><div><div class="top-therapy-heading"><span>'+recommendationHeading+'</span><span class="top-therapy-help adaptation-heading-help"><button type="button" class="heading-help-trigger" aria-label="Was zeigt die Abdeckung der Community-Empfehlung?" aria-describedby="top-therapy-info"><span aria-hidden="true">ⓘ</span></button><span id="top-therapy-info" class="heading-help-info" role="tooltip">Die Abdeckung zeigt, wie viele Therapien aus der Community-Empfehlung dieser Praxis zugeordnet sind. Die Auswahl beruht auf häufigen Nennungen in der Community und in unserer Online-Recherche.</span></span></div><strong>'+(editorialData?editorialData.matched_count+' von '+editorialData.total+' '+recommendationLabel:'Noch nicht abgeglichen')+'</strong><ul class="profile-summary-list editorial-preview">'+preview+'</ul>'+(editorialData?'<button type="button" class="profile-summary-more" data-treatment-category="@editorial">Alle '+editorialData.matched_count+' '+recommendationLabel+' anzeigen →</button>':'')+'</div></div>':'';
    const editorialNotes=editorialData?.partial?.length?'<details class="treatment-match-notes"><summary>'+editorialData.partial.length+' nur teilweise passende Zuordnungen</summary><p>Diese zählen nicht als bestätigter Treffer der redaktionellen Auswahl:</p><ul>'+editorialData.partial.map(e=>'<li>'+escape(e.label)+'</li>').join('')+'</ul><p>Zum Beispiel belegt allgemeine Physiotherapie keine PEM-Anpassung; einzelne Komponenten belegen keine vollständige Kombination.</p></details>':'';
    const controls = '<h3 tabindex="-1">Therapien <span class="total-count">'+all.length+'</span></h3><p>Das recherchierte Therapieprofil von '+escape(state.data.item.dr_display_name)+'.</p>'+(isAdmin?summary+'<p class="treatment-specializations"><strong>Erfasste Spezialisierungen:</strong> '+(escape(specializations)||'<span class="overview-missing">Noch keine Angabe</span>')+'</p><p class="field-note">Der Vergleich beschreibt dokumentierte Einträge, nicht Qualität oder Wirksamkeit. Die Vergleichsgruppe wächst mit weiteren Katalogprofilen mit mehr als fünf Einträgen. Die Community-Empfehlung für Therapien dient zur Orientierung.</p>':'')+editorialNotes+filterLayout;
    const results = '<div id="treatment-results" tabindex="-1" aria-label="Therapien und Kategorien"';
    if (separateTable) {
      return '<div class="treatment-list-layout"><section class="card" id="treatment-section">'+
        controls+drilldown+'</section>'+results+' class="card treatment-list-card">'+body+'</div></div>';
    }
    return '<section class="card" id="treatment-section">'+controls+results+'>'+body+'</div></section>';

  }
  function appointmentAnswerCount() {
    let total = 0;
    for (const row of [0, 1]) {
      for (const column of [0, 1, 2]) {
        total += Number(question('appointment-' + row + '-' + column).total) || 0;
      }
    }
    return total;
  }
  function appointmentCountNote(total = appointmentAnswerCount()) {
    if(!state.community)return communityNote('appointment-0-0');
    return total === 0 ? '0 Angaben' : total + (total === 1 ? ' Einzelangabe' : ' Einzelangaben');
  }
  function alignCommunityCounters() {
    content.querySelectorAll('.appointment-variant').forEach(card=>{const note=document.createElement('p');note.className='community-label';note.textContent=appointmentCountNote();note.title='Summe über sechs Terminfragen; eine Person kann mehrere Angaben machen.';card.append(note);});
    content.querySelectorAll('.card').forEach(card=>{
      if (livePage && state.community) {
        const key = card.querySelector('[data-answer-scale]')?.dataset.answerScale ?? card.querySelector('[data-choice]')?.dataset.choice;
        if (card.matches('.appointment-variant')) card.dataset.guideAnswerCount = appointmentAnswerCount();
        else if (key) card.dataset.guideAnswerCount = Number(question(key).total) || 0;
      }
      const note=card.querySelector('.community-label')||card.querySelector('.chart-heading > span'),heading=card.querySelector('.cost-heading, .chart-heading, .block-heading');
      if(!note||!heading)return;
      let row=heading;
      if(!heading.matches('.cost-heading, .chart-heading')){row=document.createElement('div');heading.before(row);row.append(heading);}
      row.classList.add('assessment-header');note.classList.add('assessment-count');
      const meta=document.createElement('div');meta.className='assessment-meta';meta.append(note);
      const country=row.querySelector('.cost-country');if(country)meta.append(country);row.append(meta);
    });
  }
  function ratingComparison(key,minimum,unit,reference,label = 'Vergleich mit anderen Behandler:innen') {
    if (!isAdmin) return '';
    const summarize=options=>{
      const total=options.reduce((sum,o)=>sum+Number(o.count||0),0);
      return {total,mean:total?options.reduce((sum,o,i)=>sum+Number(o.count||0)*(i+1),0)/total:null};
    };
    const own=summarize(question(key).options||[]);
    const values=(state.community?.comparison_profiles||[]).flatMap(profile=>{
      const data=summarize(profile.questions[key]?.options||[]);
      return data.total>=minimum?[data.mean]:[];
    });
    const average=values.length?values.reduce((sum,value)=>sum+value,0)/values.length:null;
    const eligible=own.total>=minimum;
    const difference=eligible&&average!=null?own.mean-average:null;
    const top=difference==null?null:Math.max(1,Math.ceil(100*values.filter(value=>value>=own.mean-1e-9).length/values.length));
    const format=value=>value.toLocaleString('de-DE',{maximumFractionDigits:2});
    return '<div class="score-comparison"><span class="score-comparison-label">'+label+'</span><div class="score-comparison-highlights"><strong>'+(difference==null?'Keine Einordnung möglich':Math.abs(difference)<.005?'Im Durchschnitt':format(Math.abs(difference))+' Punkte '+(difference>0?'über':'unter')+' dem Durchschnitt')+'</strong>'+(top==null?'':'<strong class="score-percentile score-percentile-level-'+(top<=20?4:top<=40?3:top<=60?2:top<=80?1:0)+'">Top '+top+' %</strong>')+'</div><div class="comparison-values">'+(own.mean==null?'Noch keine Angaben.':'<span>Dieser Behandler:</span><strong>'+format(own.mean)+' / '+unit+'</strong>')+(average==null?'':'<span>Durchschnitt:</span><strong>'+format(average)+' / '+unit+'</strong>')+'</div><details class="comparison-basis"><summary>Verglichen mit '+values.length+' anderen Behandler:innen.</summary><p>'+reference+' Jedie behandelnde Person zählt im Vergleich gleich.'+(!eligible&&minimum>1?' Für diesen Behandler:innen sind dafür noch zu wenige Bewertungen vorhanden.':'')+'</p></details></div>';
  }
  function effectComparison() {
    return ratingComparison('effect',10,4,'Vergleich: Behandler:innen mit mindestens zehn Angaben zum Genesungsfortschritt.','Genesungsfortschritt im Vergleich');
  }
  function totalComparisonValues() {
    const ownLocation=savedLocation();
    return (state.community?.comparison_profiles||[]).flatMap(profile=>{
      if(Number(profile.id)===doctorId)return [];
      let distance=null;
      if(ownLocation&&profile.lat!=null&&profile.lng!=null){
        const rad=v=>v*Math.PI/180,a=Math.sin(rad(profile.lat-ownLocation.lat)/2)**2+Math.cos(rad(ownLocation.lat))*Math.cos(rad(profile.lat))*Math.sin(rad(profile.lng-ownLocation.lng)/2)**2;
        distance=6371*2*Math.atan2(Math.sqrt(a),Math.sqrt(Math.max(0,1-a)));
      }
      const candidate=window.lcnDashboardScore({...profile,comparisonProfiles:state.community?.comparison_profiles,costKey:'costs-'+costContext(),distance});
      if(candidate.dataCoverage<70||!candidate.coverage)return [];
      return [100*candidate.earned/candidate.coverage];
    });
  }
  function dashboardCalculation() {
    const groups=Object.entries(state.data?.treatments_grouped||{}),editorial=state.data?.analysis?.editorial;
    const result=window.lcnDashboardScore({id:doctorId,comparisonProfiles:state.community?.comparison_profiles,questions:state.community?.questions,costKey:'costs-'+costContext(),distance:distanceKm(),onlineFirst:onlineAppointments().complete,researchedOnlineComplete:researchedRemoteAccess().complete,researchedRemoteFirst:researchedRemoteAccess().first,researchedRemoteFollow:researchedRemoteAccess().follow,treatmentCount:new Set(groups.flatMap(([,items])=>items.map(t=>t.treat_id))).size,categoryCount:groups.filter(([name,items])=>items.length&&name!=='Ohne Kategorie').length,editorialCount:editorial?.matched_count,editorialTotal:editorial?.total});
    return result;
  }
  function scoreDataStatus() {
    if(state.communityError)return '<section class="card" role="status"><p>Die Auswertung konnte nicht geladen werden.</p><button type="button" id="retry-data">Erneut versuchen</button></section>';
    if(state.loading||communityLoading||!state.community)return '<section class="card score-loading" role="status" aria-busy="true"><span class="score-loading-bar" aria-hidden="true"></span><p>Auswertung wird geladen …</p></section>';
    return '';
  }
  function scoreMissingText(row) {
    return row?.relativeOffer?(row.rawValue==null?'Keine Therapieeinträge':'Keine Vergleichsdaten'):row?.label==='Persönliche Anreise'?'Standort oder Praxiskoordinaten fehlen':row?.answerCount>0?'Weniger als zehn Angaben ('+row.answerCount+' von 10)':'0 Angaben';
  }
  function dashboardScore(overview = false) {
    const status=scoreDataStatus();
    if(status)return status;
    const result=dashboardCalculation();
    const number=n=>n.toLocaleString('de-DE',{maximumFractionDigits:1});
    const order=['Termin-Anpassung','Ersttermin aus der Ferne','Folgetermin aus der Ferne','Persönliche Anreise','Eigene Behandlungskosten','Wartezeit auf Ersttermin','Wartezeit auf Folgetermine','Genesungsfortschritt','Anzahl Therapien','Vielfalt der Kategorien'];
    const rows=[...result.rows].sort((a,b)=>order.indexOf(a.label)-order.indexOf(b.label)).map(row=>'<tr class="'+(row.value==null?'is-excluded':'is-included')+'"><th scope="row">'+escape(row.label)+'</th><td>'+(row.value==null?'Nicht aufgenommen<small>'+escape(scoreMissingText(row))+'</small>':'Aufgenommen')+'</td><td>'+number(row.weight)+'</td><td>'+(row.value==null?'—':number(row.value*row.weight))+'</td></tr>').join('');
    return '<section class="card dashboard-score doctor-relative-summary">'+window.lcnDoctorRelativeScore.render(result,totalComparisonValues())+(overview?'':'<details><summary>Gewichtung und Teilwerte</summary><div class="score-explanation"><p><strong>Bis zu 100 Punkte: Belastung 30 · Zugang 30 · Erfahrungen und Angebot 40</strong></p><p>Für den Vergleich mit anderen Behandler:innen brauchen wir genügend Daten: Mindestens sieben der neun Bereiche müssen berechnet werden können. Therapieanzahl und Kategorienvielfalt bilden dabei zusammen einen Bereich. Teilwerte ohne ausreichende Angaben lassen wir weg. Damit die Ergebnisse trotzdem vergleichbar bleiben, rechnen wir die erreichten Punkte auf eine gemeinsame Skala von 0 bis 100 um.</p><p>Das Gewicht zeigt den maximalen Beitrag eines Teilwerts. Der Beitrag zeigt die tatsächlich erreichten Punkte. Wie ein einzelner Teilwert berechnet wird, erfährst du unter „Wie wird der Wert ermittelt?“.</p></div><div class="doctor-score-scroll" role="region" aria-label="Gewichtung und Teilwerte" tabindex="0"><table class="doctor-score-table"><thead><tr><th scope="col">Teilwert</th><th scope="col">Berücksichtigung</th><th scope="col">Gewicht</th><th scope="col">Beitrag</th></tr></thead><tbody>'+rows+'</tbody><tfoot><tr><th scope="row">Gesamtwert</th><td>'+result.availableFieldCount+' von '+result.fieldCount+' Bereichen</td><td>'+number(result.coverage)+'</td><td>'+(result.coverage?number(result.earned):'—')+'</td></tr></tfoot></table></div></details>')+'</section>';
  }
  function dashboard() {
    const status=scoreDataStatus();
    if(status)return status;
    const result=dashboardCalculation();
    const number=n=>n.toLocaleString('de-DE',{maximumFractionDigits:1});
    const dataRequirement=count=>'Der Teilwert wird ab 10 auswertbaren Antworten berechnet. '+(count===1?'Bisher liegt 1 Antwort von 10 vor.':'Bisher liegen '+count+' von 10 Antworten vor.');
    const missingNotice=row=>row?.value==null&&row?.answerCount!=null?'<p class="therapy-data-requirement" role="status">'+dataRequirement(row.answerCount)+'</p>':'';
    const points=row=>missingNotice(row)+'<div class="dashboard-points"><strong>'+(row?.value==null?'Noch nicht auswertbar':number(row.value*row.weight)+' <small>/ '+row.weight+' Punkte</small>')+'</strong></div>';
    const scoreRow=label=>result.rows.find(row=>row.label===label);
    const weightedRule='Für jede Antwort berechnen wir einen gewichteten Beitrag: Dazu multiplizieren wir den Stufenwert der Antwort mit dem prozentualen Anteil dieser Antwort. Die Summe aller Beiträge ergibt den Teilwert. Der Teilwert wird ab 10 auswertbaren Antworten berechnet.';
    const calculationHelp=text=>'<details class="doctor-calculation-help"><summary>Wie wird der Wert ermittelt?</summary><div class="doctor-calculation-box"><p>'+escape(text).replace(/ ([123])\. /g,'</p><p><strong>Fall $1:</strong> ')+'</p></div></details>';
    const dist=(key,labels,row)=>'<div class="therapy-dashboard-distribution"><div class="therapy-distribution-heading"><span>Antwort</span><span>Anteil der Antworten</span><span>Stufenwert</span><span>Gewichteter<br>Beitrag</span></div>'+labels.map((label,i)=>'<div class="therapy-distribution-row"><span>'+escape(label)+'</span><div class="therapy-distribution-share"><strong>'+percentText(percent(key,i))+'</strong><div class="dashboard-track"><span style="width:'+(percent(key,i)||0)+'%"></span></div></div><span class="therapy-stage-maximum">'+number(row.scalePoints[i])+'</span><span class="therapy-stage-contribution">'+(row.value==null?'–':number(row.scalePoints[i]*percent(key,i)/100))+'</span></div>').join('')+'</div>';
    const costGraphic=(key,labels,row)=>'<div class="doctor-cost-scroll" role="region" aria-label="Behandlungskosten: Anteile, Stufenwerte und gewichtete Beiträge" tabindex="0"><table class="doctor-cost-horizontal"><thead><tr><th scope="col">Kostenstufe</th>'+labels.map(label=>'<th scope="col">'+escape(label)+'</th>').join('')+'</tr></thead><tbody><tr class="doctor-cost-chart"><th scope="row">Anteil der Antworten</th>'+labels.map((_,i)=>'<td><div class="doctor-cost-bar-area"><span style="height:'+(percent(key,i)||0)+'%"><strong>'+percentText(percent(key,i))+'</strong></span></div></td>').join('')+'</tr><tr><th scope="row">Stufenwert</th>'+labels.map((_,i)=>'<td>'+number(row.scalePoints[i])+'</td>').join('')+'</tr><tr><th scope="row">Gewichteter Beitrag</th>'+labels.map((_,i)=>'<td><strong>'+(row.value==null?'–':number(row.scalePoints[i]*percent(key,i)/100))+'</strong></td>').join('')+'</tr></tbody></table></div>';
    const effectGraphic=row=>{
      const labels=scales.effect;
      const bars=labels.map((label,i)=>'<div class="doctor-effect-bar-area"><span class="doctor-effect-bar effect-'+i+'" style="height:'+(percent('effect',i)||0)+'%"><strong>'+percentText(percent('effect',i))+'</strong></span></div>').join('');
      const numbers=labels.map((_,i)=>'<span class="doctor-effect-number">'+number(row.scalePoints[i])+'</span>').join('');
      const contributions=labels.map((_,i)=>'<strong class="doctor-effect-number">'+(row.value==null?'–':number(row.scalePoints[i]*percent('effect',i)/100))+'</strong>').join('');
      return '<div class="doctor-effect-columns" role="group" aria-label="Genesungsfortschritt: Community-Anteile, Stufenwerte und gewichtete Beiträge">'+bars+'<span></span>'+labels.map(label=>'<span class="doctor-effect-label">'+escape(label)+'</span>').join('')+'<span></span>'+numbers+'<span class="doctor-effect-row-heading">Stufenwert</span>'+contributions+'<span class="doctor-effect-row-heading">Gewichteter<br>Beitrag</span></div>';
    };
    const dashboardHelp=(title,text)=>{const id='doctor-dashboard-help-'+(++helpSequence);return '<span class="ux-heading-info"><button type="button" aria-label="'+escape('Information zu '+title)+'" aria-describedby="'+id+'">ⓘ</button><p id="'+id+'" role="tooltip">'+escape(text)+'</p></span>';};
    const card=(title,key,labels,view,extra='')=>{
      const row=result.rows.find(row=>row.key===key);
      return '<section class="card dashboard-shared-card dashboard-card" data-dashboard-question="'+key+'"><div class="assessment-header"><h3><a class="doctor-dashboard-title-link" href="#'+view+'">'+title+'</a> '+dashboardHelp(title,'Die Übersicht zeigt die Verteilung der Community-Antworten. Über die Überschrift gelangst du zu den eigenen Angaben. Wie der Teilwert berechnet wird, erfährst du in der aufklappbaren Erklärung.')+'</h3><span class="assessment-count">'+communityNote(key)+'</span></div>'+points(row)+extra+(key==='effect'?effectGraphic(row):key.startsWith('costs-')?costGraphic(key,labels,row):dist(key,labels,row))+calculationHelp(row?.remoteOverride?'Sind Erst- und Folgetermin aus der Ferne möglich, erhält der gesamte Belastungsbereich 30 Punkte. Für diesen Teilwert gibt es deshalb die volle Punktzahl. Die Verteilung der Community-Antworten bleibt unverändert sichtbar.':weightedRule)+'</section>';
    };
    const costKey='costs-'+costContext();
    const costChoices='<div class="insurance-toggle dashboard-insurance" aria-label="Versicherungskontext">'+costSystem().options.map(([value,label])=>'<button type="button" data-insurance="'+value+'" aria-pressed="'+(state.insurance===value)+'">'+label+'</button>').join('')+'</div>';
    const appointmentRows=['Ersttermin aus der Ferne','Folgetermin aus der Ferne'].map(scoreRow);
    const appointmentAvailable=appointmentRows.filter(row=>row.value!=null);
    const appointmentPoints=appointmentAvailable.reduce((sum,row)=>sum+row.value*row.weight,0);
    const missingAppointments=appointmentRows.map((row,i)=>({row,label:i?'Folgetermin':'Ersttermin'})).filter(({row})=>row.value==null);
    const appointmentNotice=missingAppointments.length?'<div class="therapy-data-requirement doctor-appointment-requirement" role="status">'+missingAppointments.map(({row,label})=>'<p><strong>'+label+':</strong> '+dataRequirement(row.answerCount||0)+'</p>').join('')+'</div>':'';
    const appointmentScore=appointmentNotice+'<div class="dashboard-points"><strong>'+(appointmentAvailable.length?number(appointmentPoints)+' <small>/ 6 Punkte</small>':'Noch nicht auswertbar')+'</strong></div>';
    const appointments='<section class="card dashboard-shared-card dashboard-card doctor-dashboard-appointments" data-dashboard-question="appointments"><div class="assessment-header"><h3><a class="doctor-dashboard-title-link" href="#termin">Terminform</a></h3><span class="assessment-count">'+appointmentCountNote()+'</span></div>'+appointmentScore+'<div class="dashboard-appointments">'+['Ersttermin','Folgetermin'].map((type,r)=>{
      const row=scoreRow(r?'Folgetermin aus der Ferne':'Ersttermin aus der Ferne');
      if(row?.researchConfirmed)return '<section><div class="dashboard-appointment-heading"><h4>'+type+'</h4></div><p class="dashboard-research-note"><strong>Aus der Ferne möglich · Recherche bestätigt</strong></p><p>'+escape(r?researchedRemoteAccess().followMethod:researchedRemoteAccess().firstMethod)+'</p><p class="dashboard-score-reason">Redaktionell bestätigte Terminform. Community-Antworten werden dadurch nicht ersetzt.</p></section>';
      return '<section><div class="dashboard-appointment-heading"><h4>'+type+'</h4></div><div class="dashboard-term-distribution"><div class="dashboard-term-head"><span>Terminform</span><span>Nicht möglich · möglich</span></div>'+['Vor Ort','Telefon','Video'].map((label,c)=>{
        const q=question('appointment-'+r+'-'+c),yes=q.options[0]?.count||0,no=q.options[1]?.count||0,total=yes+no;
        const yesPercent=total?100*yes/total:null,noPercent=total?100*no/total:null;
        return '<div class="dashboard-term-row"><span>'+label+'</span><div class="dashboard-term-bar"><div class="dashboard-term-meter" role="img" aria-label="'+(total?percentText(noPercent)+' nicht möglich, '+percentText(yesPercent)+' möglich':'Keine Angaben')+'">'+(total?'<span class="term-no" style="width:'+noPercent+'%"></span><span class="term-yes" style="width:'+yesPercent+'%"></span>':'')+'</div><div class="dashboard-term-percent"><span>'+percentText(noPercent)+'</span><span>'+percentText(yesPercent)+'</span></div></div></div>';
      }).join('')+'</div></section>';
    }).join('')+'</div>'+calculationHelp('Für die Bewertung ist entscheidend, ob ein Remote-Termin möglich ist. Dafür berücksichtigen wir die Antworten zu Telefon- und Videoterminen beim Ersttermin und bei Folgeterminen. Für beide sind jeweils bis zu 3 Punkte möglich. Die Punkte berechnen wir, indem wir den Stufenwert 3 mit dem Anteil der positiven Antworten multiplizieren. Je Termin zählt der höhere Wert aus Telefon und Video. Der Teilwert wird ab 10 auswertbaren Antworten berechnet.')+'</section>';
    const groups=Object.entries(state.data?.treatments_grouped||{}),count=new Set(groups.flatMap(([,items])=>items.map(t=>t.treat_id))).size,editorial=state.data?.analysis?.editorial;
    const treatmentRows=['Anzahl Therapien','Vielfalt der Kategorien'].map(scoreRow);
    const treatmentEarned=treatmentRows.reduce((sum,row)=>sum+(row.value??0)*row.weight,0),treatmentAvailable=treatmentRows.reduce((sum,row)=>sum+(row.value==null?0:row.weight),0);
    const offerGraphic='<div class="doctor-offer-metrics">'+treatmentRows.map((row,i)=>{
      const raw=row.rawValue;
      const top=row.percentile==null?null:Math.max(1,Math.ceil(100*(1-row.percentile)));
      return '<section class="doctor-offer-metric"><div class="doctor-offer-metric-heading"><strong>'+['Therapieanzahl','Kategorienvielfalt'][i]+': '+(raw==null?'—':number(raw))+'</strong><span class="doctor-offer-rank">'+(top==null?'Noch nicht auswertbar':'Top '+top+' %')+'</span></div><div class="doctor-offer-track" role="img" aria-label="'+escape(row.label)+': '+(row.value==null?'noch nicht auswertbar':number(row.value*row.weight)+' von '+row.weight+' Punkten')+'"><span style="width:'+((row.value??0)*100)+'%"></span></div><div class="doctor-offer-points">'+(row.value==null?'Noch nicht auswertbar':number(row.value*row.weight)+' von '+row.weight+' Punkten')+'</div></section>';
    }).join('')+'</div>';
    const offerComparisonText=' '+treatmentRows.map((row,i)=>{
      const label=i?'die Kategorienvielfalt':'die Therapieanzahl';
      if(row.value==null)return 'Für '+label+' ist aktuell kein Vergleich möglich.';
      const others=row.comparisonCount-1;
      return 'Für '+label+(others===1?' wird aktuell ein anderer Behandler:innen':' werden aktuell '+number(others)+' andere Behandler:innen')+' mit Therapieeinträgen zum Vergleich herangezogen.';
    }).join(' ');
    const treatments='<section class="card dashboard-shared-card dashboard-card doctor-dashboard-offer"><div class="assessment-header"><h3><a class="doctor-dashboard-title-link" href="#therapien">Therapien</a></h3><span class="assessment-count">'+count+' Einträge</span></div><div class="dashboard-points"><strong>'+(treatmentAvailable?number(treatmentEarned)+' <small>/ 10 Punkte</small>':'Noch nicht auswertbar')+'</strong></div>'+offerGraphic+calculationHelp('Für die Bewertung vergleichen wir die Therapieanzahl und die Kategorienvielfalt der Therapien mit anderen Behandler:innen. Für die Therapieanzahl sind bis zu 7 Punkte möglich, für die Kategorienvielfalt bis zu 3 Punkte. Die oberen 10 % erhalten jeweils die volle Punktzahl, die unteren 10 % erhalten 0 Punkte. Dazwischen werden die Punkte linear nach der Platzierung vergeben. Gleiche Anzahlen erhalten gleich viele Punkte. Fehlen Therapieeinträge oder ausreichende Vergleichsdaten, werden die Teilwerte nicht bewertet und nicht in die Gesamtwertung einbezogen.'+offerComparisonText)+'</section>';

    const km=distanceKm(),travelRow=scoreRow('Persönliche Anreise');
    const travelLevels=[
      [0,'Keine Anreise','Erst- und Folgetermin online',18,'#176748'],
      [20,'Bis 20 km','Unter 30 Min.',17,'#9fd3b6'],
      [50,'20–50 km','30–60 Min.',10.8,'#cadca9'],
      [100,'50–100 km','Etwa 1–2 Std.',7.2,'#e5cf9b'],
      [300,'100–300 km','Mehrere Stunden',3.6,'#dfb09e'],
      [800,'300–800 km','Tagesreise',1.8,'#e5a5ad'],
      [Infinity,'Über 800 km','Tagesreise oder länger',0,'#bd4949']
    ];
    const travelLevel=result.remoteComplete?0:km===null?-1:travelLevels.findIndex((level,i)=>i>0&&km<=level[0]);
    const travelGraphic='<ol class="doctor-dashboard-travel-scale" aria-label="Anreisestufen und Punkte">'+travelLevels.map((level,i)=>'<li'+(i===travelLevel?' class="is-current" aria-current="true"':'')+'><i style="background:'+level[4]+'" aria-hidden="true"></i><strong>'+level[1]+'</strong><span>'+level[2]+'</span><b>'+number(travelRow.oneOffTravel&&i>0?18-(18-level[3])/2:level[3])+' P.</b></li>').join('')+'</ol>';
    const travel='<section class="card dashboard-shared-card dashboard-card doctor-dashboard-travel" data-dashboard-question="distance"><h3><a class="doctor-dashboard-title-link" href="#anreise">Persönliche Anreise</a></h3>'+points(travelRow)+'<p class="doctor-dashboard-travel-result">'+(result.remoteComplete?'Online-Behandlung (ortsunabhängig) · keine Anreise':km===null?(savedLocation()?'Für diese Praxis fehlen Koordinaten.':'Standort für die Entfernung ergänzen'):distanceText())+'</p>'+travelGraphic+'<p class="dashboard-score-reason">'+(result.remoteComplete?'Keine Anreise: 18 von 18 Anreisepunkten. Für den gesamten Belastungsbereich gelten volle 30 Punkte.':travelRow.oneOffTravel?'Einmalige Anreise zum Ersttermin angenommen · halber Entfernungsabzug. Markiert ist deine Entfernung als Luftlinie.':'Markiert ist deine Entfernung als Luftlinie. Die Zeitangaben dienen zur groben Orientierung.')+'</p>'+'<details class="doctor-calculation-help"><summary>Wie wird der Wert ermittelt?</summary><div class="doctor-calculation-box"><p>Für die Anreise unterscheiden wir mehrere Fälle. Dafür berücksichtigen wir, ob <u>Ersttermin</u> und <u>Folgetermine</u> aus der Ferne möglich sind:</p><ol class="dashboard-travel-cases"><li><strong>Ersttermin und Folgetermine aus der Ferne möglich.</strong><br>Es ist keine Anreise erforderlich. Für die persönliche Anreise werden alle 18 Punkte vergeben.</li><li><strong>Nur der Ersttermin vor Ort, Folgetermine aus der Ferne möglich.</strong><br>Wir nehmen eine einmalige Anreise an und halbieren deshalb den entfernungsabhängigen Abzug von den maximal 18 Punkten.</li><li><strong>Erst- und Folgetermin vor Ort bzw. noch keine ausreichenden Angaben zur Terminform.</strong><br>Wir berücksichtigen die Entfernung mit dem vollen Abzug. Je weiter die Praxis entfernt ist, desto weniger Punkte gibt es. Die Stufenwerte stehen in der Grafik.</li></ol><p>Die Entfernung ist die Luftlinie von deinem Standort zu dieser Praxis. Ob Telefon- oder Videotermine möglich sind, ergibt sich aus den Angaben unter „Terminform“.</p><p><strong>Achtung:</strong> Ist eine Anreise nötig und kein Standort angegeben, wird dieser Teilwert nicht berechnet und nicht in die Gesamtwertung einbezogen. Das gilt auch, wenn die Praxiskoordinaten fehlen.</p></div></details>'+'</section>';

    const group=(sectionNumber,title,maximum,body)=>{
      const labels=sectionNumber===2?['Termin-Anpassung','Ersttermin aus der Ferne','Folgetermin aus der Ferne','Persönliche Anreise']:sectionNumber===3?['Eigene Behandlungskosten','Wartezeit auf Ersttermin','Wartezeit auf Folgetermine']:['Genesungsfortschritt','Anzahl Therapien','Vielfalt der Kategorien'];
      const rows=result.rows.filter(row=>labels.includes(row.label));
      const available=rows.filter(row=>row.value!=null);
      const earned=available.reduce((sum,row)=>sum+row.value*row.weight,0);
      return '<section class="dashboard-score-group"><h2 class="dashboard-group-heading"><span class="dashboard-group-number">'+sectionNumber+'</span><span>'+title+'</span><small>'+(available.length?number(earned)+' von '+maximum+' Punkten':'Noch nicht auswertbar · maximal '+maximum+' Punkte')+(available.length&&available.length<rows.length?' · Angaben unvollständig':'')+'</small></h2><div class="dashboard-grid'+(sectionNumber===4?' doctor-experience-grid':sectionNumber===2?' doctor-burden-grid':'')+'">'+body+'</div></section>';
    };
    return dashboardScore()+group(2,'Welche Belastungshürden gibt es bei einem Termin?',30,card('Long-Covid-gerechter Termin','adaptation',scales.adaptation,'termin')+appointments+travel)+group(3,'Wie zugänglich ist die behandelnde Person?',30,card('Behandlungskosten',costKey,scales.costs.map(label=>window.LCNCost?.amount(label,costSystem().code==='CH'?'CHF':'EUR')||label),'zugang',costChoices)+card('Wartezeit auf den Ersttermin','wait',scales.wait,'zugang')+card('Wartezeit auf Folgetermine','wait-followup',scales['wait-followup'],'zugang'))+group(4,'Welche Erfahrungen gibt es?',40,card('Genesungsfortschritt','effect',scales.effect,'wirkung')+treatments);

  }
  const views = {
    ueberblick: overview, wirkung: () => livePage ? `<div class="doctor-community-ratings">${communityRating()}${gamechangerRating()}</div>` : communityRating(), termin: appointment, zugang: access,
    therapien: treatmentSection, anreise: locationCard, symptome: symptoms
  };
  function alignDashboardStatus(){
    const cards=[...content.querySelectorAll('.doctor-aligned-status-card')];
    const slots=cards.map(card=>({card,header:card.querySelector('.doctor-card-header-slot'),notice:card.querySelector('.doctor-card-notice-slot')}));
    slots.forEach(({header,notice})=>{header.style.minHeight='';notice.style.minHeight='';});
    if(slots.length!==2||Math.abs(slots[0].card.getBoundingClientRect().top-slots[1].card.getBoundingClientRect().top)>2)return;
    for(const key of ['header','notice']){
      const height=Math.max(...slots.map(slot=>slot[key].getBoundingClientRect().height));
      slots.forEach(slot=>slot[key].style.minHeight=height+'px');
    }
  }
  window.addEventListener('resize',()=>requestAnimationFrame(alignDashboardStatus));
  // A background repaint must not remove the text the user is copying.
  let selectionRenderPending = false;
  function renderAfterSelection() {
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed && selection.rangeCount &&
        selection.getRangeAt(0).intersectsNode(content)) {
      selectionRenderPending = true;
      return;
    }
    selectionRenderPending = false;
    render();
  }
  document.addEventListener('selectionchange', () => {
    if (selectionRenderPending) renderAfterSelection();
  });
  function updateOwnAnswerProgress() {
    const answerKeys = Object.keys(state.selections);
    const ownAnswers = {
      wirkung: answerKeys.includes('effect') || answerKeys.includes('gamechanger'),
      termin: answerKeys.some(key => key === 'adaptation' || key.startsWith('appointment-')),
      zugang: answerKeys.some(key => key === 'wait' || key === 'wait-followup' || key.startsWith('costs-'))
    };
    viewLinks.forEach(link => {
      const view = link.dataset.view;
      if (link.hasAttribute('data-own-answers') && Object.hasOwn(ownAnswers, view)) {
        link.dataset.ownAnswers = String(ownAnswers[view]);
      }
    });
  }
  function render(focus = false) {
    const currentPanel = content.firstElementChild;
    // WebKit can reset the viewport when the current panel is replaced.
    const previousScroll = !focus && currentPanel?.id === state.view ? window.scrollY : null;
    overviewLayoutObserver.disconnect();
    detailMap?.remove();
    detailMap = null;
    document.querySelector('.profile').hidden = state.error;
    document.querySelector('.side-nav').hidden = state.error;
    document.querySelector('.detail-layout').classList.toggle('has-error', state.error);
    if (state.error) {
      content.innerHTML = '<section class="card" role="status"><h2>Praxis konnte nicht geladen werden</h2><p>Der Eintrag ist nicht in der aktuellen Auswahl enthalten oder die Daten sind gerade nicht erreichbar.</p><button type="button" id="retry-data">Erneut versuchen</button> <a href="behandler_suche.html">Zur Behandler:innen-Suche</a></section>';
      return;
    }
    if (state.view === 'zugang' || state.view === 'dashboard') window.LCNCost?.loadRates?.();
    const activeLink = viewLinks.find(link => link.dataset.view === state.view);
    const panel = document.createElement('section');
    panel.className = 'nd-panel';
    if (state.data) panel.dataset.profileLoaded = '';
    panel.id = state.view;
    panel.setAttribute('aria-label', activeLink.getAttribute('aria-label') || activeLink.querySelector('strong').textContent);
    panel.innerHTML = views[state.view]();
    const welcome = livePage && state.data && state.view === 'ueberblick' && currentPanel?.matches('#ueberblick[data-profile-loaded]')
      ? currentPanel.querySelector(':scope > [data-doctor-welcome]:has(.therapy-guide-personal, .therapy-guide-collapsed)') : null;
    if (welcome) {
      // Keep the guide connected when background data refreshes the profile.
      const children = [...panel.childNodes];
      const slot = children.indexOf(panel.querySelector('[data-doctor-welcome]'));
      for (const node of [...currentPanel.childNodes]) {
        if (node !== welcome) node.remove();
      }
      welcome.before(...children.slice(0, slot));
      welcome.after(...children.slice(slot + 1));
    } else {
      content.replaceChildren(panel);
    }
    if (!isAdmin && state.view === 'ueberblick') {
      const slot = content.querySelector('[data-doctor-welcome]');
      if (slot) overviewLayoutObserver.observe(slot, {childList: true});
      syncOverviewLayout();
    }
    content.querySelectorAll('.cost-contexts,.dashboard-insurance').forEach(node=>{
      const card = node.closest('.card');
      const control = document.createElement('div');
      control.className = 'cost-preferences';
      control.innerHTML = (window.LCNCost?.countryControl() || '') + (window.LCNCost?.currencyControl() || '') + '<small>' + (window.LCNCost?.rateNote(costSystem().code === 'CH' ? 'CHF' : 'EUR') || '') + '</small>';
      const compactCard = card.classList.contains('access-cost-compact');
      const tabletCard = isTabletDetail() && node.classList.contains('cost-contexts');
      if (compactCard) control.prepend(node);
      if (compactCard || tabletCard) {
        const country = control.querySelector('.cost-country-picker');
        if (country) {
          country.querySelector('.cost-setting-label').textContent = 'Land:';
          country.querySelector('select').removeAttribute('aria-label');
        }
        const currencyLabel = control.querySelector('.cost-currency-picker .cost-setting-label');
        if (currencyLabel) currencyLabel.textContent = 'Währung:';
      }
      if (tabletCard) {
        control.dataset.tabletCostPreferences = '';
        control.querySelectorAll('.cost-country-flag, .cost-currency-symbol').forEach(icon => icon.remove());
        const country = control.querySelector('[data-cost-country]');
        if (country && CSS.supports('appearance', 'base-select')) {
          country.classList.add('tablet-country-select');
          const button = document.createElement('button');
          button.type = 'button';
          button.append(document.createElement('selectedcontent'));
          country.prepend(button);
          for (const option of country.options) {
            const label = document.createElement('span');
            label.textContent = option.textContent;
            option.innerHTML = window.LCNCost.flag(option.value);
            option.append(label);
          }
        } else if (country) {
          const flags = {DE: '🇩🇪', AT: '🇦🇹', CH: '🇨🇭'};
          for (const option of country.options) {
            if (flags[option.value]) option.textContent = flags[option.value] + ' ' + option.textContent;
          }
        }
        control.querySelectorAll('[data-cost-currency] option').forEach(option => {
          option.textContent = option.textContent.slice(option.textContent.indexOf(' ') + 1);
        });
      }
      card.append(control);
    });
    alignCommunityCounters();
    if (state.view === 'termin' && mobileViewport.matches) syncAdaptationCriteria();
    decorateBoxHeadings();
    syncTreatmentFilterLayout();
    // Separate chart content from the disclosure so grid rows can align their tops.
    content.querySelectorAll('.dashboard-grid>.dashboard-card').forEach(card=>{
      const help=card.querySelector(':scope>.doctor-calculation-help');
      if(!help)return;
      const body=document.createElement('div');body.className='doctor-dashboard-card-body';
      [...card.children].filter(child=>child!==help).forEach(child=>body.append(child));
      if(card.closest('.doctor-burden-grid')&&!card.classList.contains('doctor-dashboard-travel')){
        card.classList.add('doctor-aligned-status-card');
        const header=document.createElement('div');header.className='doctor-card-header-slot';
        const notice=document.createElement('div');notice.className='doctor-card-notice-slot';
        const chart=document.createElement('div');chart.className='doctor-card-chart-slot';
        [...body.children].forEach(child=>{
          if(child.matches('.assessment-header'))header.append(child);
          else if(child.matches('.therapy-data-requirement'))notice.append(child);
          else chart.append(child);
        });
        body.append(header,notice,chart);
      }
      card.prepend(body);
    });
    alignDashboardStatus();
    profileMap?.invalidateSize();
    updateAnswerControls();
    detailMap = createMap(document.getElementById('doctor-detail-map'));
    initLocationSuggestions();
    updateOwnAnswerProgress();
    viewLinks.forEach(link => {
      if (link === activeLink) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });

    if (focus) { content.focus({preventScroll: true}); window.scrollTo({top: 0, behavior: 'instant'}); }
    window.dispatchEvent(new CustomEvent('lcn-doctor-rendered', {detail:{data:state.data,id:doctorId,submission:isSubmission}}));
    if (previousScroll !== null && window.scrollY !== previousScroll) {
      window.scrollTo({top: previousScroll, behavior: 'instant'});
    }
  }
  window.addEventListener('lcn-exchange-rates', () => {
    if (state.data && ['zugang', 'dashboard'].includes(state.view)) renderAfterSelection();
  });
  function syncAccessLayout() {
    if (state.view !== 'zugang') return;
    const compact = Boolean(content.querySelector('.access-cost-compact'));
    const tablet = Boolean(content.querySelector('[data-tablet-cost-preferences]'));
    if (compact !== usesCompactAccess() || tablet !== isTabletDetail()) render();
  }
  function syncTabletViewport() {
    syncDetailViewportClasses();
    syncAccessLayout();
    syncTreatmentFilterLayout();
  }
  tabletViewport.addEventListener('change', syncTabletViewport);
  touchViewport.addEventListener('change', syncTabletViewport);
  window.addEventListener('resize', syncTabletViewport);
  narrowAccess.addEventListener('change', syncAccessLayout);
  wideTabletViewport.addEventListener('change', syncAccessLayout);
  async function changeDoctorCostPreferences(patch) {
    if (state.saving || communityLoading) return;
    const previous = window.LCNCost.get();
    const before = costContext();
    window.LCNCost.set(patch);
    state.insurance = window.LCNCost.get().insurance.toLowerCase();
    const next = costContext();
    if (before !== next) {
      const key = 'costs-' + next;
      scalePreviews.delete(key);
      if (Object.keys(state.selections).some(key => key.startsWith('costs-')) &&
          !await saveAnswer({action: 'move_cost_context', question: key})) {
        window.LCNCost.set(previous);
        state.insurance = previous.insurance.toLowerCase();
      }
    }
    render();
  }
  content.addEventListener('change', async event => {
    const target = event.target;
    if (target.matches('.access-scale input[type="range"]')) {
      await commitAccessScale(target);
    } else if (target.matches('[data-cost-insurance]')) {
      if (state.saving || communityLoading) {
        target.value = state.insurance;
        return;
      }
      const hadFocus = document.activeElement === target;
      await changeDoctorCostPreferences({insurance: target.value.toUpperCase()});
      if (hadFocus && document.activeElement === document.body) {
        content.querySelector('[data-cost-insurance]')?.focus({preventScroll: true});
      }
    } else if (!state.saving) {
      if (target.matches('[data-cost-country]')) changeDoctorCostPreferences({country: target.value});
      else if (target.matches('[data-cost-custom-country]')) changeDoctorCostPreferences({customCountry: target.value});
      else if (target.matches('[data-cost-currency]')) changeDoctorCostPreferences({currency: target.value});
    }
  });
  function navigate(focus) {
    const view = location.hash.slice(1);
    state.view = Object.hasOwn(views, view) ? view : 'ueberblick';
    loadComparisonsIfNeeded();
    render(focus);
    const link = viewLinks.find(item => item.dataset.view === state.view);
    const list = link.parentElement;
    const item = link.getBoundingClientRect();
    const viewport = list.getBoundingClientRect();
    list.scrollBy({
      left: Math.max(0, item.right - viewport.right) + Math.min(0, item.left - viewport.left),
      top: Math.max(0, item.bottom - viewport.bottom) + Math.min(0, item.top - viewport.top),
      behavior: 'instant'
    });
  }
  sideNav.addEventListener('keydown', event => {
    const links = viewLinks.filter(link => !link.hidden);
    const current = links.indexOf(event.target);
    if (current < 0) return;
    let next;
    if (['ArrowDown', 'ArrowRight'].includes(event.key)) next = (current + 1) % links.length;
    if (['ArrowUp', 'ArrowLeft'].includes(event.key)) next = (current + links.length - 1) % links.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = links.length - 1;
    if (next === undefined) return;
    event.preventDefault();
    links[next].click();
    if (!document.querySelector('dialog[open]')) links[next].focus({preventScroll: true});
  });
  function revealTreatmentResults() {
    const results=document.getElementById('treatment-results');
    if(!results)return;
    document.querySelectorAll('.adaptation-heading-help').forEach(el=>el.classList.add('help-dismissed'));
    results.focus({preventScroll:true});
    results.scrollIntoView({block:'start',behavior:'instant'});
  }
  function syncTreatmentFilterLayout() {
    const footer = content.querySelector('.treatment-filter-footer');
    if (!footer) return;
    const useFooter = document.body.classList.contains('doctor-mini-tablet');
    if (useFooter === footer.hasChildNodes()) return;

    const filters = footer.parentElement;
    const rated = filters.querySelector('.treatment-rated-toggle');
    const reset = filters.querySelector('#treatment-reset-filters');
    const focused = document.activeElement;
    if (useFooter) {
      footer.append(rated, reset);
    } else {
      filters.querySelector('.treatment-search-controls').append(rated);
      filters.querySelector('.treatment-rating-controls').append(reset);
    }
    if (focused === rated.querySelector('input') || focused === reset) focused.focus({preventScroll:true});
  }
  function refreshTreatmentControls(focusId) {
    const navigation=document.getElementById('treatment-section');
    const section=navigation?.closest('.treatment-list-layout') || navigation;
    const open=document.getElementById('treatment-category-filter')?.open;
    const old=document.activeElement;
    const caret=old?.id==='treatment-query'?old.selectionStart:null;
    if(section){section.outerHTML=treatmentSection();decorateBoxHeadings();syncTreatmentFilterLayout();}
    const details=document.getElementById('treatment-category-filter');if(details)details.open=!!open;
    const target=focusId?document.getElementById(focusId):null;
    target?.focus({preventScroll:true});
    if(caret!==null&&target?.id==='treatment-query')target.setSelectionRange(caret,caret);
    if(section) window.dispatchEvent(new Event('lcn-doctor-treatment-list-rendered'));
  }
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape')document.querySelectorAll('.adaptation-heading-help').forEach(el=>{el.classList.add('help-dismissed');el.classList.remove('help-open');el.querySelector('.heading-help-trigger')?.setAttribute('aria-expanded','false');});
  });
  document.addEventListener('pointerover',event=>{
    const icon=event.target.closest('.heading-help-trigger');
    if(icon&&!icon.contains(event.relatedTarget))icon.closest('.adaptation-heading-help').classList.remove('help-dismissed');
  });
  document.addEventListener('pointerout',event=>{
    const icon=event.target.closest('.heading-help-trigger');
    if(icon&&!icon.contains(event.relatedTarget)){
      icon.closest('.adaptation-heading-help').classList.remove('help-open');
      icon.setAttribute('aria-expanded','false');
    }
  });
  document.addEventListener('click',event=>{
    const icon=event.target.closest('.heading-help-trigger');
    document.querySelectorAll('.adaptation-heading-help.help-open').forEach(help=>{
      if(!icon||help!==icon.closest('.adaptation-heading-help')){
        help.classList.remove('help-open');help.querySelector('.heading-help-trigger')?.setAttribute('aria-expanded','false');
      }
    });
    if(icon){
      const help=icon.closest('.adaptation-heading-help');
      help.classList.remove('help-dismissed');
      icon.setAttribute('aria-expanded',String(help.classList.toggle('help-open')));
    }
  });
  document.addEventListener('focusin',event=>{
    if(event.target.matches('.heading-help-trigger'))event.target.closest('.adaptation-heading-help').classList.remove('help-dismissed');
  });
  document.addEventListener('click',event=>{
    const filter=document.querySelector('.treatment-filter-dropdown[open]');
    if(filter&&!filter.contains(event.target))filter.open=false;
  });
  document.addEventListener('keydown',event=>{
    const filter=document.querySelector('.treatment-filter-dropdown[open]');
    if(event.key==='Escape'&&filter){filter.open=false;filter.querySelector('summary').focus({preventScroll:true});}
  });
  document.addEventListener('input',event=>{
    if(event.target.id==='treatment-query'){state.treatmentQuery=event.target.value;refreshTreatmentControls('treatment-query');}
    if(event.target.dataset.treatmentRating){
      const key=event.target.dataset.treatmentRating;
      document.querySelectorAll('[data-treatment-rating="'+key+'"]').forEach(el=>{if(el!==event.target)el.value=event.target.value;});
    }
  });
  document.addEventListener('change',event=>{
    const el=event.target;
    if(el.hasAttribute('data-treatment-filter-category')){
      state.treatmentFilterCategories=[...document.querySelectorAll('[data-treatment-filter-category]:checked')].map(input=>input.dataset.treatmentFilterCategory);
      refreshTreatmentControls(el.id);
    }else if(el.id==='treatment-only-rated'){state.treatmentOnlyRated=el.checked;refreshTreatmentControls(el.id);
    }else if(el.dataset.treatmentRating){state[({positive:'treatmentPositiveMin',healing:'treatmentHealingMin',negative:'treatmentNegativeMax'})[el.dataset.treatmentRating]]=Math.max(0,Math.min(100,Number(el.value)||0));refreshTreatmentControls(el.id);
    }
  });
  document.addEventListener('click', event => {
    if (!validId) return;
    const link = event.target.closest('a[href^="#"]');
    if (link && !event.defaultPrevented && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey && !link.hasAttribute('download') && (!link.target || link.target === '_self')) {
      const view = link.getAttribute('href').slice(1);
      if (Object.hasOwn(views, view)) {
        event.preventDefault();
        if (location.hash !== link.hash) history.replaceState(history.state, '', link.hash);
        navigate(true);
        return;
      }
    }
    const button = event.target.closest('button');
    if (!button) return;
    if (button.id === 'treatment-filter-toggle') {
      treatmentFiltersOpen = !treatmentFiltersOpen;
      button.setAttribute('aria-expanded', String(treatmentFiltersOpen));
    } else if (button.hasAttribute('data-add-doctor-social')) {
      editSocialProfiles(button);
    } else if (button.dataset.editAppointment) {
      if(state.saving)return;
      appointmentEditor=appointmentEditor===button.dataset.editAppointment?null:button.dataset.editAppointment;
      render();
      if(appointmentEditor)content.querySelector('.merged-editor [data-choice]')?.focus({preventScroll:true});
    } else if (button.hasAttribute('data-close-appointment')) {
      const key=appointmentEditor;appointmentEditor=null;render();
      content.querySelector('[data-edit-appointment="'+key+'"]')?.focus({preventScroll:true});
    } else if (button.dataset.choice) {
      const key = button.dataset.choice, value = Number(button.dataset.value);
      if (button.closest('.interactive-dot-scale')) scalePreviews.delete(key);
      saveAnswer(state.selections[key] === value ? {action:'clear',question:key} : {question:key,value:value+1}, button.matches('.count-choice'));
    } else if (button.dataset.insurance) {
      changeDoctorCostPreferences({insurance:button.dataset.insurance.toUpperCase()});
      } else if(button.id==='treatment-reset-filters') {
      Object.assign(state,{treatmentQuery:'',treatmentFilterCategories:null,treatmentOnlyRated:false,treatmentPositiveMin:0,treatmentHealingMin:0,treatmentNegativeMax:100,treatmentCategory:null,treatmentSort:null,treatmentSortDirection:'desc'});
      refreshTreatmentControls('treatment-reset-filters');
    } else if(button.hasAttribute('data-treatment-filter-all')||button.hasAttribute('data-treatment-filter-none')) {
      state.treatmentFilterCategories=button.hasAttribute('data-treatment-filter-all')?null:[];
      refreshTreatmentControls(button.id);
    } else if (button.hasAttribute('data-treatment-sort-option')) {
      [state.treatmentSort,state.treatmentSortDirection]=button.dataset.treatmentSortOption.split(':');
      refreshTreatmentControls('treatment-sort-trigger');
    } else if (button.hasAttribute('data-treatment-sort')) {
      const key=button.dataset.treatmentSort;
      state.treatmentSortDirection=state.treatmentSort===key?(state.treatmentSortDirection==='asc'?'desc':'asc'):(['name','category'].includes(key)?'asc':'desc');
      state.treatmentSort=key;
      render();
      [...content.querySelectorAll('[data-treatment-sort="'+key+'"]')].find(el=>el.getClientRects().length)?.focus({preventScroll:true});
    } else if (button.hasAttribute('data-treatment-view')) {
      state.treatmentView = button.dataset.treatmentView;
      if (button.closest('.treatment-view-switch')) saveTreatmentView(state.treatmentView);
      if(state.treatmentView==='categories')state.treatmentCategory=null;
      render();
      if(button.classList.contains('profile-summary-more')) revealTreatmentResults();
      else content.querySelector('.treatment-view-switch [data-treatment-view="'+state.treatmentView+'"]').focus({preventScroll:true});
    } else if (button.hasAttribute('data-treatment-category')) {
      state.treatmentCategory = button.dataset.treatmentCategory;
      render();
      revealTreatmentResults();
    } else if (button.id === 'treatment-back') {
      const previous = state.treatmentCategory;
      if (content.querySelector('.treatment-view-switch [data-treatment-view="categories"]')) {
        state.treatmentView = 'categories';
      }
      state.treatmentCategory = null;
      render();
      [...content.querySelectorAll('[data-treatment-category]')].find(option => option.dataset.treatmentCategory === previous)?.focus({preventScroll:true});
      revealTreatmentResults();
    } else if (button.id === 'retry-data') {
      loadOriginalData();
      loadCommunityData();
    } else if (button.id === 'clear-location') {
      clearLocation();
    } else if (button.id === 'reset-demo') {
      saveAnswer({action: 'reset'});
    } else if (button.dataset.contact) {
      notify(`${button.dataset.contact}: Für diesen Behandler:innen sind keine Kontaktdaten hinterlegt.`);
    }
  });

  document.addEventListener('submit', event => {
    if (event.target.id === 'location-form') { event.preventDefault(); saveLocation(event.target); }
  });
  document.getElementById('demo-doctor')?.addEventListener('change', event => {
    const url = new URL(location.href);
    url.searchParams.set('id', event.target.value);
    location.href = url.href;
  });
  document.addEventListener('input', event => {
    if (event.target.id === 'own-location') {
      const clear = document.getElementById('clear-location');
      if (clear) clear.hidden = !event.target.value.trim();
    }
  });
  const locationKeys = ['lcn_shared_location_preference','lcn_shared_location_cleared','lcn_doctor_location_preference','lcn_treatment_location_preference'];
  window.addEventListener('storage', event => {
    if (event.key === null || locationKeys.includes(event.key)) { locationRequest?.abort(); refreshLocation(); }
  });
  window.addEventListener('hashchange', () => { if (validId) navigate(true); });
  if (!validId) {
    document.querySelector('.profile').hidden = true;
    document.querySelector('.side-nav').hidden = true;
    document.querySelector('.detail-layout').classList.add('has-error');
    content.innerHTML = '<section class="card" role="status"><h2>Kein gültiges Profil angegeben</h2><p>Öffne eine behandelnde Person über die Behandler:innen-Suche.</p><a href="behandler_suche.html">Zur Behandler:innen-Suche →</a></section>';
    document.getElementById('community-mode').textContent = '';
    return;
  }
  navigate(false);
  fetch('api/current_user.php', {credentials:'same-origin', cache:'no-store'})
    .then(response => response.ok ? response.json() : null)
    .then(user => {
      if (user?.role !== 'admin') return;
      isAdmin = true;
      views.dashboard = dashboard;
      dashboardLink.hidden = false;
      if (state.view !== 'anreise' || location.hash !== '#anreise') navigate(false);
    })
    .catch(() => {});
  loadOriginalData().then(loadDoctorSelector);
  loadCommunityData();
})();
