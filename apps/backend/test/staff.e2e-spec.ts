import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { InboxMailer, STAFF_PASSWORD, inviteToken } from './invites';

// Staff v2 (T41) against a real database: invite by link, accept, remove.
const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'Correct-Horse-42';
type Jar = Record<string, string>;

function cookiesOf(res: request.Response, into: Jar = {}): Jar {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  for (const line of raw ?? []) {
    const [pair] = line.split(';');
    const eq = pair.indexOf('=');
    const value = pair.slice(eq + 1);
    if (value) into[pair.slice(0, eq)] = value;
    else delete into[pair.slice(0, eq)];
  }
  return into;
}

const cookieHeader = (jar: Jar) =>
  Object.entries(jar)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');

suite('Staff (e2e, real Postgres)', () => {
  jest.setTimeout(60_000);
  let app: INestApplication<App>;
  let db: DataSource;
  const mailer = new InboxMailer();
  let seq = 0;
  let ipSeq = 0;
  const email = () => `staff-${Date.now()}-${seq++}@e2e.luxa.test`;
  const ip = () => `10.8.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.DB_MANUAL_INIT = 'false';
    /* eslint-disable @typescript-eslint/no-require-imports */
    const { AppModule } =
      require('../src/app.module') as typeof import('../src/app.module');
    const { configureApp } =
      require('../src/bootstrap') as typeof import('../src/bootstrap');
    const { MAILER } =
      require('../src/mail/mailer') as typeof import('../src/mail/mailer');
    /* eslint-enable @typescript-eslint/no-require-imports */
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MAILER)
      .useValue(mailer)
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    db = app.get(DataSource);
    await db.runMigrations();
  }, 60_000);

  afterAll(async () => {
    await app?.close();
  });

  const http = () => request(app.getHttpServer());
  const call = (method: string, path: string, jar: Jar) => {
    const verb = method.toLowerCase() as 'get' | 'post' | 'patch' | 'delete';
    const req = http()
      [verb](path)
      .set('Origin', ORIGIN)
      .set('X-Forwarded-For', ip())
      .set('Cookie', cookieHeader(jar));
    return jar.luxa_csrf ? req.set('x-csrf-token', jar.luxa_csrf) : req;
  };

  /** Every response body and email the flow produced, as one string. */
  const transcript: string[] = [];
  const record = (res: request.Response) => {
    transcript.push(JSON.stringify(res.body));
    return res;
  };

  async function owner() {
    const res = await call('POST', '/auth/register', {})
      .send({
        email: email(),
        password: PASSWORD,
        firstName: 'Ada',
        lastName: 'Obi',
        businessName: 'Staff Shop',
      })
      .expect(201);
    return {
      jar: cookiesOf(res),
      id: (res.body as { user: { id: string } }).user.id,
    };
  }

  async function invite(jar: Jar, name = 'Kemi Cashier') {
    const res = record(
      await call('POST', '/staff/invites', jar)
        .send({ email: email(), name, role: 'cashier' })
        .expect(201),
    );
    return res.body as { id: string; email: string; status: string };
  }

  const accept = (address: string, name = 'Kemi Cashier') =>
    call('POST', '/staff/invites/accept', {}).send({
      token: inviteToken(mailer, address),
      name,
      password: STAFF_PASSWORD,
    });

  it('invites by link; the invitee sets a password and is signed in', async () => {
    const a = await owner();
    const sent = await invite(a.jar);
    expect(sent.status).toBe('invited');

    // A pending invitee cannot sign in, whatever they try.
    await call('POST', '/auth/login', {})
      .send({ email: sent.email, password: STAFF_PASSWORD })
      .expect(401);

    const joined = record(await accept(sent.email).expect(200));
    const jar = cookiesOf(joined);
    const me = record(await call('GET', '/auth/me', jar).expect(200));
    expect(me.body).toMatchObject({ email: sent.email, role: 'cashier' });

    // The link works once.
    await accept(sent.email).expect(400);
    // And their own password now works.
    await call('POST', '/auth/login', {})
      .send({ email: sent.email, password: STAFF_PASSWORD })
      .expect(200);

    const list = record(await call('GET', '/staff', a.jar).expect(200));
    const row = (
      list.body as {
        data: Array<{ id: string; status: string; todaySales: object }>;
      }
    ).data.find((m) => m.id === sent.id);
    expect(row).toMatchObject({
      status: 'active',
      todaySales: { count: 0, total: 0 },
    });
  });

  it('resends (killing the old link) and cancels pending invites', async () => {
    const a = await owner();
    const sent = await invite(a.jar);
    const first = inviteToken(mailer, sent.email);
    record(
      await call('POST', `/staff/invites/${sent.id}/resend`, a.jar).expect(200),
    );
    expect(inviteToken(mailer, sent.email)).not.toBe(first);
    await call('POST', '/staff/invites/accept', {})
      .send({ token: first, name: 'Kemi', password: STAFF_PASSWORD })
      .expect(400);

    await call('DELETE', `/staff/invites/${sent.id}`, a.jar).expect(200);
    await accept(sent.email).expect(400);
    await call('GET', `/staff/${sent.id}`, a.jar).expect(404);
  });

  it('removes a member: their open session gets 401 next request, history stays', async () => {
    const a = await owner();
    const sent = await invite(a.jar);
    const cashier = cookiesOf(await accept(sent.email).expect(200));
    await call('GET', '/auth/me', cashier).expect(200);

    const sessions = record(
      await call('GET', `/staff/${sent.id}/sessions`, a.jar).expect(200),
    );
    expect((sessions.body as unknown[]).length).toBeGreaterThan(0);

    await call('DELETE', `/staff/${sent.id}`, a.jar).expect(200);
    await call('GET', '/auth/me', cashier).expect(401);
    await call('POST', '/auth/refresh', cashier).expect(401);
    await call('POST', '/auth/login', {})
      .send({ email: sent.email, password: STAFF_PASSWORD })
      .expect(401);

    // Hidden from the team list, but the row is kept for history.
    const list = await call('GET', '/staff', a.jar).expect(200);
    expect(
      (list.body as { data: Array<{ id: string }> }).data.map((m) => m.id),
    ).not.toContain(sent.id);
    const [row] = await db.query<Array<{ removedAt: Date | null }>>(
      `SELECT "removedAt" FROM "team_members" WHERE "id" = $1`,
      [sent.id],
    );
    expect(row.removedAt).not.toBeNull();

    // They can be invited back, reusing the same row.
    const again = record(
      await call('POST', '/staff/invites', a.jar)
        .send({ email: sent.email, name: 'Kemi Again', role: 'cashier' })
        .expect(201),
    );
    expect((again.body as { id: string }).id).toBe(sent.id);
  });

  it('signs a member out of one device or all of them', async () => {
    const a = await owner();
    const sent = await invite(a.jar);
    const first = cookiesOf(await accept(sent.email).expect(200));
    const second = cookiesOf(
      await call('POST', '/auth/login', {})
        .send({ email: sent.email, password: STAFF_PASSWORD })
        .expect(200),
    );
    const sessions = (
      await call('GET', `/staff/${sent.id}/sessions`, a.jar).expect(200)
    ).body as Array<{ id: string }>;
    expect(sessions.length).toBe(2);

    await call(
      'DELETE',
      `/staff/${sent.id}/sessions/${sessions[0].id}`,
      a.jar,
    ).expect(200);
    await call(
      'DELETE',
      `/staff/${sent.id}/sessions/${randomUUID()}`,
      a.jar,
    ).expect((res) => expect([200, 404]).toContain(res.status));
    await call('DELETE', `/staff/${sent.id}/sessions`, a.jar).expect(200);
    await call('GET', '/auth/me', first).expect(401);
    await call('GET', '/auth/me', second).expect(401);
  });

  it('never returns or emails a plaintext password', () => {
    const emails = mailer.sent
      .filter((m) => m.kind === 'staff-invite')
      .map((m) => `${m.subject}\n${m.text}\n${m.html ?? ''}`);
    expect(emails.length).toBeGreaterThan(0);
    for (const text of [...transcript, ...emails]) {
      expect(text).not.toContain(STAFF_PASSWORD);
      expect(text).not.toMatch(/temporary\s*password/i);
      expect(text).not.toMatch(/"password"\s*:/i);
    }
  });
});
