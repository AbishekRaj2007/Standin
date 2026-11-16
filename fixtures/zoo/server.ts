/**
 * The zoo: a small app with switchable usability defects (PLAN.md A7).
 * Plain Node http, HTML from template strings, in-memory data, no build step.
 */
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { DEFECT_IDS, type DefectId } from './defectIds.js';

export interface ZooOptions {
  defects?: readonly DefectId[];
  port?: number;
  host?: string;
  /** Adds a login wall in front of the dashboard (PLAN.md 9.2). */
  loginWall?: boolean;
  /** Slow-endpoint delay; 8 s by default. */
  slowMs?: number;
}

export interface Zoo {
  url: string;
  port: number;
  defects: DefectId[];
  close(): Promise<void>;
  reset(): void;
}

interface User {
  id: string;
  name: string;
  email: string;
  password: string;
}
interface Project {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  invites: string[];
}

export function parseDefects(value: string | undefined): DefectId[] {
  if (!value) return [];
  const ids = value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const id of ids) {
    if (!(DEFECT_IDS as readonly string[]).includes(id)) {
      throw new Error(`Unknown zoo defect "${id}". Known: ${DEFECT_IDS.join(', ')}`);
    }
  }
  return [...new Set(ids)] as DefectId[];
}

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

const CSS = `
*{box-sizing:border-box}
body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;margin:0;color:#1d2330;background:#f6f7fb;line-height:1.5}
header{background:#fff;border-bottom:1px solid #dde1ea;padding:12px 24px;display:flex;gap:16px;align-items:center;flex-wrap:wrap}
header .brand{font-weight:700;font-size:20px;margin-right:auto;color:#1d2330;text-decoration:none}
header a{color:#2f5bd3}
main{max-width:720px;margin:0 auto;padding:24px}
h1{font-size:28px;margin:8px 0 16px}
.card{background:#fff;border:1px solid #dde1ea;border-radius:10px;padding:24px;margin-bottom:16px}
label{display:block;font-weight:600;margin:14px 0 6px}
input,textarea{width:100%;font:inherit;padding:10px 12px;border:1px solid #b9c0cf;border-radius:8px;background:#fff}
textarea{min-height:90px}
.btn{display:inline-block;font:inherit;font-weight:600;padding:12px 20px;border-radius:8px;border:0;background:#2f5bd3;color:#fff;text-decoration:none;cursor:pointer;min-height:44px}
.btn.secondary{background:#e8ecf6;color:#1d2330}
.error{color:#b42318;background:#fee4e2;border-radius:8px;padding:10px 12px;margin:12px 0}
.field-error{color:#b42318;margin:4px 0 0;font-size:14px}
.ok{color:#05603a;background:#d1fadf;border-radius:8px;padding:10px 12px;margin:12px 0}
.muted{color:#5b6475}
ul.projects{list-style:none;padding:0}
ul.projects li{padding:10px 0;border-bottom:1px solid #eef0f5}
.row{display:flex;gap:12px;flex-wrap:wrap;align-items:center}
details.menu{position:relative;display:inline-block}
details.menu summary{list-style:none;cursor:pointer;padding:8px 14px;border:1px solid #b9c0cf;border-radius:8px;background:#fff}
details.menu summary::-webkit-details-marker{display:none}
details.menu .items{position:absolute;right:0;top:110%;background:#fff;border:1px solid #dde1ea;border-radius:8px;padding:6px;min-width:200px;box-shadow:0 6px 20px rgba(0,0,0,.08)}
details.menu .items a{display:block;padding:8px 10px;color:#1d2330;text-decoration:none}
.long-intro p{margin:0 0 14px}
@media (max-width:600px){ .tiny-on-mobile{min-height:0!important;width:20px;height:20px;padding:0!important;font-size:9px!important;line-height:20px;overflow:hidden;text-align:center} }
`;

function page(title: string, body: string, opts: { nav?: string; script?: string } = {}): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Zoo Projects</title>
<style>${CSS}</style></head>
<body><header><a class="brand" href="/">Zoo Projects</a>${opts.nav ?? ''}</header>
<main>${body}</main>${opts.script ? `<script>${opts.script}</script>` : ''}</body></html>`;
}

const LOREM = [
  'Zoo Projects helps small teams keep track of what they are building. Before you create your account, here is a little about how we work and what we ask of every member.',
  'Your account belongs to you. We keep your name and email address so that teammates can find you and so that we can send you notices about your projects. We do not sell your information.',
  'Projects are private by default. Only people you invite can see a project, and you can remove anyone at any time from the project page. Invitations expire after fourteen days.',
  'We ask that you use Zoo Projects for lawful work, that you respect your teammates, and that you keep your password to yourself. Accounts that are shared or abused may be closed.',
  'From time to time we will improve the service. When a change affects how your data is handled we will tell you by email before it happens, and you can always export your projects.',
  'If you have questions, our help pages cover the most common ones, and a real person reads every message sent to support. We usually reply within one working day.',
];

export async function startZoo(opts: ZooOptions = {}): Promise<Zoo> {
  const defects = new Set<DefectId>(opts.defects ?? []);
  const on = (d: DefectId) => defects.has(d);
  const slowMs = opts.slowMs ?? 8000;

  let users = new Map<string, User>();
  let sessions = new Map<string, string>();
  let projects = new Map<string, Project>();
  let loggedIn = new Set<string>();

  function reset() {
    users = new Map();
    sessions = new Map();
    projects = new Map();
    loggedIn = new Set();
  }

  function currentUser(req: http.IncomingMessage): User | null {
    const sid = /(?:^|;\s*)sid=([^;]+)/.exec(req.headers.cookie ?? '')?.[1];
    const uid = sid ? sessions.get(sid) : undefined;
    return uid ? (users.get(uid) ?? null) : null;
  }

  function navFor(user: User | null): string {
    if (!user) return `<a href="/help">Help</a>`;
    const misleading = on('misleading-link') ? `<a href="/pricing">Invite your team</a>` : '';
    return `<a href="/dashboard">Dashboard</a>${misleading}<a href="/help">Help</a><span class="muted">${esc(user.name)}</span>`;
  }

  async function readForm(req: http.IncomingMessage): Promise<URLSearchParams> {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    return new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
  }

  function send(res: http.ServerResponse, status: number, body: string, type = 'text/html') {
    res.writeHead(status, {
      'content-type': `${type}; charset=utf-8`,
      'cache-control': 'no-store',
    });
    res.end(body);
  }
  function redirect(res: http.ServerResponse, to: string, headers: http.OutgoingHttpHeaders = {}) {
    res.writeHead(303, { location: to, ...headers });
    res.end();
  }

  // ---------- pages ----------

  function landing(user: User | null) {
    const cls = on('tiny-tap-target') ? 'btn tiny-on-mobile' : 'btn';
    return page(
      'Welcome',
      `<div class="card"><h1>Plan projects with your team</h1>
      <p class="muted">Create a project, describe it, and invite a teammate. It takes about a minute.</p>
      <div class="row">${
        user
          ? `<a class="btn" href="/dashboard">Go to your dashboard</a>`
          : `<a id="signup-link" class="${cls}" href="/signup">Sign up</a>`
      }</div></div>`,
      { nav: navFor(user) },
    );
  }

  function signupPage(values: Record<string, string> = {}, errors: Record<string, string> = {}) {
    const fieldErr = (k: string) =>
      errors[k] ? `<p class="field-error" role="alert">${esc(errors[k])}</p>` : '';
    const intro = on('below-fold-submit')
      ? `<div class="long-intro">${LOREM.map((p) => `<p>${p}</p>`).join('')}${LOREM.map((p) => `<p>${p}</p>`).join('')}</div>`
      : '';
    const submit = on('dead-button')
      ? `<button id="signup-submit" class="btn" type="button">Create account</button>`
      : `<button id="signup-submit" class="btn" type="submit">Create account</button>`;
    // below-fold-submit: the intro sits between the fields and the button.
    return page(
      'Sign up',
      `<div class="card"><h1>Create your account</h1>
      <form method="post" action="/signup" novalidate>
        <label for="name">Your name</label>
        <input id="name" name="name" autocomplete="name" value="${esc(values.name ?? '')}">${fieldErr('name')}
        <label for="email">Email address</label>
        <input id="email" name="email" type="email" autocomplete="email" value="${esc(values.email ?? '')}">${fieldErr('email')}
        <label for="password">Password (at least 8 characters)</label>
        <input id="password" name="password" type="password" autocomplete="new-password">${fieldErr('password')}
        ${intro}
        <p style="margin-top:20px">${submit}</p>
      </form></div>`,
      { nav: navFor(null) },
    );
  }

  function dashboard(user: User) {
    const mine = [...projects.values()].filter((p) => p.ownerId === user.id);
    const label = on('jargon-label') ? 'Provision tenant workspace' : 'Create project';
    return page(
      'Dashboard',
      `<div class="card"><h1>Welcome, ${esc(user.name)}</h1>
      <p class="muted">${mine.length ? 'Your projects' : 'You have no projects yet.'}</p>
      ${mine.length ? `<ul class="projects">${mine.map((p) => `<li><a href="/projects/${p.id}">${esc(p.name)}</a></li>`).join('')}</ul>` : ''}
      <p><a id="create-project" class="btn" href="/projects/new">${label}</a></p></div>`,
      { nav: navFor(user) },
    );
  }

  function newProjectPage(
    user: User,
    values: Record<string, string> = {},
    errors: Record<string, string> = {},
  ) {
    const silent = on('silent-form-error');
    const fieldErr = (k: string) =>
      !silent && errors[k] ? `<p class="field-error" role="alert">${esc(errors[k])}</p>` : '';
    return page(
      'New project',
      `<div class="card"><h1>New project</h1>
      <form method="post" action="/projects" novalidate>
        <label for="pname">Project name</label>
        <input id="pname" name="name" value="${esc(values.name ?? '')}">${fieldErr('name')}
        <label for="pdesc">${silent ? 'Description' : 'Description (required)'}</label>
        <textarea id="pdesc" name="description">${esc(values.description ?? '')}</textarea>${fieldErr('description')}
        <p style="margin-top:20px"><button id="project-submit" class="btn" type="submit">Create project</button></p>
      </form></div>`,
      { nav: navFor(user) },
    );
  }

  function projectPage(user: User, p: Project, flash?: string) {
    const invite = on('hidden-step')
      ? `<details class="menu"><summary aria-label="More">⋯</summary><div class="items">
           <a href="/projects/${p.id}/settings">Settings</a>
           <a id="invite-link" href="/projects/${p.id}/invite">Invite teammate</a>
           <a href="/projects/${p.id}/archive">Archive</a></div></details>`
      : `<a id="invite-link" class="btn" href="/projects/${p.id}/invite">Invite teammate</a>`;
    return page(
      p.name,
      `<div class="card">${flash ? `<p class="ok" role="status">${esc(flash)}</p>` : ''}
      <div class="row" style="justify-content:space-between"><h1>${esc(p.name)}</h1>${invite}</div>
      <p>${esc(p.description) || '<span class="muted">No description</span>'}</p>
      <h2 style="font-size:18px">Team</h2>
      <ul class="projects"><li>${esc(user.name)} (owner)</li>${p.invites.map((e) => `<li>${esc(e)} (invited)</li>`).join('')}</ul></div>`,
      { nav: navFor(user) },
    );
  }

  function invitePage(user: User, p: Project, value = '', error?: string) {
    return page(
      'Invite teammate',
      `<div class="card"><h1>Invite a teammate to ${esc(p.name)}</h1>
      <form method="post" action="/projects/${p.id}/invite" novalidate>
        <label for="iemail">Teammate's email address</label>
        <input id="iemail" name="email" type="email" value="${esc(value)}">
        ${error ? `<p class="field-error" role="alert">${esc(error)}</p>` : ''}
        <p style="margin-top:20px"><button id="invite-submit" class="btn" type="submit">Send invitation</button></p>
      </form></div>`,
      { nav: navFor(user) },
    );
  }

  const simple = (user: User | null, title: string, body: string) =>
    page(title, `<div class="card"><h1>${esc(title)}</h1>${body}</div>`, { nav: navFor(user) });

  const loginPage = (error?: string) =>
    page(
      'Log in',
      `<div class="card"><h1>Log in</h1>${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
      <form method="post" action="/login" novalidate>
        <label for="lemail">Email address</label><input id="lemail" name="email" type="email">
        <label for="lpassword">Password</label><input id="lpassword" name="password" type="password">
        <p style="margin-top:20px"><button class="btn" type="submit">Log in</button></p>
      </form><p><a href="/signup">Create an account</a></p></div>`,
    );

  const benchPage = () =>
    page('Benchmark', `<p id="bench">running…</p>`, {
      script: `(function(){var t0=performance.now();var x=0;for(var i=0;i<3e6;i++){x=(x*31+i)%1000003;}
var arr=[];for(var j=0;j<20000;j++){arr.push({k:j%97,v:Math.sqrt(j)});}arr.sort(function(a,b){return a.k-b.k||a.v-b.v});
var ms=performance.now()-t0;window.__benchMs=ms;window.__benchResult=x+arr.length;document.getElementById('bench').textContent='done in '+ms.toFixed(1)+' ms';})();`,
    });

  // ---------- routing ----------

  const server = http.createServer((req, res) => {
    handle(req, res).catch((err: unknown) => {
      send(res, 500, `Internal error: ${esc(String(err))}`, 'text/plain');
    });
  });

  async function handle(req: http.IncomingMessage, res: http.ServerResponse) {
    const url = new URL(req.url ?? '/', 'http://zoo.local');
    const p = url.pathname;
    const method = req.method ?? 'GET';
    const user = currentUser(req);

    // --- harness endpoints ---
    if (p === '/__zoo/defects')
      return send(res, 200, JSON.stringify([...defects]), 'application/json');
    if (p === '/__zoo/reset' && method === 'POST') {
      reset();
      return send(res, 200, '{"ok":true}', 'application/json');
    }
    if (p === '/__zoo/bench') return send(res, 200, benchPage());
    if (p === '/__zoo/console-error')
      return send(
        res,
        200,
        page('Console error', '<p>This page logs an error and requests a missing file.</p>', {
          script: `console.error('zoo: planted console error');fetch('/__zoo/missing.json');`,
        }),
      );
    if (p === '/__zoo/outside')
      return send(
        res,
        200,
        page(
          'Outside link',
          `<p><a id="outside" class="btn" href="https://example.com/">Visit example.com</a></p>`,
        ),
      );
    if (p === '/__zoo/buttons')
      return send(
        res,
        200,
        page(
          'Buttons',
          `<p><button id="dead" class="btn" type="button">Dead</button>
           <button id="live" class="btn" type="button" onclick="document.getElementById('out').textContent='clicked '+Date.now()">Live</button></p>
           <p id="out"></p>`,
        ),
      );
    if (p === '/__zoo/slow-asset') {
      const body = 'x'.repeat(200_000);
      return send(res, 200, page('Heavy', `<p>Heavy page</p><!--${body}-->`));
    }

    if (method === 'GET' && p === '/') return send(res, 200, landing(user));
    if (p === '/help')
      return send(
        res,
        200,
        simple(
          user,
          'Help',
          '<p>To invite a teammate, open a project and choose <strong>Invite teammate</strong>.</p>',
        ),
      );
    if (p === '/pricing')
      return send(
        res,
        200,
        simple(
          user,
          'Pricing',
          '<p>Free: 3 projects. Team: $12 per member per month.</p><p><a class="btn" href="/dashboard">Back to dashboard</a></p>',
        ),
      );

    if (p === '/login') {
      if (method === 'GET') return send(res, 200, loginPage());
      const f = await readForm(req);
      const u = [...users.values()].find(
        (x) => x.email === f.get('email')?.trim().toLowerCase() && x.password === f.get('password'),
      );
      if (!u) return send(res, 200, loginPage('That email and password do not match an account.'));
      const sid = randomUUID();
      sessions.set(sid, u.id);
      loggedIn.add(sid);
      return redirect(res, '/dashboard', {
        'set-cookie': `sid=${sid}; Path=/; HttpOnly; SameSite=Lax`,
      });
    }

    if (p === '/signup') {
      if (method === 'GET') return send(res, 200, signupPage());
      const f = await readForm(req);
      const values = {
        name: (f.get('name') ?? '').trim(),
        email: (f.get('email') ?? '').trim().toLowerCase(),
        password: f.get('password') ?? '',
      };
      const errors: Record<string, string> = {};
      if (!values.name) errors.name = 'Please enter your name.';
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(values.email))
        errors.email = 'Please enter a valid email address.';
      else if ([...users.values()].some((u) => u.email === values.email))
        errors.email = 'An account with this email already exists.';
      if (values.password.length < 8) errors.password = 'Password must be at least 8 characters.';
      if (Object.keys(errors).length) return send(res, 200, signupPage(values, errors));
      const u: User = { id: randomUUID(), ...values };
      users.set(u.id, u);
      const sid = randomUUID();
      sessions.set(sid, u.id);
      loggedIn.add(sid);
      return redirect(res, '/dashboard', {
        'set-cookie': `sid=${sid}; Path=/; HttpOnly; SameSite=Lax`,
      });
    }

    // Everything below needs an account.
    if (!user) return redirect(res, opts.loginWall ? '/login' : '/signup');

    if (p === '/dashboard') return send(res, 200, dashboard(user));
    if (p === '/projects/new') return send(res, 200, newProjectPage(user));
    if (p === '/projects' && method === 'POST') {
      const f = await readForm(req);
      if (on('slow-endpoint')) await new Promise((r) => setTimeout(r, slowMs));
      const values = {
        name: (f.get('name') ?? '').trim(),
        description: (f.get('description') ?? '').trim(),
      };
      const errors: Record<string, string> = {};
      if (!values.name) errors.name = 'Please give your project a name.';
      if (!values.description) errors.description = 'Please add a short description.';
      if (Object.keys(errors).length) return send(res, 200, newProjectPage(user, values, errors));
      const proj: Project = {
        id: String(projects.size + 1),
        ownerId: user.id,
        invites: [],
        ...values,
      };
      projects.set(proj.id, proj);
      return redirect(res, `/projects/${proj.id}`);
    }

    const m = /^\/projects\/([^/]+)(\/invite|\/settings|\/archive)?$/.exec(p);
    const proj = m ? projects.get(m[1]!) : undefined;
    if (m && proj && proj.ownerId === user.id) {
      const sub = m[2];
      if (!sub) {
        const flash = url.searchParams.get('invited');
        return send(
          res,
          200,
          projectPage(user, proj, flash ? `Invitation sent to ${flash}.` : undefined),
        );
      }
      if (sub === '/invite') {
        if (method === 'GET') return send(res, 200, invitePage(user, proj));
        const email = (await readForm(req)).get('email')?.trim().toLowerCase() ?? '';
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
          return send(
            res,
            200,
            invitePage(user, proj, email, 'Please enter a valid email address.'),
          );
        proj.invites.push(email);
        return redirect(res, `/projects/${proj.id}?invited=${encodeURIComponent(email)}`);
      }
      return send(
        res,
        200,
        simple(user, sub === '/settings' ? 'Settings' : 'Archive', '<p>Nothing here yet.</p>'),
      );
    }

    return send(res, 404, simple(user, 'Page not found', '<p><a href="/">Go home</a></p>'));
  }

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(opts.port ?? 4100, opts.host ?? '127.0.0.1', () => resolve());
  });
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://localhost:${port}`,
    port,
    defects: [...defects],
    reset,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
