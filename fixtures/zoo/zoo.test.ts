import { afterEach, describe, expect, it } from 'vitest';
import { parseDefects, startZoo, type Zoo } from './server.js';
import { DEFECT_IDS, type DefectId } from './defectIds.js';

let zoo: Zoo | undefined;
afterEach(async () => {
  await zoo?.close();
  zoo = undefined;
});

class Client {
  cookie = '';
  constructor(readonly base: string) {}
  async get(path: string) {
    const r = await fetch(this.base + path, {
      headers: { cookie: this.cookie },
      redirect: 'manual',
    });
    return { status: r.status, location: r.headers.get('location'), html: await r.text() };
  }
  async post(path: string, form: Record<string, string>) {
    const r = await fetch(this.base + path, {
      method: 'POST',
      body: new URLSearchParams(form),
      headers: { cookie: this.cookie },
      redirect: 'manual',
    });
    const set = r.headers.get('set-cookie');
    if (set) this.cookie = set.split(';')[0]!;
    return { status: r.status, location: r.headers.get('location'), html: await r.text() };
  }
}

async function start(defects: DefectId[] = []) {
  zoo = await startZoo({ port: 0, defects, slowMs: 50 });
  return new Client(zoo.url);
}

async function signUp(c: Client) {
  return c.post('/signup', { name: 'Al', email: 'al@example.com', password: 'password1' });
}

/** Snapshot of all flow pages, used to prove a defect changes only its own page. */
async function flowPages(defects: DefectId[]) {
  const c = await start(defects);
  const out: Record<string, string> = {};
  out.landing = (await c.get('/')).html;
  out.signup = (await c.get('/signup')).html;
  await signUp(c);
  out.dashboard = (await c.get('/dashboard')).html;
  out.newProject = (await c.get('/projects/new')).html;
  out.emptyProject = (await c.post('/projects', { name: 'P', description: '' })).html;
  await c.post('/projects', { name: 'Apollo', description: 'Moon' });
  out.project = (await c.get('/projects/1')).html;
  out.invite = (await c.get('/projects/1/invite')).html;
  await zoo!.close();
  zoo = undefined;
  return out;
}

describe('zoo', () => {
  it('parses ZOO_DEFECTS and rejects unknown ids', () => {
    expect(parseDefects('dead-button, jargon-label')).toEqual(['dead-button', 'jargon-label']);
    expect(parseDefects(undefined)).toEqual([]);
    expect(() => parseDefects('nope')).toThrow(/Unknown zoo defect/);
  });

  it('reports active defects', async () => {
    const c = await start(['slow-endpoint', 'hidden-step']);
    expect(JSON.parse((await c.get('/__zoo/defects')).html)).toEqual([
      'slow-endpoint',
      'hidden-step',
    ]);
  });

  it('completes the clean flow', async () => {
    const c = await start();
    expect((await c.get('/')).html).toContain('Sign up');
    expect((await signUp(c)).location).toBe('/dashboard');
    expect((await c.get('/dashboard')).html).toContain('Create project');
    expect((await c.post('/projects', { name: 'Apollo', description: 'Moon' })).location).toBe(
      '/projects/1',
    );
    expect((await c.get('/projects/1')).html).toContain('Invite teammate');
    const inv = await c.post('/projects/1/invite', { email: 'bo@example.com' });
    expect((await c.get(inv.location!)).html).toContain('Invitation sent to bo@example.com');
  });

  it('shows visible errors on the clean build', async () => {
    const c = await start();
    const bad = await c.post('/signup', { name: '', email: 'x', password: '1' });
    expect(bad.html).toContain('Please enter your name.');
    expect(bad.html).toContain('Password must be at least 8 characters.');
  });

  it('resets data', async () => {
    const c = await start();
    await signUp(c);
    await fetch(zoo!.url + '/__zoo/reset', { method: 'POST' });
    expect((await c.get('/dashboard')).status).toBe(303);
  });

  const pageOf: Record<DefectId, string[]> = {
    'below-fold-submit': ['signup'],
    'jargon-label': ['dashboard'],
    'dead-button': ['signup'],
    'silent-form-error': ['newProject', 'emptyProject'],
    'misleading-link': ['dashboard', 'newProject', 'emptyProject', 'project', 'invite'],
    'slow-endpoint': [],
    'tiny-tap-target': ['landing'],
    'hidden-step': ['project'],
  };

  it('each defect changes only its own pages', async () => {
    const clean = await flowPages([]);
    for (const id of DEFECT_IDS) {
      const pages = await flowPages([id]);
      for (const [name, html] of Object.entries(pages)) {
        const expectChange = pageOf[id].includes(name);
        // dead-button makes signup fail in a browser, but the HTML POST still works.
        expect(html !== clean[name], `${id} on ${name}`).toBe(expectChange);
      }
    }
  });

  it('defects are visible', async () => {
    const d = await flowPages([...DEFECT_IDS]);
    expect(d.signup).toContain('type="button">Create account');
    expect(d.signup).toContain('long-intro');
    expect(d.dashboard).toContain('Provision tenant workspace');
    expect(d.dashboard).toContain('href="/pricing">Invite your team');
    expect(d.emptyProject).not.toContain('role="alert"');
    expect(d.landing).toContain('tiny-on-mobile');
    expect(d.project).toContain('<details class="menu">');
  });

  it('slow-endpoint delays project creation', async () => {
    zoo = await startZoo({ port: 0, defects: ['slow-endpoint'], slowMs: 300 });
    const c = new Client(zoo.url);
    await signUp(c);
    const t0 = Date.now();
    await c.post('/projects', { name: 'A', description: 'B' });
    expect(Date.now() - t0).toBeGreaterThanOrEqual(290);
  });
});
