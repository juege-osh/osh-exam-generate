import test from 'node:test';
import assert from 'node:assert/strict';
import { generateExam } from '../src/generator.js';
import { examToSql } from '../src/sqlExporter.js';

test('examToSql produces valid INSERT statements', () => {
  const exam = generateExam({
    title: 'SQL 导出测试',
    sourceText: 'Java 使用 class 定义类。接口用于声明契约。',
    questionCount: 2,
    resourceType: 'course',
    resourceId: 12,
  });

  const sql = examToSql(exam);
  assert.match(sql, /INSERT INTO `osh_examination`/);
  assert.match(sql, /INSERT INTO `osh_question`/);
  assert.match(sql, /START TRANSACTION/);
  assert.match(sql, /COMMIT/);
  assert.match(sql, /'course'/);
  assert.match(sql, /-- ref:/);
});
