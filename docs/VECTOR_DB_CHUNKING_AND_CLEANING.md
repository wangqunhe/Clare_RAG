# 向量数据库建库指南：文档切分与数据清洗

本文档说明在为 RAG/向量检索建库时，如何做**文档解析、切分（chunking）**和**数据清洗**，以便得到高质量、可检索的块（chunks）并写入向量库（如 Weaviate）。

---

## 1. 整体流程

```
原始文档 (PDF/Word/HTML/...)
    → 解析 (Parsing)：抽出结构化文本与元数据
    → 清洗 (Cleaning)：规范化、去噪、去重
    → 切分 (Chunking)：得到固定或语义块
    → 向量化 (Embedding)：块文本 → 向量
    → 入库 (Ingest)：写入向量库 + 可选 BM25 索引
```

下面按「解析 → 清洗 → 切分」顺序说明，并与本仓库 `weaviate_rag` 的实现对应。

---

## 2. 文档解析 (Parsing)

目标：从二进制/富文本文件中抽出**纯文本 + 结构信息**（标题、列表、页码等），便于后续按语义或按页切分。

### 2.1 常见格式与工具

| 格式 | 工具/库 | 说明 |
|------|--------|------|
| PDF | `unstructured` (hi_res / fast)、`pypdf`、`pdfplumber` | hi_res 需 Tesseract，质量更好；fast 仅版面分析，速度快 |
| Word (.docx) | `unstructured.partition_docx`、`python-docx` | .docx 为 ZIP+XML，可直接解析 |
| Word (.doc) | `unstructured.partition_doc` | 旧版二进制格式，部分环境需 LibreOffice |
| HTML/MD | `unstructured`、`BeautifulSoup`、直接按段落 split | 保留标题层级有利于按节切分 |

本仓库：`weaviate_rag/document_processor.py` 中的 `_parse_with_unstructured()` 使用 **unstructured** 解析 PDF/Word，输出为 `{"text", "page_number", "type"}` 的列表；PDF 无 Tesseract 时自动回退到 `strategy="fast"`。

### 2.2 解析阶段可做的“轻量清洗”

- **编码**：统一为 UTF-8，替换无法解码的字符（如 `errors="replace"`）。
- **空白**：`strip()`、将连续换行压成 `\n\n`，避免无意义的空白块。
- **无效内容**：过滤掉仅包含页码、页眉页脚、纯符号的行（可按正则或长度阈值）。

---

## 3. 数据清洗 (Data Cleaning)

在切分前或切分后对文本做规范化，提升检索一致性和向量质量。

### 3.1 常用清洗项

| 项目 | 做法 | 目的 |
|------|------|------|
| 空白规范化 | `re.sub(r'\s+', ' ', text).strip()`，段落间保留 `\n\n` | 统一空格/制表符，避免无意义差异 |
| 编码安全 | `text.encode("utf-8", errors="replace").decode("utf-8")` | 写入向量库/JSON 时不报错 |
| 控制字符 | 去掉 `\x00`、`\r` 等 | 避免下游存储或检索异常 |
| 语言/停用词 | 可选：统一小写、去除停用词（检索端有时保留更利于 BM25） | 按需权衡召回与可读性 |
| 去重 | 同一文档内完全相同的段落可只保留一份 | 减少冗余块，节省存储与算力 |
| 长度过滤 | 丢弃过短（如 &lt; 10 字）或超长（如 &gt; 10000 字）的块 | 避免无信息量或超模型上下文 |

本仓库：`weaviate_rag/weaviate_ingest.py` 中的 `_safe_str()` 对写入 Weaviate 的字段做 UTF-8 安全处理；`document_processor` 在合并为 Document 时会跳过空文本。

### 3.2 清洗顺序建议

1. 先做**编码与控制字符**，保证字符串安全。  
2. 再做**空白规范化**。  
3. 若做去重，建议在**按页或按段合并之后、切分之前**，对“段落级”去重，避免把同一句话切到多个块里重复去重。  
4. **长度过滤**可在切分后对块做：丢弃 `len(text) < 某阈值` 的块。

---

## 4. 切分策略 (Chunking)

切分决定检索的粒度：块太大则噪声多，块太小则上下文不足。常见几种方式可组合使用。

### 4.1 按固定长度 / 字符数

- **做法**：按字符数（或 token 数）将文本切成固定大小，可带重叠（overlap）以减少边界断裂。
- **优点**：实现简单、可控、不依赖模型。  
- **缺点**：可能在句子或段落中间切断，语义不完整。  
- **适用**：对结构不敏感、追求速度和成本可控的场景。

示例（LangChain）：

```python
from langchain_text_splitters import RecursiveCharacterTextSplitter
splitter = RecursiveCharacterTextSplitter(
    chunk_size=600,
    chunk_overlap=80,
    separators=["\n\n", "\n", "。", ".", " "],
)
chunks = splitter.split_documents(docs)
```

本仓库：设置 `USE_FAST_CHUNKING=1` 时，`document_processor.py` 使用上述方式（chunk_size=600, overlap=80），不加载 BGE，适合大批量文档快速建库。

### 4.2 按段落 / 节（Section）

- **做法**：按 `\n\n`、标题（如 `#`、`<h2>`）或 unstructured 的 element type 切，保证每块是完整段落或小节。
- **优点**：边界自然，可读性好。  
- **缺点**：块大小不均，可能很大或很小，需配合最大长度截断或二次切分。

本仓库：`_elements_to_documents_by_page()` 先**按页**合并 elements，再在页内做语义或长度切分，兼顾“按页”与“页内细粒度”。

### 4.3 语义切分 (Semantic Chunking)

- **做法**：用 embedding 计算相邻句子/段落的相似度，在“相似度突降”处切块（即语义边界）。  
- **优点**：块内语义一致，检索时更准。  
- **缺点**：依赖 embedding 模型，计算量大、速度慢。

示例（LangChain SemanticChunker）：

```python
from langchain_experimental.text_splitter import SemanticChunker
from langchain_community.embeddings import HuggingFaceEmbeddings
embeddings = HuggingFaceEmbeddings(model_name="BAAI/bge-m3", ...)
chunker = SemanticChunker(
    embeddings,
    breakpoint_threshold_type="percentile",  # 或 "standard_deviation"
    breakpoint_threshold_amount=95,
)
chunks = chunker.split_documents(docs)
```

本仓库：未设置 `USE_FAST_CHUNKING` 时，使用 **SemanticChunker + BGE-M3**，在按页合并后的 Document 上做语义切分，并保留 `source`、`page_number` 等元数据。

### 4.4 切分后元数据

每条块建议携带：

- **source**：文件名或标识，便于引用。  
- **page_number**：页码（若有）。  
- **chunk_index**：块序号，便于去重与调试。  
- 可选：**section_title**、**doc_type** 等，用于过滤或展示。

本仓库：Weaviate Schema 中为 `text`、`source`、`page_number`、`chunk_index`；检索返回后可据此生成 “Reference: 文件名, 第 N 页”。

---

## 5. 与本仓库 weaviate_rag 的对应关系

| 环节 | 本仓库实现 | 说明 |
|------|------------|------|
| 解析 | `document_processor._parse_with_unstructured()` | PDF (hi_res→fast 回退)、.docx、.doc |
| 按页合并 | `_elements_to_documents_by_page()` | 按 page_number 合并为 LangChain Document |
| 清洗 | 解析后 strip、空文本跳过；写入前 `_safe_str()` | UTF-8 安全 + 空白 |
| 切分 | SemanticChunker（默认）或 RecursiveCharacterTextSplitter（USE_FAST_CHUNKING=1） | 语义块 vs 固定长度块 |
| 向量化 | `embedding.embed_texts_batch()` | BGE-M3 或 MiniLM 回退 |
| 入库 | `weaviate_ingest.run_ingest()` | 自定义向量 + BM25，支持 REST 回退 |

若你要**加强清洗**，可在 `document_processor.py` 的 `_parse_with_unstructured()` 返回后、或 `_elements_to_documents_by_page()` 合并前，增加一步：对每条 `text` 做空白规范化、去控制字符、长度过滤；若要做**段落级去重**，可在按页合并后的 `docs` 上按 `page_content` 去重再传入 chunker。

---

## 6. 小结

- **解析**：选合适的库（如 unstructured）按格式抽出文本与结构；注意 PDF 的 hi_res/fast 与 .doc 的兼容性。  
- **清洗**：统一编码与空白、去掉控制字符、按需做长度过滤与去重，顺序建议“编码 → 空白 → 去重 → 长度”。  
- **切分**：按场景在“固定长度 / 按段 / 语义”中选或组合；本仓库默认语义切分，大批量时可开 `USE_FAST_CHUNKING=1` 用固定长度加速。  
- **元数据**：为每块保留 source、page_number、chunk_index，便于写入向量库并在检索结果中展示引用。

按上述流程得到的块再经向量化与入库，即可在 Weaviate 上做高质量的 RAG 检索（如本项目的 `hybrid_search`）。
