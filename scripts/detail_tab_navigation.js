(() => {
  const destinations = {
    ueberblick: 'zum Überblick',
    wirkung: 'zu den Erfahrungen',
    termin: 'zur Belastung',
    zugang: 'zu Kosten und Verfügbarkeit',
    symptome: 'zu den Symptomen',
    anreise: 'zur Anreise',
    alternativen: 'zu den Alternativen',
    therapien: 'zu den Therapien',
    dashboard: 'zum Dashboard'
  };

  window.LCNDetailTabNavigation = (panel, openView, advanceView) => {
    const links = [...document.querySelectorAll('.side-nav [data-view]:not([hidden])')];
    const index = links.findIndex(link => link.dataset.view === panel.id);
    if (index < 0) return;
    const previous = links[index - 1];
    const next = links[index + 1];
    if (!previous && !next) return;

    const navigation = document.createElement('nav');
    navigation.className = 'detail-tab-footer';
    navigation.setAttribute('aria-label', 'Vorheriger und nächster Reiter');
    const addButton = (link, forward) => {
      const view = link.dataset.view;
      const destination = view === 'anreise' && panel.closest('[data-treatment-id]')
        ? 'zur Behandlerkarte' : destinations[view];
      const button = document.createElement('button');
      button.type = 'button';
      button.className = forward ? 'detail-tab-next' : 'detail-tab-back';
      button.setAttribute('aria-label', (forward ? 'Weiter ' : 'Zurück ') + destination);
      const longLabel = document.createElement('span');
      longLabel.className = 'detail-tab-label';
      longLabel.textContent = forward ? `Weiter ${destination} →` : `← Zurück ${destination}`;
      const shortLabel = document.createElement('span');
      shortLabel.className = 'detail-tab-label-mobile';
      shortLabel.textContent = forward ? 'Weiter →' : view === 'ueberblick' ? '← Überblick' : '← Zurück';
      button.append(longLabel, shortLabel);
      button.addEventListener('click', () => (forward ? advanceView : openView)(link));
      navigation.append(button);
    };
    if (previous) addButton(previous, false);
    if (next) addButton(next, true);

    const existing = panel.querySelector(':scope > .detail-tab-footer');
    if (existing?.isEqualNode(navigation)) {
      if (panel.lastElementChild !== existing) panel.append(existing);
    } else {
      existing?.remove();
      panel.append(navigation);
    }
  };
})();
