(async () => {
  const base = 'http://127.0.0.1:3000';
  const login = await fetch(base + '/admin/login', { method: 'POST', body: new URLSearchParams({ password: 'admin123' }), redirect: 'manual' });
  const cookie = login.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  const html = await (await fetch(base + '/admin/events/1', { headers: { cookie } })).text();
  console.log('admin-seats.js present:', html.includes('/js/admin-seats.js'));
  console.log('seat-admin buttons:', (html.match(/seat-admin/g) || []).length);
  console.log('seat-editor div:', html.includes('class="seat-editor"'));
  const idx = html.indexOf('seat-editor');
  console.log(html.slice(idx - 200, idx + 400).replace(/\s+/g, ' '));
})();
