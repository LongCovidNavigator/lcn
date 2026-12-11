(() => {
  const summaries = '.detail-guide-help details > summary';
  let stopHoldingScroll;
  document.addEventListener('mousedown', event => {
    if (event.button === 0 && event.target.closest(summaries)) event.preventDefault();
  });
  document.addEventListener('click', event => {
    const summary = event.target.closest(summaries);
    if (!summary || event.defaultPrevented) return;
    event.preventDefault();
    const top = window.scrollY;
    summary.focus({preventScroll: true});
    const details = summary.parentElement;
    stopHoldingScroll?.();
    if (!details.open) {
      const end = performance.now() + 300;
      const listeners = new AbortController();
      const options = {capture: true, passive: true, signal: listeners.signal};
      let frame;
      stopHoldingScroll = () => {
        listeners.abort();
        cancelAnimationFrame(frame);
        stopHoldingScroll = null;
      };
      for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
        window.addEventListener(type, stopHoldingScroll, options);
      }
      const hold = now => {
        if (Math.abs(window.scrollY - top) > 1) window.scrollTo({top, behavior: 'instant'});
        if (now < end && details.isConnected) frame = requestAnimationFrame(hold);
        else stopHoldingScroll();
      };
      frame = requestAnimationFrame(hold);
    }
    details.open = !details.open;
  });
})();
