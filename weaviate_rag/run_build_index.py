#!/usr/bin/env python3
"""
一键建索引：解析 PDF/Word -> 语义分块 -> BGE-M3 向量化 -> 写入 Weaviate（RAGChunksBGE）。
与现有 ClareVoice build_weaviate_index 并存：本脚本使用新 collection 名与 BGE-M3，不覆盖 GenAICourses。

用法：
  export WEAVIATE_URL=https://xxx.c0.us-west3.gcp.weaviate.cloud
  export WEAVIATE_API_KEY=your-key
  export WEAVIATE_RAG_CLEAR_FIRST=1   # 可选：先清空 RAGChunksBGE 再建
  python -m weaviate_rag.run_build_index path/to/file1.pdf path/to/file2.docx
"""
import argparse
import logging
import os
import sys

# 项目根目录
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

try:
    from dotenv import load_dotenv
    load_dotenv()
except Exception:
    pass

logging.basicConfig(level=logging.INFO, format="%(levelname)s [%(name)s] %(message)s")
logger = logging.getLogger(__name__)


def main() -> None:
    parser = argparse.ArgumentParser(description="语义分块 + BGE-M3 + Weaviate 建索引")
    parser.add_argument("files", nargs="+", help="PDF 或 Word 文件路径")
    parser.add_argument("--collection", default="RAGChunksBGE", help="Weaviate collection 名")
    parser.add_argument("--clear", action="store_true", help="先清空该 collection 再建")
    parser.add_argument("--device", default=None, help="cuda / cpu，默认自动")
    args = parser.parse_args()

    weaviate_url = (os.getenv("WEAVIATE_URL") or "").strip()
    weaviate_api_key = (os.getenv("WEAVIATE_API_KEY") or "").strip()
    if not weaviate_url or not weaviate_api_key:
        logger.error("请设置 WEAVIATE_URL 和 WEAVIATE_API_KEY")
        sys.exit(1)
    if not weaviate_url.startswith("http"):
        weaviate_url = "https://" + weaviate_url

    clear_first = args.clear or (os.getenv("WEAVIATE_RAG_CLEAR_FIRST", "").strip().lower() in ("1", "true", "yes"))

    from weaviate_rag.document_processor import load_and_chunk_documents
    from weaviate_rag.embedding import embed_texts_batch
    from weaviate_rag.weaviate_ingest import run_ingest

    logger.info("解析并语义分块: %s", args.files)
    chunks = load_and_chunk_documents(
        args.files,
        device=args.device,
    )
    if not chunks:
        logger.error("未得到任何块，请检查文件路径与格式")
        sys.exit(1)
    logger.info("得到 %d 个块，开始向量化（BGE-M3）", len(chunks))

    texts = [c["text"] for c in chunks]
    vectors = embed_texts_batch(texts, device=args.device, batch_size=32)
    if len(vectors) != len(chunks):
        logger.error("向量数量与块数量不一致")
        sys.exit(1)

    n = run_ingest(
        weaviate_url,
        weaviate_api_key,
        chunks,
        vectors,
        collection_name=args.collection,
        clear_first=clear_first,
    )
    logger.info("写入完成，共 %d 条", n)


if __name__ == "__main__":
    main()
