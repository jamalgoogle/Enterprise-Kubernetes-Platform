'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp, seedAdmin } = require('../src/app');
const { createLogger } = require('../src/logger');
const { createMetrics } = require('../src/metrics');
const { AppError } = require('../src/errors');

const config = { jwtSecret: 's3cret-for-tests', jwtIssuer: 'test', jwtTtl: '1h', internalToken: 'internal-token', bcryptRounds: 4, adminEmail: 'admin@example.com', adminPassword: 'AdminPass123' };

function fakeRepo() {
  const users = [];
  return {
    users,
    async create(u) {
      if (users.some((x) => x.email === u.email)) throw new AppError(409, 'Email already registered', 'email_taken');
      const user = { id: users.length + 1, ...u };
      users.push(user);
      return user;
    },
    async findByEmail(e) { return users.find((u) => u.email === e); },
    async findById(id) { return users.find((u) => u.id === id); },
    async ping() {},
  };
}

async function withServer(fn, repo = fakeRepo()) {
  const logger = createLogger('test', 'error');
  const app = createApp({ config, logger, metrics: createMetrics('test'), repo, lifecycle: { shuttingDown: false } });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (path, { method = 'GET', body, headers = {} } = {}) =>
    fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', 'x-internal-token': 'internal-token', ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
  try { await fn(call, repo); } finally { server.close(); }
}

test('health endpoints need no credentials', async () => {
  await withServer(async (call) => {
    assert.equal((await call('/healthz', { headers: { 'x-internal-token': '' } })).status, 200);
    assert.equal((await call('/readyz', { headers: { 'x-internal-token': '' } })).status, 200);
  });
});

test('requests without the internal token are rejected', async () => {
  await withServer(async (call) => {
    const res = await call('/login', { method: 'POST', body: {}, headers: { 'x-internal-token': 'wrong' } });
    assert.equal(res.status, 401);
  });
});

test('register, duplicate register, login and /me', async () => {
  await withServer(async (call, repo) => {
    const reg = await call('/register', { method: 'POST', body: { email: 'A@Example.com', password: 'password123', name: 'Ann' } });
    assert.equal(reg.status, 201);
    const body = await reg.json();
    assert.equal(body.user.email, 'a@example.com');
    assert.equal(body.user.role, 'customer');
    assert.equal(body.user.passwordHash, undefined);
    assert.notEqual(repo.users[0].passwordHash, 'password123');

    const dup = await call('/register', { method: 'POST', body: { email: 'a@example.com', password: 'password123', name: 'Ann' } });
    assert.equal(dup.status, 409);

    const bad = await call('/login', { method: 'POST', body: { email: 'a@example.com', password: 'nope-nope' } });
    assert.equal(bad.status, 401);

    const login = await call('/login', { method: 'POST', body: { email: 'a@example.com', password: 'password123' } });
    assert.equal(login.status, 200);
    assert.ok((await login.json()).token.split('.').length === 3);

    const me = await call('/me', { headers: { 'x-user-id': '1', 'x-user-role': 'customer' } });
    assert.equal((await me.json()).user.name, 'Ann');
    assert.equal((await call('/me')).status, 401);
  });
});

test('validation errors return 400', async () => {
  await withServer(async (call) => {
    assert.equal((await call('/register', { method: 'POST', body: { email: 'bad', password: 'password123', name: 'x' } })).status, 400);
    assert.equal((await call('/register', { method: 'POST', body: { email: 'a@b.co', password: 'short', name: 'x' } })).status, 400);
  });
});

test('admin seeding is idempotent and creates an admin role', async () => {
  const repo = fakeRepo();
  const logger = createLogger('test', 'error');
  await seedAdmin({ config, repo, logger });
  await seedAdmin({ config, repo, logger });
  assert.equal(repo.users.length, 1);
  assert.equal(repo.users[0].role, 'admin');
});
