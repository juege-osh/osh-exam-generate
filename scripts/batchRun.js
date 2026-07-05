#!/usr/bin/env node
import { loadEnv } from '../src/env.js';
import { runBatchPipeline } from '../src/pipeline.js';

loadEnv();

const args = process.argv.slice(2);
const options = {
  types: ['course', 'book'],
  skipExisting: true,
  dryRun: false,
  limit: Infinity,
  questionCount: Number(process.env.DEFAULT_QUESTION_COUNT || 10),
  delayMs: 1500,
};

for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  if (arg === '--dry-run') options.dryRun = true;
  else if (arg === '--force') options.skipExisting = false;
  else if (arg === '--course-only') options.types = ['course'];
  else if (arg === '--book-only') options.types = ['book'];
  else if (arg === '--limit') options.limit = Number(args[++i] || 1);
  else if (arg === '--id') options.resourceIds = String(args[++i] || '').split(',').filter(Boolean);
  else if (arg === '--questions') options.questionCount = Number(args[++i] || 10);
}

const result = await runBatchPipeline(options);
console.log(JSON.stringify(result, null, 2));
