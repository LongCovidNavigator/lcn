(() => {
    const track = document.querySelector('.home-carousel-track');
    if (!track) return;

    const desktopCards = [...track.querySelectorAll('.home-discover-card')];
    const mobileOrder = ['suche', 'behandler-suchen', 'hausarzt', 'empfehlung', 'top-behandler', 'ergaenzung', 'behandler-ergaenzen'];
    const mobileCards = mobileOrder.map(id => desktopCards.find(card => card.id === id));
    const tabletMedia = matchMedia('(min-width: 768px)');

    function applyLayout() {
        const cards = tabletMedia.matches ? desktopCards : mobileCards;
        cards.forEach(card => track.append(card));
    }

    tabletMedia.addEventListener('change', applyLayout);
    applyLayout();
})();
