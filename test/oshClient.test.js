import test from 'node:test';
import assert from 'node:assert/strict';
import { generateExam } from '../src/generator.js';
import { importExamToOsh, searchExamsFromOsh, deleteExamFromOsh } from '../src/oshClient.js';

test('importExamToOsh calls existing exam save and question save endpoints', async () => {
  const calls = [];
  const exam = generateExam({
    title: '导入测试',
    sourceText: '课程目录第一章。课程目录第二章。',
    questionCount: 2,
  });

  const fetchImpl = async (url, options) => {
    calls.push({ url, body: options.body ? JSON.parse(options.body) : null, headers: options.headers });
    if (url.endsWith('/exam/save')) {
      return response({ code: 200, data: 1001 });
    }
    if (url.endsWith('/exam/question/save')) {
      return response({ code: 200, data: 2000 + calls.length });
    }
    return response({ code: 404, msg: 'not found' }, 404);
  };

  const result = await importExamToOsh(exam, {
    baseUrl: 'http://localhost:8080/pc/',
    token: 'abc',
    appid: 'osh',
    fetchImpl,
  });

  assert.equal(result.examId, 1001);
  assert.equal(result.questionCount, 2);
  assert.equal(calls[0].url, 'http://localhost:8080/pc/exam/save');
  assert.equal(calls[1].url, 'http://localhost:8080/pc/exam/question/save');
  assert.equal(calls[1].body.examId, 1001);
  assert.equal(calls[0].headers.appid, 'osh');
  assert.equal(calls[0].headers.Authorization, 'Bearer abc');
});

test('searchExamsFromOsh maps exam list rows', async () => {
  const fetchImpl = async (url, options) => {
    assert.equal(url, 'http://localhost:8080/pc/exam/search');
    assert.deepEqual(JSON.parse(options.body), {
      pageNum: 1,
      pageSize: 10,
      keyword: '测验',
    });
    return response({
      code: 200,
      data: {
        total: 1,
        pageNum: 1,
        pageSize: 10,
        rows: [{
          id: 99,
          title: '测试卷',
          total_score: 100,
          pass_score: 60,
          question_count: 10,
          resource_type: 'course',
          resource_id: 8,
          status: 1,
          tags: ['AI生成'],
        }],
      },
    });
  };

  const result = await searchExamsFromOsh(
    { pageNum: 1, pageSize: 10, keyword: '测验' },
    { baseUrl: 'http://localhost:8080/pc', fetchImpl },
  );

  assert.equal(result.total, 1);
  assert.equal(result.rows[0].id, 99);
  assert.equal(result.rows[0].totalScore, 100);
  assert.equal(result.rows[0].resourceType, 'course');
  assert.equal(result.rows[0].resourceId, 8);
});

test('deleteExamFromOsh calls exam delete endpoint', async () => {
  let calledUrl = '';
  const fetchImpl = async (url) => {
    calledUrl = url;
    return response({ code: 200, data: '删除成功' });
  };

  const result = await deleteExamFromOsh(99, {
    baseUrl: 'http://localhost:8080/pc',
    fetchImpl,
  });

  assert.equal(result.deleted, true);
  assert.equal(calledUrl, 'http://localhost:8080/pc/exam/delete?id=99');
});

function response(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() {
      return JSON.stringify(payload);
    },
  };
}
