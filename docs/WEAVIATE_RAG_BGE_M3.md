# 语义分割 + BGE-M3 + Weaviate 高质量 RAG 流水线

本流水线与现有 **ClareVoice / 教师 Agent** 使用的 Weaviate 索引**并存**：使用新 collection 名 `RAGChunksBGE`，不覆盖原有 `GenAICourses`（all-MiniLM-L6-v2）。

## 依赖

```bash
pip install -r requirements-weaviate-rag.txt
```

主要包含：`unstructured[pdf,docx]`、`langchain-experimental`（SemanticChunker）、`sentence-transformers`、`weaviate-client`、`torch`。

## 流程概览

1. **预处理**：`unstructured` 解析 PDF、.docx（ZIP 格式）、.doc（旧版 Word）；按页合并后交给 **SemanticChunker**（BGE-M3 评估相似度，`breakpoint_threshold_type="percentile"`）做语义分块。.doc 依赖 `unstructured` 的 doc 分区器（部分环境需 LibreOffice 等）。
2. **向量化**：使用 **BAAI/bge-m3**（sentence-transformers），batch 编码，`device='cuda' if torch.cuda.is_available() else 'cpu'`。
3. **入库**：Weaviate collection 属性：`text`、`source`、`page_number`、`chunk_index`；自定义向量（无 vectorizer），`text` 参与 BM25。
4. **检索**：`hybrid_search()` 结合向量与 BM25，默认 `alpha=0.7`。

## 部署必读

- **建索引会从 HuggingFace 下载 BGE-M3**（或回退时下载 all-MiniLM-L6-v2），必须在**能访问 HuggingFace 的环境**执行（本机、云服务器等）。若在 CI/内网环境访问 HF 不稳定，可：
  - 先在本机执行一次，让模型缓存到 `~/.cache/huggingface`，再在目标环境使用相同缓存；或
  - 设置 `USE_WEAVIATE_RAG_EMBEDDING_FALLBACK=1` 使用 MiniLM，并确保该模型已缓存或配置 HF 镜像（如 `HF_ENDPOINT`）。
- 推送前建议先检查连接：`python -m weaviate_rag.check_connection`（需在项目根且已配置 `WEAVIATE_URL`、`WEAVIATE_API_KEY`）。

### 连接失败排查（Connection to Weaviate failed）

URL 和 Key 正确仍连不上时，常见原因与对策：

1. **网络延迟高 / 超时**  
   ping 能通但 RTT 很高（如 200–300ms）时，客户端可能未等够就超时。代码已为连接设置较长超时（init 60s）；若仍失败，可换到网络更快的环境（如家里、手机热点）再试。

2. **用 curl 区分是网络还是客户端**  
   在终端执行（把 URL 和 Key 换成你的）：
   ```bash
   curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer 你的WEAVIATE_API_KEY" "https://你的集群.weaviate.cloud/v1/.well-known/ready"
   ```
   若返回 `200`，说明 443 可达、认证正常，问题在 Python 官方 client（gRPC 握手）。此时可**直接用 REST 入库**：建索引时若官方 client 连接失败，脚本会**自动改用 REST** 完成写入；或事先设 `USE_WEAVIATE_REST_INGEST=1` 全程走 REST（与 curl 同路径）。若 curl 也超时或非 200，则是网络或 Key 问题。

3. **公司/学校网络**  
   防火墙或代理可能拦截 HTTPS 的某些用法（如 gRPC over 443）。可尝试：换网络（手机热点、家里）、配置 `HTTP_PROXY`/`HTTPS_PROXY`（若公司要求）、或在一台能直连外网的机器（如云服务器）上跑建索引。

4. **Weaviate Cloud 集群状态**  
   登录 [Weaviate Cloud 控制台](https://console.weaviate.cloud) 确认集群未暂停、未欠费，并在控制台里复制最新的 **REST Endpoint** 和 **API Key** 再试。

## 推送到 Weaviate（与 ClareVoice/Courseware 同数据源）

在**项目根目录**安装依赖并执行（与 ClareVoice 相同数据：module10 PDF + 默认大纲 + 可选 GENAI 目录）：

```bash
cd /path/to/AI_Agent_Clare-main
pip install -r requirements-weaviate-rag.txt

# 必填：Weaviate Cloud 集群（仅 base URL，不要 /v1）
export WEAVIATE_URL=https://your-cluster.c0.us-west3.gcp.weaviate.cloud
export WEAVIATE_API_KEY=your-api-key
# 可选：先清空 RAGChunksBGE 再建
export WEAVIATE_RAG_CLEAR_FIRST=1
# 可选：若无法下载 BGE-M3，改用 MiniLM（384 维，建索引与检索都需设此变量）
# export USE_WEAVIATE_RAG_EMBEDDING_FALLBACK=1

python -m weaviate_rag.run_build_index_clare
```

环境变量：`MODULE10_PDF`（默认 `ClareVoiceV1/module10_responsible_ai.pdf`）、`GENAI_COURSES_DIR`、`WEAVIATE_RAG_COLLECTION`（默认 `RAGChunksBGE`）。使用 MiniLM 回退时，ClareVoice/Courseware 启用 BGE RAG 时也需设置 `USE_WEAVIATE_RAG_EMBEDDING_FALLBACK=1`，否则检索向量与索引不一致。

- **快速建索引**：若 GENAI 目录文档很多、SemanticChunker 过慢，可设 `USE_FAST_CHUNKING=1`，则使用按长度分块（RecursiveCharacterTextSplitter，chunk_size=600）代替语义分块，不加载 BGE 做分块，建索引会快很多；向量化仍用 BGE-M3。
- **日志**：建索引脚本会将 `pdfminer`、`unstructured` 等第三方库的日志级别设为 WARNING，减少 “No languages specified”“Cannot set non-stroke color” 等刷屏；无效 docx（非 ZIP 格式）会打一行 warning 并跳过，不打印完整 traceback。

## 启用 ClareVoice 与 Courseware 使用 BGE RAG

- **主仓库（教师 Agent / Courseware）**：在 `.env` 或环境变量中设置  
  `USE_WEAVIATE_BGE_RAG=1`  
  则 `api/weaviate_retrieve` 会使用 `RAGChunksBGE` + BGE-M3 混合检索。
- **ClareVoice**：在 HF Space 或本地环境变量中设置  
  `USE_WEAVIATE_BGE_RAG=1`  
  则 ClareVoice 的 Weaviate 检索会使用 `RAGChunksBGE` + hybrid_search。

（未设置时仍使用原 GenAICourses + all-MiniLM-L6-v2。）

## 一键建索引（仅指定文件）

```bash
python -m weaviate_rag.run_build_index path/to/course.pdf path/to/slides.docx
```

可选参数：`--collection RAGChunksBGE`、`--clear`、`--device cuda`。

## 在代码中调用

```python
from weaviate_rag import load_and_chunk_documents, embed_texts_batch, run_ingest, hybrid_search
import os

# 建索引（示例）
chunks = load_and_chunk_documents(["course.pdf"], breakpoint_threshold_type="percentile")
vectors = embed_texts_batch([c["text"] for c in chunks], batch_size=32)
run_ingest(
    os.environ["WEAVIATE_URL"],
    os.environ["WEAVIATE_API_KEY"],
    chunks,
    vectors,
    collection_name="RAGChunksBGE",
    clear_first=False,
)

# 混合检索
results = hybrid_search(
    os.environ["WEAVIATE_URL"],
    os.environ["WEAVIATE_API_KEY"],
    "什么是 RAG？",
    collection_name="RAGChunksBGE",
    top_k=8,
    alpha=0.7,
)
for r in results:
    print(r["text"], r["source"], r["page_number"])
```

## 与现有 pipeline 的衔接

| 项目 | 现有（ClareVoice/教师） | 本流水线（BGE-M3 RAG） |
|------|-------------------------|-------------------------|
| Collection | `GenAICourses` | `RAGChunksBGE` |
| Embedding | all-MiniLM-L6-v2 | BAAI/bge-m3 |
| 分块 | 按页/固定长度 | 语义分块（SemanticChunker） |
| 检索 | 向量检索 | 混合（Vector + BM25，alpha=0.7） |

- **教师 Agent / api.weaviate_retrieve**：仍使用 `GenAICourses` 与 all-MiniLM-L6-v2，无需修改。
- **若要改用本流水线**：在 `api/config.py` 中可增加 `WEAVIATE_RAG_COLLECTION=RAGChunksBGE`，并新增或修改检索逻辑调用 `weaviate_rag.hybrid_search`，且查询时使用 BGE-M3 与同一 collection。

## 模块说明

- `weaviate_rag/document_processor.py`：unstructured 解析 + SemanticChunker。
- `weaviate_rag/embedding.py`：BGE-M3 加载与 batch 向量化，支持 device。
- `weaviate_rag/weaviate_ingest.py`：创建/更新 Schema、批量写入。
- `weaviate_rag/hybrid_search.py`：混合检索接口。

错误处理与日志在各层均有；大文件与空块在 document_processor 中有兜底。
