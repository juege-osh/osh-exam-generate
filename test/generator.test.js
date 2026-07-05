import test from 'node:test';
import assert from 'node:assert/strict';
import { generateExam, toExamSaveDto, toQuestionSaveDto } from '../src/generator.js';

test('generateExam creates questions compatible with OSH exam module', () => {
  const exam = generateExam({
    title: 'Java 入门测试',
    sourceText: 'Java 使用 class 定义类。接口用于声明契约。JVM 负责执行字节码。',
    questionCount: 5,
    resourceType: 'course',
    resourceId: 12,
    tags: 'Java,课程',
  });

  assert.equal(exam.title, 'Java 入门测试');
  assert.equal(exam.questions.length, 5);
  assert.deepEqual(exam.tags, ['Java', '课程']);
  assert.equal(exam.resourceType, 'course');
  assert.equal(exam.resourceId, 12);
  assert.ok(exam.questions.every((q) => q.title && q.correctAnswer && q.sourceRefs.length === 1));
  assert.ok(exam.qualityReport);
  assert.equal(typeof exam.qualityReport.score, 'number');
  assert.equal(exam.qualityReport.readyToImport, true);
});

test('toExamSaveDto and toQuestionSaveDto map to existing backend DTO shape', () => {
  const exam = generateExam({
    title: 'Java 入门测试',
    sourceText: 'Java 使用 class 定义类。接口用于声明契约。JVM 负责执行字节码。',
    questionCount: 1,
    resourceType: 'course',
    resourceId: 12,
  });

  const examDto = toExamSaveDto(exam);
  assert.equal(examDto.title, 'Java 入门测试');
  assert.equal(examDto.status, 1);
  assert.equal(examDto.resourceType, 'course');
  assert.equal(examDto.resourceId, 12);

  const questionDto = toQuestionSaveDto(99, exam.questions[0]);
  assert.equal(questionDto.examId, 99);
  assert.equal(questionDto.type, 'radio');
  assert.equal(questionDto.correctAnswer, '0');
  assert.equal(questionDto.options, JSON.stringify(exam.questions[0].options));
});
