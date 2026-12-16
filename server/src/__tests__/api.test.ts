/**
 * API integration tests.
 *
 * Tests the Express app layer — routes, middleware, auth flow, RBAC,
 * error handling — without touching a real database (Prisma is mocked).
 *
 * Run via:  npx tsx src/__tests__/run-tests.ts
 *
 * Note: Environment variables must be set before this module is loaded.
 * The run-tests.ts bootstrap handles this.
 */
import assert from 'node:assert/strict';
import http from 'node:http';

import jwt from 'jsonwebtoken';

import { createApp } from '../app';
import { prisma } from '../lib/prisma';
import { EmailNotificationProvider } from '../services/emailService';

const realSendEmail = EmailNotificationProvider.prototype.sendEmail;

// ── Prisma mock helpers ──────────────────────────────────────────────────────
// We override methods on the real prisma singleton so routes that import it
// receive our stubs. Each test sets up the stubs it needs.
type PrismaArgs = Record<string, unknown>;
type AsyncFn = (...args: PrismaArgs[]) => Promise<unknown>;

function stub(model: string, method: string, fn: AsyncFn) {
  (prisma as unknown as Record<string, Record<string, AsyncFn>>)[model][method] = fn;
}

function resetStubs() {
  const defaults: Record<string, AsyncFn> = {
    findUnique: async () => null,
    findFirst: async () => null,
    findMany: async () => [],
    create: async (args: PrismaArgs) => ({
      id: 'mock-id',
      ...(args.data as Record<string, unknown>),
    }),
    update: async (args: PrismaArgs) => ({
      id: 'mock-id',
      ...(args.data as Record<string, unknown>),
    }),
    updateMany: async () => ({ count: 0 }),
    delete: async () => ({ id: 'mock-id' }),
    deleteMany: async () => ({ count: 0 }),
    count: async () => 0,
    aggregate: async () => ({ _avg: {} }),
    groupBy: async () => [],
    upsert: async (args: PrismaArgs) => ({
      id: 'mock-id',
      ...(args.create as Record<string, unknown>),
    }),
  };
  const models = Object.keys(prisma).filter(
    (k) =>
      typeof (prisma as Record<string, unknown>)[k] === 'object' &&
      (prisma as Record<string, Record<string, unknown>>)[k]?.findMany,
  );
  for (const m of models) {
    for (const [method, fn] of Object.entries(defaults)) {
      stub(m, method, fn);
    }
  }
  // Ensure passwordResetCode is stubbed even if the Prisma client hasn't been
  // regenerated to include the new model (e.g. in sandboxes without network).
  const prismaAny = prisma as unknown as Record<string, Record<string, AsyncFn>>;
  if (
    !Object.prototype.hasOwnProperty.call(prismaAny, 'passwordResetCode') ||
    !prismaAny.passwordResetCode
  ) {
    prismaAny.passwordResetCode = {};
  }
  const fallback: Record<string, AsyncFn> = {
    findUnique: async () => null,
    findFirst: async () => null,
    findMany: async () => [],
    create: async (args: PrismaArgs) => ({
      id: 'mock-code-id',
      ...(args.data as Record<string, unknown>),
    }),
    update: async (args: PrismaArgs) => ({
      id: 'mock-code-id',
      ...(args.data as Record<string, unknown>),
    }),
    updateMany: async () => ({ count: 0 }),
  };
  for (const [method, fn] of Object.entries(fallback)) {
    stub('passwordResetCode', method, fn);
  }
}

// ── HTTP test helper (zero-dep, supertest-like) ──────────────────────────────
interface TestResponse {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: unknown;
  text: string;
}

interface TestRequest {
  set(name: string, value: string): TestRequest;
  auth(token: string): TestRequest;
  send(data: unknown): TestRequest;
  expect(status: number): Promise<TestResponse>;
  /** Perform the request without asserting a status — for tests that inspect it. */
  raw(): Promise<TestResponse>;
}

let requestNo = 0;
function request(app: ReturnType<typeof createApp>) {
  function makeReq(method: string, path: string): TestRequest {
    // Each request comes from its own address, so the login rate limit stays out of the way.
    requestNo += 1;
    const headers: Record<string, string> = {
      'X-Forwarded-For': `10.0.${requestNo >> 8}.${requestNo & 255}`,
    };
    let body: unknown;
    const chain: TestRequest = {
      set(name: string, value: string) {
        headers[name] = value;
        return chain;
      },
      auth(token: string) {
        headers['Authorization'] = `Bearer ${token}`;
        return chain;
      },
      send(data: unknown) {
        body = data;
        headers['Content-Type'] = 'application/json';
        return chain;
      },
      async raw(): Promise<TestResponse> {
        return new Promise((resolve, reject) => {
          const server = app.listen(0);
          const addr = server.address() as { port: number };
          const req = http.request(
            {
              hostname: '127.0.0.1',
              port: addr.port,
              path,
              method: method.toUpperCase(),
              headers,
            },
            (res) => {
              const chunks: Buffer[] = [];
              res.on('data', (c: Buffer) => chunks.push(c));
              res.on('end', () => {
                server.close();
                const text = Buffer.concat(chunks).toString();
                let parsed: unknown;
                try {
                  parsed = JSON.parse(text);
                } catch {
                  parsed = text;
                }
                resolve({
                  status: res.statusCode!,
                  headers: res.headers as Record<string, string | string[]>,
                  body: parsed,
                  text,
                });
              });
            },
          );
          req.on('error', (e) => {
            server.close();
            reject(e);
          });
          if (body !== undefined) req.write(typeof body === 'string' ? body : JSON.stringify(body));
          req.end();
        });
      },
      async expect(status: number): Promise<TestResponse> {
        const result = await chain.raw();
        assert.equal(
          result.status,
          status,
          `Expected ${status} got ${result.status}: ${result.text.slice(0, 200)}`,
        );
        return result;
      },
    };
    return chain;
  }
  return {
    get: (p: string) => makeReq('GET', p),
    post: (p: string) => makeReq('POST', p),
    patch: (p: string) => makeReq('PATCH', p),
    put: (p: string) => makeReq('PUT', p),
    delete: (p: string) => makeReq('DELETE', p),
  };
}

// ── Token helper ─────────────────────────────────────────────────────────────
function signToken(user: { id: string; email: string; name: string; role: string }) {
  return jwt.sign(
    { sub: user.id, email: user.email, name: user.name, role: user.role },
    process.env.JWT_ACCESS_SECRET!,
    { expiresIn: '15m' },
  );
}

// ── Test users ───────────────────────────────────────────────────────────────
const users = {
  admin: { id: 'admin-001', email: 'admin@test.rw', name: 'Test Admin', role: 'ADMIN' },
  teacher: { id: 'teacher-001', email: 'teacher@test.rw', name: 'Test Teacher', role: 'TEACHER' },
  student: { id: 'student-001', email: 'student@test.rw', name: 'Test Student', role: 'STUDENT' },
  parent: { id: 'parent-001', email: 'parent@test.rw', name: 'Test Parent', role: 'PARENT' },
};

// ── Tests ────────────────────────────────────────────────────────────────────
export async function runApiTests() {
  const app = createApp();
  const api = request(app);
  let passed = 0;
  let failed = 0;
  const failures: string[] = [];

  async function t(name: string, fn: () => Promise<void>) {
    resetStubs();
    try {
      await fn();
      passed++;
      console.log(`  ✓ ${name}`);
    } catch (e) {
      failed++;
      failures.push(name);
      console.log(`  ✗ ${name}`);
      console.log(`    ${(e as Error).message.split('\n')[0]}`);
    }
  }

  console.log('📡 API integration tests\n');

  // ── Health & metadata ────────────────────────────────────────────────────
  console.log('── Health & Info ──');

  await t('GET /api/health → 200 ok', async () => {
    const res = await api.get('/api/health').expect(200);
    const body = res.body as { status: string; service: string };
    assert.equal(body.status, 'ok');
    assert.equal(body.service, 'school-grading-api');
  });

  await t('GET /api → metadata with swagger docs links', async () => {
    const res = await api.get('/api').expect(200);
    const body = res.body as { swaggerDocs: string; openapiSpec: string };
    assert.equal(body.swaggerDocs, '/api/docs');
    assert.equal(body.openapiSpec, '/api/docs/openapi.json');
  });

  // ── OpenAPI / Swagger docs ───────────────────────────────────────────────
  console.log('\n── OpenAPI Docs ──');

  await t('GET /api/docs → Swagger UI HTML', async () => {
    const res = await api.get('/api/docs').expect(200);
    assert.ok(res.text.includes('swagger-ui'), 'Should reference swagger-ui');
    assert.ok(res.text.includes('School Grading System'), 'Should contain app name');
  });

  await t('GET /api/docs/openapi.json → valid OpenAPI 3.0.3 spec', async () => {
    const res = await api.get('/api/docs/openapi.json').expect(200);
    const spec = res.body as {
      openapi: string;
      info: { title: string };
      paths: Record<string, unknown>;
      tags: { name: string }[];
    };
    assert.equal(spec.openapi, '3.0.3');
    assert.equal(spec.info.title, 'School Grading System API');
    assert.ok(
      Object.keys(spec.paths).length > 20,
      `>20 paths expected, got ${Object.keys(spec.paths).length}`,
    );
    assert.ok(spec.tags.length >= 10, `≥10 tag groups, got ${spec.tags.length}`);
  });

  await t('OpenAPI spec covers all endpoint modules', async () => {
    const res = await api.get('/api/docs/openapi.json').expect(200);
    const paths = Object.keys((res.body as { paths: Record<string, unknown> }).paths);
    for (const mod of [
      'auth',
      'students',
      'teachers',
      'grades',
      'analytics',
      'report-cards',
      'notifications',
      'admin',
    ]) {
      assert.ok(
        paths.some((p) => p.includes(mod)),
        `Missing: ${mod}`,
      );
    }
  });

  await t('OpenAPI spec has Bearer JWT security scheme', async () => {
    const res = await api.get('/api/docs/openapi.json').expect(200);
    const schemes = (
      res.body as {
        components: { securitySchemes: Record<string, { type: string; scheme: string }> };
      }
    ).components.securitySchemes;
    assert.equal(schemes.bearerAuth.type, 'http');
    assert.equal(schemes.bearerAuth.scheme, 'bearer');
  });

  await t('OpenAPI spec includes request/response examples', async () => {
    const res = await api.get('/api/docs/openapi.json').expect(200);
    const spec = res.body as {
      paths: Record<
        string,
        Record<
          string,
          {
            requestBody?: { content?: Record<string, { example?: unknown }> };
            responses?: Record<string, { content?: Record<string, { example?: unknown }> }>;
          }
        >
      >;
    };
    assert.ok(
      spec.paths['/api/auth/login']?.post?.requestBody?.content?.['application/json']?.example,
      'Login should have example',
    );
  });

  // ── Auth ─────────────────────────────────────────────────────────────────
  console.log('\n── Auth ──');

  await t('GET /api/auth/me → 401 without token', async () => {
    await api.get('/api/auth/me').expect(401);
  });

  await t('GET /api/auth/me → 401 with invalid token', async () => {
    const res = await api.get('/api/auth/me').set('Authorization', 'Bearer bad-token').expect(401);
    assert.equal((res.body as { error: { code: string } }).error.code, 'INVALID_TOKEN');
  });

  await t('POST /api/auth/login → 401 for wrong credentials', async () => {
    stub('user', 'findUnique', async () => null);
    const res = await api
      .post('/api/auth/login')
      .send({ email: 'wrong@x.com', password: 'wrong' })
      .expect(401);
    assert.equal((res.body as { error: { code: string } }).error.code, 'INVALID_CREDENTIALS');
  });

  await t('POST /api/auth/login → 422 for invalid email', async () => {
    await api.post('/api/auth/login').send({ email: 'bad', password: 'test' }).expect(422);
  });

  await t('POST /api/auth/login → 422 for missing fields', async () => {
    await api.post('/api/auth/login').send({}).expect(422);
  });

  await t('POST /api/auth/refresh → 422 for empty body', async () => {
    await api.post('/api/auth/refresh').send({}).expect(422);
  });

  await t('POST /api/auth/logout → 200 even with unknown token', async () => {
    stub('refreshToken', 'updateMany', async () => ({ count: 0 }));
    const res = await api.post('/api/auth/logout').send({ refreshToken: 'some-token' }).expect(200);
    assert.equal((res.body as { success: boolean }).success, true);
  });

  await t('GET /api/auth/me → 200 with valid admin token', async () => {
    stub('user', 'findUnique', async () => ({
      id: users.admin.id,
      email: users.admin.email,
      name: users.admin.name,
      role: 'ADMIN',
      phone: null,
      isActive: true,
      lastLoginAt: null,
      createdAt: new Date().toISOString(),
      studentProfile: null,
      teacherProfile: null,
      parentProfile: null,
    }));
    const token = signToken(users.admin);
    const res = await api.get('/api/auth/me').auth(token).expect(200);
    assert.equal((res.body as { user: { role: string } }).user.role, 'ADMIN');
  });

  // ── Password reset ────────────────────────────────────────────────────────
  // A tiny in-memory stand-in for the code table, so limits are really exercised.
  type CodeRow = {
    id: string;
    userId: string;
    code: string;
    attempts: number;
    usedAt: Date | null;
    expiresAt: Date;
    createdAt: Date;
  };
  const resetSetup = (isActive = true) => {
    const rows: CodeRow[] = [];
    const sent: { to: string; text: string }[] = [];
    let passwordUpdates = 0;
    stub('user', 'findUnique', async (args: { where?: { email?: string } }) =>
      args.where?.email === users.admin.email
        ? { id: users.admin.id, email: users.admin.email, name: users.admin.name, isActive }
        : null,
    );
    stub('user', 'update', async () => {
      passwordUpdates++;
      return {};
    });
    stub('passwordResetCode', 'count', async () => rows.length);
    stub('passwordResetCode', 'create', async (args: { data?: Record<string, unknown> }) => {
      const row = {
        id: `c${rows.length}`,
        attempts: 0,
        usedAt: null,
        createdAt: new Date(),
        ...args.data,
      } as CodeRow;
      rows.push(row);
      return row;
    });
    stub(
      'passwordResetCode',
      'findFirst',
      async () => [...rows].reverse().find((r) => !r.usedAt && r.expiresAt > new Date()) ?? null,
    );
    stub('passwordResetCode', 'updateMany', async (args: Record<string, unknown>) => {
      const where = args.where as { id?: string; attempts?: { lt: number } };
      const data = args.data as { usedAt?: Date; attempts?: unknown };
      const hit = rows.filter(
        (r) =>
          !r.usedAt &&
          (!where.id || r.id === where.id) &&
          (!where.attempts || r.attempts < where.attempts.lt),
      );
      for (const r of hit) {
        if (data.usedAt) r.usedAt = data.usedAt;
        if (data.attempts) r.attempts += 1;
      }
      return { count: hit.length };
    });
    process.env.SMTP_HOST = 'smtp.test';
    process.env.SMTP_USER = 'test';
    process.env.EMAIL_FROM = 'office@school.rw';
    EmailNotificationProvider.prototype.sendEmail = async (o) => {
      sent.push({ to: o.to, text: o.text ?? '' });
      return { sent: true };
    };
    return { rows, sent, updates: () => passwordUpdates };
  };
  const codeIn = (text: string) => /\b\d{6}\b/.exec(text)![0];
  const forgot = (email: string) => api.post('/api/auth/forgot-password').send({ email });
  const reset = (code: string, newPassword = 'NewPassword1') =>
    api.post('/api/auth/reset-password').send({ email: users.admin.email, code, newPassword });

  await t('forgot-password → emails the code and never returns it', async () => {
    const { sent, rows } = resetSetup();
    const res = await forgot(users.admin.email).expect(200);
    assert.equal(sent.length, 1);
    assert.equal(sent[0]!.to, users.admin.email);
    const code = codeIn(sent[0]!.text);
    assert.ok(!res.text.includes(code), 'the response must not contain the code');
    assert.ok(!rows[0]!.code.includes(code), 'the code must not be stored in plain text');
  });

  await t('forgot-password → same answer for unknown and disabled accounts', async () => {
    const known = resetSetup();
    const a = await forgot(users.admin.email).expect(200);
    const b = await forgot('nobody@example.com').expect(200);
    assert.deepEqual(a.body, b.body);
    assert.equal(known.sent.length, 1);
    const disabled = resetSetup(false);
    const c = await forgot(users.admin.email).expect(200);
    assert.deepEqual(a.body, c.body);
    assert.equal(disabled.sent.length, 0);
  });

  await t('forgot-password → points to the school office when email is not set up', async () => {
    const { rows } = resetSetup();
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_USER;
    const res = await forgot(users.admin.email).expect(200);
    assert.equal((res.body as { delivery: string }).delivery, 'office');
    assert.equal(rows.length, 0);
  });

  await t('forgot-password → at most 3 codes per hour for one account', async () => {
    const { sent } = resetSetup();
    for (let i = 0; i < 5; i++) await forgot(users.admin.email).expect(200);
    assert.equal(sent.length, 3);
  });

  await t('reset-password → works once with the emailed code', async () => {
    const { sent, updates } = resetSetup();
    await forgot(users.admin.email).expect(200);
    const code = codeIn(sent[0]!.text);
    await reset(code).expect(200);
    assert.equal(updates(), 1);
    await reset(code).expect(400);
    assert.equal(updates(), 1);
  });

  await t('reset-password → five wrong guesses kill the code', async () => {
    const { sent, updates } = resetSetup();
    await forgot(users.admin.email).expect(200);
    const code = codeIn(sent[0]!.text);
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) await reset(wrong).expect(400);
    await reset(code).expect(400);
    assert.equal(updates(), 0);
  });

  await t('reset-password → an unknown account looks like a wrong code', async () => {
    resetSetup();
    const a = await reset('000000').expect(400);
    const b = await api
      .post('/api/auth/reset-password')
      .send({ email: 'nobody@example.com', code: '000000', newPassword: 'NewPassword1' })
      .expect(400);
    assert.deepEqual(a.body, b.body);
  });

  await t('reset-password → rejects a weak password', async () => {
    resetSetup();
    await reset('123456', 'short').expect(422);
  });
  delete process.env.SMTP_HOST;
  delete process.env.SMTP_USER;

  // ── Result breakdown and questions about marks ────────────────────────────
  {
    const student = { id: 'u-stu', email: 'stu@t.rw', name: 'Aline', role: 'STUDENT' };
    const stranger = { id: 'u-other', email: 'other@t.rw', name: 'Other', role: 'STUDENT' };
    const staff = { id: 'u-tea', email: 'tea@t.rw', name: 'Teacher', role: 'TEACHER' };
    const url = '/api/students/s1/results/mat/breakdown?semesterId=t2';
    const setup = (published = true, classSize = 8) => {
      const seen: { entryWhere?: Record<string, unknown> } = {};
      stub('studentProfile', 'findUnique', async () => ({ userId: student.id, parent: null }));
      stub('subjectResult', 'findUnique', async () => ({
        percentage: 70,
        isPublished: published,
        semester: { startDate: new Date() },
      }));
      stub('subjectResult', 'findFirst', async () => null);
      stub('subjectResult', 'aggregate', async () => ({
        _avg: { percentage: 61 },
        _count: { _all: classSize },
      }));
      stub('assessmentComponent', 'findMany', async () => [
        { id: 'c', name: 'CAT', type: 'CAT', weight: 50, maxScore: 100 },
        { id: 'f', name: 'Final', type: 'FINAL', weight: 50, maxScore: 100 },
      ]);
      stub('gradeEntry', 'findMany', async (args: Record<string, unknown>) => {
        seen.entryWhere = args.where as Record<string, unknown>;
        return [
          { componentId: 'c', score: 60, absence: null },
          { componentId: 'f', score: 80, absence: null },
        ];
      });
      stub('enrollment', 'findUnique', async () => ({ classId: 'k1' }));
      stub('markQuestion', 'findMany', async () => []);
      stub('markQuestion', 'findFirst', async () => null);
      return seen;
    };
    type Body = { components: { points: number }[]; classAverage: number | null; canAsk: boolean };

    await t('breakdown → student sees published parts that add up', async () => {
      const seen = setup();
      const body = (await api.get(url).auth(signToken(student)).expect(200)).body as Body;
      assert.deepEqual(
        body.components.map((c) => c.points),
        [30, 40],
      );
      assert.equal(body.classAverage, 61);
      assert.equal(body.canAsk, true);
      assert.equal(seen.entryWhere!.status, 'PUBLISHED');
    });
    await t('breakdown → hidden until published', async () => {
      setup(false);
      await api.get(url).auth(signToken(student)).expect(404);
    });
    await t('breakdown → 403 for another student', async () => {
      setup();
      await api.get(url).auth(signToken(stranger)).expect(403);
    });
    await t('breakdown → no class average for a very small class', async () => {
      setup(true, 4);
      const body = (await api.get(url).auth(signToken(student)).expect(200)).body as Body;
      assert.equal(body.classAverage, null);
    });

    const ask = {
      studentId: 's1',
      subjectId: 'mat',
      semesterId: 't2',
      message: 'My paper says 68, not 60',
    };
    const askSetup = () => {
      setup();
      const told: string[] = [];
      stub('subjectResult', 'findFirst', async () => ({
        subject: { name: 'Maths' },
        student: { user: { name: 'Aline' } },
      }));
      stub('teacherAssignment', 'findMany', async () => [{ teacher: { userId: staff.id } }]);
      stub('notification', 'createMany', async (args: Record<string, unknown>) => {
        told.push(...(args.data as { userId: string }[]).map((n) => n.userId));
        return { count: 1 };
      });
      return told;
    };
    await t('question → reaches the subject teacher', async () => {
      const told = askSetup();
      await api.post('/api/mark-questions').auth(signToken(student)).send(ask).expect(201);
      assert.deepEqual(told, [staff.id]);
    });
    await t('question → 403 about somebody else, or from staff', async () => {
      askSetup();
      await api.post('/api/mark-questions').auth(signToken(stranger)).send(ask).expect(403);
      await api.post('/api/mark-questions').auth(signToken(staff)).send(ask).expect(403);
    });
    await t('question → one at a time per subject', async () => {
      askSetup();
      stub('markQuestion', 'findFirst', async () => ({ id: 'q1' }));
      await api.post('/api/mark-questions').auth(signToken(student)).send(ask).expect(409);
    });
    await t('question → unpublished results cannot be asked about', async () => {
      askSetup();
      stub('subjectResult', 'findFirst', async () => null);
      await api.post('/api/mark-questions').auth(signToken(student)).send(ask).expect(404);
    });
    await t('reply → teachers only answer their own classes, once', async () => {
      askSetup();
      stub('markQuestion', 'findFirst', async () => null);
      await api
        .post('/api/mark-questions/q1/reply')
        .auth(signToken(staff))
        .send({ reply: 'Corrected' })
        .expect(404);
      stub('markQuestion', 'findFirst', async () => ({
        id: 'q1',
        askedById: 'x',
        subject: { name: 'Maths' },
      }));
      stub('markQuestion', 'updateMany', async () => ({ count: 0 }));
      await api
        .post('/api/mark-questions/q1/reply')
        .auth(signToken(staff))
        .send({ reply: 'Corrected' })
        .expect(409);
      await api
        .post('/api/mark-questions/q1/reply')
        .auth(signToken(student))
        .send({ reply: 'Corrected' })
        .expect(403);
    });
  }

  // ── Email delivery ────────────────────────────────────────────────────────
  {
    // The password reset tests above replace this.
    EmailNotificationProvider.prototype.sendEmail = realSendEmail;
    const realFetch = globalThis.fetch;
    const admin = signToken({ id: 'u-adm', email: 'adm@t.rw', name: 'Admin', role: 'ADMIN' });
    const keep = { ...process.env };
    const setup = (answer: (to: string) => { status: number; body: object }) => {
      delete process.env.SMTP_HOST;
      process.env.BREVO_API_KEY = 'key';
      process.env.EMAIL_FROM = 'School <office@school.rw>';
      const calls: { to: string; html: string; sender: { email: string } }[] = [];
      globalThis.fetch = (async (_url: string, init: { body: string }) => {
        const b = JSON.parse(init.body) as {
          to: { email: string }[];
          htmlContent: string;
          sender: { email: string };
        };
        calls.push({ to: b.to[0]!.email, html: b.htmlContent, sender: b.sender });
        const a = answer(b.to[0]!.email);
        return new Response(JSON.stringify(a.body), { status: a.status });
      }) as unknown as typeof fetch;
      const batches: { total: number; sent: number; error?: string }[] = [];
      stub('auditLog', 'create', async (args: Record<string, unknown>) => {
        const d = args.data as { action: string; metadata: (typeof batches)[0] };
        if (d.action === 'EMAIL_BATCH') batches.push(d.metadata);
        return {};
      });
      stub('schoolSetting', 'findUnique', async () => ({ name: 'Test <School>' }));
      stub('notification', 'createMany', async () => ({ count: 1 }));
      stub('user', 'findMany', async () =>
        ['a@x.rw', 'b@x.rw', 'c@demo.local'].map((email, i) => ({
          id: `u${i}`,
          email,
          name: '<b>N</b>',
        })),
      );
      return { calls, batches };
    };
    const broadcast = (extra = {}) =>
      api
        .post('/api/announcements/broadcast')
        .auth(admin)
        .send({ title: 'Hi', message: '<script>x</script>', audience: 'ALL', ...extra });
    const settle = () => new Promise((r) => setTimeout(r, 50));

    await t('email → announcement reaches real addresses, escaped', async () => {
      const { calls, batches } = setup(() => ({ status: 201, body: { messageId: '1' } }));
      const res = await broadcast().expect(200);
      await settle();
      assert.equal((res.body as { emailing: number }).emailing, 2);
      assert.deepEqual(calls.map((c) => c.to).sort(), ['a@x.rw', 'b@x.rw']);
      assert.equal(calls[0]!.sender.email, 'office@school.rw');
      assert.ok(!calls[0]!.html.includes('<script>') && !calls[0]!.html.includes('<b>N'));
      assert.equal(batches[0]!.sent, 2);
    });
    await t('email → one bad address does not stop the others', async () => {
      const { batches } = setup((to) =>
        to === 'a@x.rw'
          ? { status: 400, body: { message: 'email is not valid in to' } }
          : { status: 201, body: {} },
      );
      await broadcast().expect(200);
      await settle();
      assert.deepEqual([batches[0]!.sent, batches[0]!.total], [1, 2]);
      assert.match(batches[0]!.error!, /not valid/);
    });
    await t('email → a refused key is reported, never counted as sent', async () => {
      setup(() => ({ status: 401, body: { message: 'Key not found' } }));
      const res = await api
        .post('/api/admin/email/test')
        .auth(admin)
        .send({ to: 'me@x.rw' })
        .expect(200);
      const body = res.body as { sent: boolean; error: string };
      assert.equal(body.sent, false);
      assert.match(body.error, /refused the API key/);
    });
    await t('email → nothing is sent or claimed without a provider', async () => {
      const { calls } = setup(() => ({ status: 201, body: {} }));
      delete process.env.BREVO_API_KEY;
      const res = await broadcast().expect(200);
      assert.equal((res.body as { emailing: number }).emailing, 0);
      assert.equal(calls.length, 0);
    });
    await t('email → javascript: links are refused, test is ADMIN only', async () => {
      setup(() => ({ status: 201, body: {} }));
      await broadcast({ link: 'javascript:alert(1)' }).expect(422);
      const teacher = signToken({ id: 'u-tea', email: 'tea@t.rw', name: 'T', role: 'TEACHER' });
      await api.post('/api/admin/email/test').auth(teacher).send({ to: 'me@x.rw' }).expect(403);
    });
    globalThis.fetch = realFetch;
    process.env = keep;
  }

  // ── RBAC ─────────────────────────────────────────────────────────────────
  console.log('\n── RBAC / Permissions ──');

  const adminToken = signToken(users.admin);
  const teacherToken = signToken(users.teacher);
  const studentToken = signToken(users.student);
  const parentToken = signToken(users.parent);

  // Users: ADMIN only
  await t('GET /api/users → 403 for STUDENT', async () => {
    await api.get('/api/users').auth(studentToken).expect(403);
  });
  await t('GET /api/users → 403 for TEACHER', async () => {
    await api.get('/api/users').auth(teacherToken).expect(403);
  });
  await t('GET /api/users → 403 for PARENT', async () => {
    await api.get('/api/users').auth(parentToken).expect(403);
  });
  await t('GET /api/users → 200 for ADMIN', async () => {
    const res = await api.get('/api/users').auth(adminToken).expect(200);
    assert.ok(Array.isArray((res.body as { data: unknown[] }).data));
  });

  // Grades: TEACHER + ADMIN
  await t('GET /api/grades/grid → 403 for STUDENT', async () => {
    await api
      .get('/api/grades/grid?classId=c&subjectId=s&semesterId=sem')
      .auth(studentToken)
      .expect(403);
  });
  await t('GET /api/grades/grid → 403 for PARENT', async () => {
    await api
      .get('/api/grades/grid?classId=c&subjectId=s&semesterId=sem')
      .auth(parentToken)
      .expect(403);
  });
  await t('POST /api/grades/approve → 403 for TEACHER (admin-only)', async () => {
    await api
      .post('/api/grades/approve')
      .auth(teacherToken)
      .send({ classId: 'c', subjectId: 's', semesterId: 'sem' })
      .expect(403);
  });

  // Students: ADMIN + TEACHER
  await t('GET /api/students → 403 for PARENT', async () => {
    await api.get('/api/students').auth(parentToken).expect(403);
  });
  await t('GET /api/students → 200 for TEACHER', async () => {
    await api.get('/api/students').auth(teacherToken).expect(200);
  });

  // Admin: ADMIN only
  await t('GET /api/admin/audit-logs → 403 for TEACHER', async () => {
    await api.get('/api/admin/audit-logs').auth(teacherToken).expect(403);
  });
  await t('GET /api/admin/audit-logs → 200 for ADMIN', async () => {
    await api.get('/api/admin/audit-logs').auth(adminToken).expect(200);
  });

  // School: public endpoint works without auth
  await t('GET /api/school/public → 200 without auth', async () => {
    stub('schoolSetting', 'findUnique', async () => ({
      id: 'school',
      name: 'Test School',
      motto: 'Test',
      studentIdPrefix: 'SGS',
      badgeData: null,
      badgeMime: null,
      updatedAt: new Date().toISOString(),
    }));
    stub('academicYear', 'findFirst', async () => ({ name: '2024-2025' }));
    const res = await api.get('/api/school/public').expect(200);
    assert.equal((res.body as { name: string }).name, 'Test School');
  });

  await t('PATCH /api/school/settings → 403 for TEACHER', async () => {
    await api.patch('/api/school/settings').auth(teacherToken).send({ name: 'X' }).expect(403);
  });

  // Report cards generate: ADMIN only
  await t('POST /api/report-cards/generate → 403 for TEACHER', async () => {
    await api
      .post('/api/report-cards/generate')
      .auth(teacherToken)
      .send({ classId: 'c', semesterId: 'sem' })
      .expect(403);
  });

  // Analytics: ADMIN + TEACHER
  await t('GET /api/analytics/dashboard → 403 for STUDENT', async () => {
    await api.get('/api/analytics/dashboard').auth(studentToken).expect(403);
  });
  await t('GET /api/analytics/dashboard → 403 for PARENT', async () => {
    await api.get('/api/analytics/dashboard').auth(parentToken).expect(403);
  });

  // Grade scales: any auth can GET, only ADMIN can POST
  await t('GET /api/grade-scales → 200 for STUDENT', async () => {
    await api.get('/api/grade-scales').auth(studentToken).expect(200);
  });
  await t('POST /api/grade-scales → 403 for TEACHER', async () => {
    await api
      .post('/api/grade-scales')
      .auth(teacherToken)
      .send({ name: 'x', bands: [] })
      .expect(403);
  });

  // ── Grade workflow ───────────────────────────────────────────────────────
  console.log('\n── Grade Workflow Validation ──');

  await t('POST /api/grades/entry → 422 missing semesterId', async () => {
    await api
      .post('/api/grades/entry')
      .auth(teacherToken)
      .send({ classId: 'c', subjectId: 's' })
      .expect(422);
  });
  await t('POST /api/grades/submit → 422 missing fields', async () => {
    await api.post('/api/grades/submit').auth(teacherToken).send({ classId: 'c' }).expect(422);
  });
  await t('POST /api/grades/publish → 422 empty body', async () => {
    await api.post('/api/grades/publish').auth(adminToken).send({}).expect(422);
  });
  await t('POST /api/grades/unlock → 200 when "to" omitted (defaults to SUBMITTED)', async () => {
    // The "to" field has .default('SUBMITTED'), so omitting it is valid.
    stub('enrollment', 'findMany', async () => []);
    stub('gradeEntry', 'updateMany', async () => ({ count: 0 }));
    stub('subjectResult', 'updateMany', async () => ({ count: 0 }));
    stub('subject', 'findUnique', async () => ({ name: 'Math', code: 'MATH' }));
    stub('classRoom', 'findUnique', async () => ({ name: 'S5', stream: 'A' }));
    stub('user', 'findMany', async () => []);
    stub('notification', 'createMany', async () => ({ count: 0 }));
    await api
      .post('/api/grades/unlock')
      .auth(adminToken)
      .send({ classId: 'c', subjectId: 's', semesterId: 'sem' })
      .expect(200);
  });
  await t('POST /api/grades/unlock → 422 invalid "to"', async () => {
    await api
      .post('/api/grades/unlock')
      .auth(adminToken)
      .send({ classId: 'c', subjectId: 's', semesterId: 'sem', to: 'INVALID' })
      .expect(422);
  });
  await t('GET /api/grades/grid → 422 missing query params', async () => {
    await api.get('/api/grades/grid?classId=c').auth(teacherToken).expect(422);
  });
  await t('POST /api/grades/entry → 422 empty entries array', async () => {
    await api
      .post('/api/grades/entry')
      .auth(teacherToken)
      .send({ classId: 'c', subjectId: 's', semesterId: 'sem', entries: [] })
      .expect(422);
  });

  // ── Notifications ────────────────────────────────────────────────────────
  console.log('\n── Notifications ──');

  await t('GET /api/notifications → 401 without token', async () => {
    await api.get('/api/notifications').expect(401);
  });
  await t('GET /api/notifications → 200 for STUDENT', async () => {
    const res = await api.get('/api/notifications').auth(studentToken).expect(200);
    assert.ok(Array.isArray((res.body as { data: unknown[] }).data));
  });
  await t('DELETE /api/notifications → 200', async () => {
    stub('notification', 'deleteMany', async () => ({ count: 5 }));
    const res = await api.delete('/api/notifications').auth(studentToken).expect(200);
    assert.equal((res.body as { success: boolean }).success, true);
  });

  // ── Announcements ────────────────────────────────────────────────────────
  console.log('\n── Announcements ──');

  await t('POST /api/announcements/broadcast → mounted (not 404)', async () => {
    const res = await api
      .post('/api/announcements/broadcast')
      .auth(adminToken)
      .send({ title: 'Hi', message: 'Everyone', audience: 'ALL' })
      .raw();
    assert.notEqual(res.status, 404);
  });
  await t('POST /api/announcements/broadcast → 200 for ADMIN', async () => {
    stub('notification', 'createMany', async () => ({ count: 3 }));
    const res = await api
      .post('/api/announcements/broadcast')
      .auth(adminToken)
      .send({ title: 'Hi', message: 'Everyone', audience: 'ALL' })
      .expect(200);
    assert.equal((res.body as { success: boolean }).success, true);
  });
  await t('POST /api/announcements/broadcast → 401 without token', async () => {
    await api.post('/api/announcements/broadcast').send({ title: 'a', message: 'b' }).expect(401);
  });
  await t('POST /api/announcements/broadcast → 403 for TEACHER', async () => {
    await api
      .post('/api/announcements/broadcast')
      .auth(teacherToken)
      .send({ title: 'a', message: 'b' })
      .expect(403);
  });
  await t('POST /api/announcements/broadcast → 422 for empty title/message', async () => {
    await api
      .post('/api/announcements/broadcast')
      .auth(adminToken)
      .send({ title: '', message: '' })
      .expect(422);
  });
  await t('GET /api/announcements → 200 for ADMIN', async () => {
    const res = await api.get('/api/announcements').auth(adminToken).expect(200);
    assert.ok(Array.isArray((res.body as { data: unknown[] }).data));
  });

  // ── Error handling ───────────────────────────────────────────────────────
  console.log('\n── Error Handling ──');

  await t('Unknown route → 404 with envelope', async () => {
    const res = await api.get('/api/nonexistent').expect(404);
    const body = res.body as {
      error: { code: string; message: string; details?: { path?: string } };
    };
    assert.equal(body.error.code, 'NOT_FOUND');
    // The 404 must name the method + path that missed so it is debuggable.
    assert.match(body.error.message, /GET \/api\/nonexistent/);
    assert.equal(body.error.details?.path, '/api/nonexistent');
  });

  await t('Validation error → 422 with VALIDATION_ERROR', async () => {
    const res = await api.post('/api/auth/login').send({ email: 'bad', password: '' }).expect(422);
    assert.equal((res.body as { error: { code: string } }).error.code, 'VALIDATION_ERROR');
  });

  // ── Summary ──────────────────────────────────────────────────────────────
  console.log(`\n${'─'.repeat(50)}`);
  console.log(`  API tests: ${passed} passed, ${failed} failed, ${passed + failed} total`);
  if (failed > 0) {
    for (const f of failures) console.log(`    ✗ ${f}`);
    throw new Error(`${failed} API test(s) failed`);
  }
  console.log('  ✅ All API tests passed');
}
