/* Add the search page's foldable table header to independently rendered lists. */
(() => {
 const collator = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });

 function sortValue(cell, field) {
  const text = cell.textContent.trim();
  switch (field) {
   case 'name': return cell.querySelector('a')?.textContent.trim() || null;
   case 'experience': {
    const count = cell.querySelector('.lcn-experience small')?.textContent.match(/\d+/);
    return count ? Number(count[0]) : null;
   }
   case 'distance': {
    const distance = cell.querySelector('strong')?.textContent.match(/^([\d.,]+)\s*km$/);
    return distance ? Number(distance[1].replace(',', '.')) : null;
   }
   case 'number': return text && Number.isFinite(Number(text)) ? Number(text) : null;
   case 'contact': return cell.querySelectorAll('.doctor-table-badge').length;
   default: return text && !/^[-–—]$/.test(text) ? text : null;
  }
 }

 function enableSorting(table, fields) {
  const headers = Array.from(table.tHead.rows[0].cells);
  const body = table.tBodies[0];
  headers.forEach((heading, index) => {
   const field = fields[index];
   const button = document.createElement('button');
   button.type = 'button';
   button.className = 'lcn-recommendation-sort';
   const label = document.createElement('span');
   label.append(...heading.childNodes);
   button.append(label);
   heading.scope = 'col';
   heading.append(button);
   if (field === 'experience') button.setAttribute('aria-label', 'Erfahrung nach Anzahl der Angaben sortieren');
   if (field === 'contact') button.setAttribute('aria-label', 'Kontakt nach Anzahl der Kontaktmöglichkeiten sortieren');

   button.addEventListener('click', () => {
    const previous = heading.getAttribute('aria-sort');
    const largestFirst = field === 'experience' || field === 'contact' || (field === 'number' && index !== 0);
    const ascending = previous ? previous === 'descending' : !largestFirst;
    const direction = ascending ? 1 : -1;
    const rows = Array.from(body.rows, row => ({
     row,
     value: sortValue(row.cells[index], field),
     rank: Number(row.cells[0].textContent)
    }));
    rows.sort((a, b) => {
     if (a.value === null || b.value === null) {
      return Number(a.value === null) - Number(b.value === null) || a.rank - b.rank;
     }
     const order = typeof a.value === 'number' ? a.value - b.value : collator.compare(a.value, b.value);
     return direction * order || a.rank - b.rank;
    });
    body.append(...rows.map(entry => entry.row));
    headers.forEach(header => header.removeAttribute('aria-sort'));
    heading.setAttribute('aria-sort', ascending ? 'ascending' : 'descending');
   });
  });
 }

 let number=0;
 const mount=()=>document.querySelectorAll('.gp-directory-scroll,.featured-experts-table-wrap,.featured-treatments-table-wrap').forEach(content=>{
  if(content.dataset.searchFrameMounted)return;
  content.dataset.searchFrameMounted='true';
  const frame=document.createElement('div');frame.className='lcn-recommendation-table-frame';
  content.before(frame);
  const button=document.createElement('button');button.type='button';button.className='lcn-search-table-toggle';
  button.setAttribute('aria-expanded','true');
  if(!content.id)content.id='recommendation-table-content-'+(++number);
  button.setAttribute('aria-controls',content.id);
  button.innerHTML='<span>▤ &nbsp; Tabelle</span><span class="lcn-search-table-chevron" aria-hidden="true">⌃</span>';
  content.classList.add('lcn-recommendation-table-content');
  frame.append(button,content);
  if (document.body.dataset.recommendation) {
   const doctors = content.querySelector('.featured-experts-table');
   const treatments = content.querySelector('.featured-treatments-table');
   if (doctors) enableSorting(doctors, ['number', 'name', 'text', 'experience', 'distance', 'number', 'number', 'contact']);
   if (treatments) enableSorting(treatments, ['number', 'name', 'text', 'experience', 'number', 'distance']);
  }
  button.addEventListener('click',()=>{content.hidden=!content.hidden;button.setAttribute('aria-expanded',String(!content.hidden));button.lastElementChild.textContent=content.hidden?'⌄':'⌃';});
 });
 document.addEventListener('DOMContentLoaded',()=>{mount();new MutationObserver(mount).observe(document.querySelector('main'),{childList:true,subtree:true});});
})();
