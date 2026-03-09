#!/usr/bin/env python3
"""
使用与 ClareVoice 相同数据源（module10 PDF + 默认大纲 + 可选 GENAI 目录）构建 RAGChunksBGE 并推送到 Weaviate。
运行前请设置 WEAVIATE_URL、WEAVIATE_API_KEY；可选 WEAVIATE_RAG_CLEAR_FIRST=1 先清空再建。

用法（在项目根目录）：
  export WEAVIATE_URL=https://xxx.c0.us-west3.gcp.weaviate.cloud
  export WEAVIATE_API_KEY=your-key
  export WEAVIATE_RAG_CLEAR_FIRST=1
  python -m weaviate_rag.run_build_index_clare
"""
import glob
import logging
import os
import sys

# 项目根目录
_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, _ROOT)

try:
    from dotenv import load_dotenv
    load_dotenv(os.path.join(_ROOT, ".env"))
except Exception:
    pass

# 与 ClareVoice config 一致的默认课程大纲（用于无 PDF 时或补充）
DEFAULT_COURSE_TOPICS = [
    "Week 0 – Welcome & What is Generative AI; course outcomes LO1–LO5.",
    "Week 1 – Foundations of GenAI: LLMs, Transformer & self-attention, perplexity.",
    "Week 2 – Foundation Models & multimodal models; data scale, bias & risks.",
    "Week 3 – Choosing Pre-trained Models; open-source vs proprietary; cost vs quality.",
    "Week 4 – Prompt Engineering: core principles; zero/few-shot; CoT; ReAct.",
    "Week 5 – Building a Simple Chatbot; memory (short vs long term); LangChain & UI.",
    "Week 6 – Review Week; cross-module consolidation & self-check prompts.",
    "Week 7 – Retrieval-Augmented Generation (RAG); embeddings; hybrid retrieval.",
    "Week 8 – Agents & Agentic RAG; planning, tools, knowledge augmentation.",
    "Week 9 – Evaluating GenAI Apps; hallucination, bias/fairness, metrics.",
    "Week 10 – Responsible AI; risks, governance, EU AI Act-style ideas.",
]

logging.basicConfig(level=logging.INFO, format="%(levelname)s [%(name)s] %(message)s")
logger = logging.getLogger(__name__)

# 降低 pdfminer / unstructured 等第三方库的日志噪音
for _name in ("pdfminer", "pdfminer.pdfinterp", "pdfminer.pdffont", "unstructured", "unstructured_inference", "PIL"):
    _log = logging.getLogger(_name)
    if _log.level == logging.NOTSET:
        _log.setLevel(logging.WARNING)


def _module10_path() -> str:
    p = os.getenv("MODULE10_PDF", "").strip()
    if p and os.path.isfile(p):
        return p
    # 默认 ClareVoiceV1 下的 module10
    default = os.path.join(_ROOT, "ClareVoiceV1", "module10_responsible_ai.pdf")
    return default if os.path.isfile(default) else ""


def _genai_courses_files() -> list:
    base = (os.getenv("GENAI_COURSES_DIR") or "").strip()
    if not base:
        candidate = os.path.join(_ROOT, "GENAI COURSES")
        if os.path.isdir(candidate):
            base = candidate
    if not base or not os.path.isdir(base):
        return []
    files = []
    for ext in ("*.pdf", "*.docx", "*.doc"):
        files.extend(glob.glob(os.path.join(base, "**", ext), recursive=True))
    return [f for f in files if os.path.isfile(f)]


def main() -> None:
    weaviate_url = (os.getenv("WEAVIATE_URL") or "").strip().rstrip("/")
    weaviate_api_key = (os.getenv("WEAVIATE_API_KEY") or "").strip()
    if not weaviate_url or not weaviate_api_key:
        logger.error("请设置 WEAVIATE_URL 和 WEAVIATE_API_KEY")
        sys.exit(1)
    if not weaviate_url.startswith("http"):
        weaviate_url = "https://" + weaviate_url
    # Weaviate Cloud 仅需主机地址，不要 path
    if "/v1" in weaviate_url or weaviate_url.count("/") > 2:
        weaviate_url = weaviate_url.split("/v1")[0].rstrip("/") or weaviate_url

    clear_first = (os.getenv("WEAVIATE_RAG_CLEAR_FIRST", "").strip().lower() in ("1", "true", "yes"))
    collection = (os.getenv("WEAVIATE_RAG_COLLECTION") or "RAGChunksBGE").strip()
    device = os.getenv("WEAVIATE_RAG_DEVICE", "").strip() or None

    from weaviate_rag.document_processor import load_and_chunk_documents
    from weaviate_rag.embedding import embed_texts_batch
    from weaviate_rag.weaviate_ingest import run_ingest

    chunks = []
    # 1) module10 PDF
    module10 = _module10_path()
    if module10:
        logger.info("语义分块 PDF: %s", module10)
        try:
            doc_chunks = load_and_chunk_documents([module10], device=device)
            chunks.extend(doc_chunks)
            logger.info("  -> %d 块", len(doc_chunks))
        except Exception as e:
            logger.warning("module10 解析失败，跳过: %s", e)
    else:
        logger.warning("未找到 module10 PDF，跳过。可设置 MODULE10_PDF=path")

    # 2) 默认课程大纲（每条一条）
    for i, topic in enumerate(DEFAULT_COURSE_TOPICS):
        t = (topic or "").strip()
        if t:
            chunks.append({
                "text": t,
                "source": "default_syllabus",
                "page_number": 0,
                "chunk_index": len(chunks),
            })
    if DEFAULT_COURSE_TOPICS:
        logger.info("默认大纲: %d 条", len([c for c in chunks if c.get("source") == "default_syllabus"]))

    # 3) GENAI COURSES 目录
    extra_files = _genai_courses_files()
    if extra_files:
        logger.info("GENAI 目录: %d 个文件", len(extra_files))
        try:
            extra_chunks = load_and_chunk_documents(extra_files, device=device)
            base_idx = len(chunks)
            for j, c in enumerate(extra_chunks):
                c["chunk_index"] = base_idx + j
            chunks.extend(extra_chunks)
            logger.info("  -> %d 块", len(extra_chunks))
        except Exception as e:
            logger.warning("GENAI 目录解析失败: %s", e)

    # 统一 chunk_index
    for i, c in enumerate(chunks):
        c["chunk_index"] = i

    if not chunks:
        logger.error("没有可索引内容，请提供 module10 PDF 或 GENAI_COURSES_DIR")
        sys.exit(1)

    logger.info("共 %d 块，开始 BGE-M3 向量化", len(chunks))
    texts = [c["text"] for c in chunks]
    vectors = embed_texts_batch(texts, device=device, batch_size=32)
    if len(vectors) != len(chunks):
        logger.error("向量数量与块数量不一致")
        sys.exit(1)

    # 先测试连接；失败时仍继续，run_ingest 会自动改用 REST 写入（与 curl 同路径）
    try:
        from weaviate_rag.weaviate_ingest import _get_client
        _client = _get_client(weaviate_url, weaviate_api_key)
        if not _client.is_ready():
            logger.warning("Weaviate 未就绪，请检查集群状态")
        _client.close()
    except Exception as e:
        detail = str(e)
        cause = getattr(e, "__cause__", None)
        if cause:
            detail = f"{detail} <- {type(cause).__name__}: {cause}"
        if "label empty or too long" in detail.lower():
            logger.error("WEAVIATE_API_KEY 未设置或无效，请在该终端 export WEAVIATE_API_KEY=... 后重试。错误: %s", detail)
            sys.exit(1)
        logger.warning(
            "官方 client 连接失败（%s），将自动改用 REST 写入。若仍失败请检查网络或设 USE_WEAVIATE_REST_INGEST=1 直接走 REST。",
            detail,
        )

    n = run_ingest(weaviate_url, weaviate_api_key, chunks, vectors, collection_name=collection, clear_first=clear_first)
    logger.info("已推送到 Weaviate，collection=%s，共 %d 条", collection, n)


if __name__ == "__main__":
    main()
