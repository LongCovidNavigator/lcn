(() => {
  const demo = ['localhost', 'localhost.', '127.0.0.1', '[::1]'].includes(location.hostname)
    && new URLSearchParams(location.search).get('social_demo') === '1';
  const examples = [
    {url: 'https://www.instagram.com/praxis.musterstadt/'},
    {url: 'https://www.youtube.com/@gesundheit-mit-sabine'},
    {url: 'https://www.facebook.com/praxisampark.example'}
  ];
  const platforms = [
    {
      name: 'Instagram', hosts: ['instagram.com'], color: '#c13584',
      glyph: '<g fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/></g><circle cx="17.5" cy="6.8" r="1.25" fill="currentColor"/>'
    },
    {
      name: 'YouTube', hosts: ['youtube.com', 'youtu.be'], color: '#d90919',
      glyph: '<rect x="1" y="4.5" width="22" height="15" rx="4.5" fill="currentColor"/><path d="m10 8.5 6 3.5-6 3.5z" fill="white"/>'
    },
    {
      name: 'Facebook', hosts: ['facebook.com', 'fb.com'], color: '#0866ff',
      glyph: '<circle cx="12" cy="12" r="11" fill="currentColor"/><path d="M13.7 23v-8.5h2.9l.4-3.3h-3.3V9c0-1 .3-1.7 1.7-1.7H17v-3c-.5-.1-1.4-.2-2.5-.2-2.6 0-4.3 1.6-4.3 4.5v2.6H7.4v3.3h2.8v8.4z" fill="white"/>'
    },
    {
      name: 'LinkedIn', hosts: ['linkedin.com'], color: '#0966c2',
      glyph: '<rect x="2" y="2" width="20" height="20" rx="3" fill="currentColor"/><path d="M6 10h3v8H6zm4.6 0h2.9v1.1c.6-.8 1.4-1.3 2.6-1.3 2 0 2.9 1.2 2.9 3.3V18h-3v-4.2c0-1.1-.4-1.6-1.2-1.6-.9 0-1.3.6-1.3 1.6V18h-2.9z" fill="white"/><circle cx="7.5" cy="7" r="1.6" fill="white"/>'
    },
    {
      name: 'TikTok', hosts: ['tiktok.com'], color: '#111827',
      glyph: '<path d="M13 3h3a5 5 0 0 0 5 5v3a8 8 0 0 1-5-1.8v6A5.8 5.8 0 1 1 10 9.5v3a2.8 2.8 0 1 0 3 2.8z" fill="currentColor"/>'
    },
    {
      name: 'X', hosts: ['x.com', 'twitter.com'], color: '#111827',
      glyph: '<path d="M3 3h5.4L21 21h-5.4L3 3Zm2.8 1.5 10.6 15h1.9L7.6 4.5zM19.2 3h1.9l-7.3 8.4-1.1-1.5zM3 21l7.8-9 1.1 1.5L5 21z" fill="currentColor" fill-rule="evenodd"/>'
    }
  ];
  const genericGlyph = '<path d="m10 13 4-4m-6 7-1 1a3 3 0 0 1-4-4l4-4a3 3 0 0 1 4 0m5-1 1-1a3 3 0 0 1 4 4l-4 4a3 3 0 0 1-4 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>';

  function webUrl(value) {
    const address = value.trim();
    if (!address) return null;
    try {
      const url = new URL(address.includes('://') ? address : 'https://' + address);
      return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url : null;
    } catch {
      return null;
    }
  }

  function describe(value) {
    const url = webUrl(value);
    if (!url) return null;
    const host = url.hostname.replace(/^www\./, '');
    const platform = platforms.find(({hosts}) => hosts.some(domain => host === domain || host.endsWith('.' + domain)));
    const [first, second, third] = url.pathname.split('/').filter(Boolean);
    let profile = first;
    if (platform?.name === 'Facebook' && first === 'profile.php') profile = url.searchParams.get('id');
    if (platform?.name === 'Facebook' && ['people', 'pages', 'groups'].includes(first)) profile = second;
    if (platform?.name === 'LinkedIn' && ['in', 'company', 'school', 'showcase'].includes(first)) profile = second;
    if (platform?.name === 'YouTube' && ['c', 'user', 'channel'].includes(first)) profile = second;
    if (host === 'bsky.app' && first === 'profile') profile = second;
    if (host === 'linkedin.com' && first === 'pub' && third) profile = second;
    if (['p', 'reel', 'reels', 'watch', 'shorts', 'share', 'posts', 'videos', 'live'].includes(first) || host === 'youtu.be') profile = '';
    try { if (profile) profile = decodeURIComponent(profile); } catch {}
    return {
      name: platform?.name || host,
      profile: profile || platform?.name || host,
      icon: `<svg viewBox="0 0 24 24" aria-hidden="true" style="color:${platform?.color || 'currentColor'}">${platform?.glyph || genericGlyph}</svg>`
    };
  }

  function setup(container, initial = []) {
    container.innerHTML = '<div class="doctor-social-rows"></div><button type="button" class="doctor-social-add">+ Weiteren Link hinzufügen</button>';
    const rows = container.firstElementChild;
    const add = container.lastElementChild;
    function updateRows() {
      add.disabled = rows.children.length >= 10;
      for (const row of rows.children) row.lastElementChild.hidden = rows.children.length === 1;
    }
    function addRow(profile = {}, focus = false) {
      const row = document.createElement('div');
      row.className = 'doctor-social-row';
      row.innerHTML = '<input type="text" inputmode="url" maxlength="500" aria-label="Social-Media-Link" placeholder="https://…" autocapitalize="none" spellcheck="false"><button type="button" class="doctor-social-action" aria-label="Link entfernen">×</button>';
      const [input, remove] = row.children;
      input.value = profile.url || '';
      input.addEventListener('input', () => {
        input.setCustomValidity(input.value.trim() && !webUrl(input.value) ? 'Bitte gib eine gültige Web-Adresse ein.' : '');
      });
      remove.addEventListener('click', () => {
        row.remove();
        updateRows();
        add.focus();
      });
      rows.append(row);
      updateRows();
      if (focus) input.focus();
    }
    add.addEventListener('click', () => addRow({}, true));
    (initial.length ? initial : [{}]).forEach(profile => addRow(profile));

    return () => [...rows.children].map(row => webUrl(row.firstElementChild.value))
      .filter(Boolean).map(url => ({url: url.href}));
  }

  window.LCNDoctorSocialProfiles = {setup, describe, demo, examples};
})();
