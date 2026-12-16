const { makeTestApp, adminLogin } = require('../test/helpers');
(async () => {
  const app = await makeTestApp();
  try {
    const login = await adminLogin(app.base);
    for (const p of ['/admin/events/new', '/admin/events/1', '/admin/venues/new', '/admin/venues/1', '/admin/settings', '/admin/orders']) {
      const html = await (await fetch(app.base + p, { headers: { cookie: login.cookie } })).text();
      const forms = [...html.matchAll(/<form[^>]*method="post"[^>]*>([\s\S]*?)<\/form>/g)];
      let missing = 0;
      for (const f of forms) { if (!/name="_csrf"/.test(f[1]) && !/action="\/admin\/login"/.test(f[0])) missing += 1; }
      console.log(p, 'forms', forms.length, 'missing csrf', missing);
    }
  } finally { await app.close(); }
})();

