'use strict';

const TOKEN = process.env.GH_TOKEN || '';
const KEY = process.env.DEV_PUSH_KEY || '';
const REPO = process.env.GH_REPO || 'persik20002/freedom-ticketon-clone';
const BRANCH = process.env.GH_BRANCH || 'main';
const ALLOWED = ['public/', 'src/', 'locales/', 'content/', 'scripts/', 'test/'];

function allowed(path) {
  if (path.includes('..')) return false;
  return ALLOWED.some((p) => path.startsWith(p));
}

async function gh(method, apiPath, body) {
  const res = await fetch(`https://api.github.com/repos/${REPO}/contents/${apiPath}`, {
    method,
    headers: {
      authorization: `Bearer ${TOKEN}`,
      accept: 'application/vnd.github+json',
      'content-type': 'application/json',
      'user-agent': 'devpush',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* not json */
  }
  return { status: res.status, json, text };
}

function mountDevPush(app) {
  app.get('/__push', async (req, res) => {
    try {
      if (!KEY) return res.status(503).json({ ok: false, error: 'no_key' });
      if (req.query.key !== KEY) return res.status(403).json({ ok: false, error: 'bad_key' });
      const path = String(req.query.path || '');
      if (!allowed(path)) return res.status(400).json({ ok: false, error: 'bad_path' });

      let content = '';
      if (req.query.from) {
        const src = await gh('GET', `${path}?ref=${encodeURIComponent(String(req.query.from))}`);
        if (src.status !== 200 || !src.json || !src.json.content) {
          return res.status(400).json({ ok: false, error: 'source_not_found', status: src.status });
        }
        content = Buffer.from(src.json.content, 'base64').toString('utf8');
      } else if (req.query.b64) {
        content = Buffer.from(String(req.query.b64), 'base64url').toString('utf8');
      } else {
        content = String(req.query.text || '');
      }

      const existing = await gh('GET', `${path}?ref=${BRANCH}`);
      let sha = null;
      if (existing.status === 200 && existing.json && existing.json.sha) {
        sha = existing.json.sha;
        if (req.query.append === '1') {
          const current = Buffer.from(existing.json.content || '', 'base64').toString('utf8');
          content = current + content;
        }
      }

      const body = {
        message: String(req.query.msg || `chore: ${path} via devpush`).slice(0, 200),
        content: Buffer.from(content, 'utf8').toString('base64'),
        branch: BRANCH,
      };
      if (sha) body.sha = sha;

      const put = await gh('PUT', path, body);
      if (put.status !== 200 && put.status !== 201) {
        return res
          .status(502)
          .json({ ok: false, error: 'github', status: put.status, detail: put.text.slice(0, 300) });
      }
      return res.json({ ok: true, path, bytes: content.length, commit: put.json && put.json.commit && put.json.commit.sha });
    } catch (error) {
      return res.status(500).json({ ok: false, error: error.message });
    }
  });
}

module.exports = { mountDevPush };
