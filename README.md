# OSH Exam Generate

独立的考试生成辅助项目。它不改动主项目代码，通过主项目已有考试接口把生成结果导入考试模块。

## 文档

- **产品需求**：[`REQUIREMENTS.md`](./REQUIREMENTS.md)
- 技术架构：[`docs/ai-exam-generator-architecture.md`](./docs/ai-exam-generator-architecture.md)

## 功能

- 输入课程目录、Markdown、PDF/Word 提取后的文本。
- 自动生成符合主项目考试模块的题目格式：
  - `radio`
  - `checkbox`
  - `trueOrfalse`
  - `completion`
  - `answer`
- 一键调用主项目接口导入：
  - `POST /pc/exam/save`
  - `POST /pc/exam/question/save`

## 启动

```bash
npm start
```

默认访问：

```text
http://127.0.0.1:4317
```

## 环境变量

复制 `.env.example` 为 `.env`，或直接在页面里填写主项目地址和 token。

```bash
PORT=4317
OSH_API_BASE=http://127.0.0.1:8080/pc
OSH_APPID=
OSH_TOKEN=
```

`OSH_API_BASE` 需要指向主项目后端的 `/pc` 前缀。例如主项目接口是 `http://host:port/pc/exam/save`，这里就填 `http://host:port/pc`。

## API

### 生成试卷

```http
POST /api/generate
```

### 导入试卷

```http
POST /api/import
```

### 一键生成并导入

```http
POST /api/generate-and-import
```

### 导出 SQL（离线入库）

```http
POST /api/export-sql
```

请求体可传 `{ "exam": {...} }` 或完整生成参数（无 exam 时先生成再导出）。

## 验证

```bash
npm test
```
