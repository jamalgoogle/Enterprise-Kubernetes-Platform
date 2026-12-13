'use strict';

const str = (env, name, def) => {
  const v = env[name];
  return v === undefined || v === '' ? def : v;
};
const int = (env, name, def) => {
  const v = Number.parseInt(env[name], 10);
  return Number.isNaN(v) ? def : v;
};
const required = (env, name) => {
  const v = env[name];
  if (v === undefined || v === '') throw new Error(`Missing required environment variable: ${name}`);
  return v;
};

module.exports = { str, int, required };
