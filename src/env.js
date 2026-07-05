import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = join(dirname(fileURLToPath(import.meta.url)), '..');

export function loadEnv() {
  const envPath = join(rootDir, '.env');
  if (!existsSync(envPath)) return;
  const text = readFileSync(envPath, 'utf8');
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx <= 0) continue;
    const key = trimmed.slice(0, idx).trim();
    const value = trimmed.slice(idx + 1).trim();
    if (process.env[key] == null || process.env[key] === '') {
      process.env[key] = value;
    }
  }
}

export function getConfig() {
  loadEnv();
  return {
    port: Number(process.env.PORT || 4317),
    oshApiBase: process.env.OSH_API_BASE || '',
    oshAppId: process.env.OSH_APPID || '',
    oshToken: process.env.OSH_TOKEN || '',
    deepseekApiKey: process.env.DEEPSEEK_API_KEY || '',
    deepseekApiBase: (process.env.DEEPSEEK_API_BASE || 'https://api.deepseek.com').replace(/\/+$/, ''),
    deepseekModel: process.env.DEEPSEEK_MODEL || 'deepseek-chat',
    defaultQuestionCount: Number(process.env.DEFAULT_QUESTION_COUNT || 10),
    maxSourceChars: Number(process.env.MAX_SOURCE_CHARS || 12000),
  };
}
