"""
文档解析与语义分块：unstructured（Layout 感知） + SemanticChunker（BGE-M3 评估相似度）。
"""
import logging
import os
from pathlib import Path
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)

# 块元数据：与 Weaviate Schema 对齐
ChunkMeta = Dict[str, Any]  # source, page_number, chunk_index 等


def _parse_with_unstructured(file_path: str) -> List[Dict[str, Any]]:
    """
    使用 unstructured 解析 PDF/Word，保留标题与列表层级。
    返回列表：每项为 {"text": str, "page_number": int | None, "type": str}。
    """
    path = Path(file_path)
    if not path.exists():
        raise FileNotFoundError(f"文件不存在: {file_path}")

    suffix = path.suffix.lower()
    elements: List[Any] = []

    try:
        if suffix == ".pdf":
            from unstructured.partition.pdf import partition_pdf
            try:
                elements = partition_pdf(str(path), strategy="hi_res", include_page_breaks=True)
            except Exception as e:
                if "tesseract" in str(e).lower() or "TesseractNotFound" in type(e).__name__:
                    logger.debug("无 Tesseract，改用 fast 策略解析 PDF: %s", path)
                    elements = partition_pdf(str(path), strategy="fast", include_page_breaks=True)
                else:
                    raise
        elif suffix == ".docx":
            from unstructured.partition.docx import partition_docx
            try:
                elements = partition_docx(str(path), include_page_breaks=True)
            except ValueError as e:
                if "not a ZIP" in str(e) or "not a DOCX" in str(e).lower():
                    logger.warning("跳过无效 docx（非 ZIP 格式）: %s", path)
                    return []
                raise
        elif suffix == ".doc":
            try:
                from unstructured.partition.doc import partition_doc
                elements = partition_doc(str(path), include_page_breaks=True)
            except ImportError as e:
                logger.warning("解析 .doc 需要 unstructured 的 doc 支持，当前环境不可用: %s，跳过: %s", e, path)
                return []
            except Exception as e:
                logger.warning("解析 .doc 失败 %s: %s，跳过", path, e)
                return []
        else:
            raise ValueError(f"不支持的文件类型: {suffix}，仅支持 .pdf / .docx / .doc")
    except ImportError as e:
        logger.warning("unstructured 解析失败 (%s)，尝试 pypdf/pdfplumber 兜底", e)
        if suffix == ".pdf":
            from pypdf import PdfReader
            reader = PdfReader(str(path))
            for i, page in enumerate(reader.pages):
                try:
                    t = (page.extract_text() or "").strip()
                    if t:
                        elements.append({"text": t, "page_number": i + 1, "type": "Page"})
                except Exception:
                    continue
            return elements if isinstance(elements[0], dict) else []
        raise

    out: List[Dict[str, Any]] = []
    for el in elements:
        text = getattr(el, "text", None) or getattr(el, "content", None) or ""
        if isinstance(text, str):
            text = text.strip()
        else:
            text = str(text).strip()
        if not text:
            continue
        page = getattr(el, "page_number", None)
        if page is None and hasattr(el, "metadata"):
            meta = getattr(el, "metadata", None)
            if meta is not None:
                page = getattr(meta, "page_number", None)
        el_type = getattr(el, "category", None) or type(el).__name__
        out.append({"text": text, "page_number": page, "type": str(el_type)})
    return out


def _elements_to_documents_by_page(
    elements: List[Dict[str, Any]], source: str
) -> List[Any]:
    """按页合并为 LangChain Document，便于 SemanticChunker 在页内做语义切分并保留页码。"""
    from langchain_core.documents import Document
    from collections import defaultdict

    by_page: Dict[Any, List[str]] = defaultdict(list)
    for el in elements:
        text = el.get("text", "").strip()
        if not text:
            continue
        page = el.get("page_number")
        by_page[page].append(text)
    docs: List[Document] = []
    for page, texts in by_page.items():
        content = "\n\n".join(texts)
        if not content.strip():
            continue
        docs.append(Document(page_content=content, metadata={"source": source, "page_number": page}))
    return docs


def _run_semantic_chunker(
    documents: List[Any],
    embeddings: Any,
    breakpoint_threshold_type: str = "percentile",
    breakpoint_threshold_amount: int = 95,
) -> List[Any]:
    """使用 SemanticChunker 按语义切分，保证逻辑连贯的知识点在同一块。"""
    from langchain_experimental.text_splitter import SemanticChunker

    chunker = SemanticChunker(
        embeddings,
        breakpoint_threshold_type=breakpoint_threshold_type,
        breakpoint_threshold_amount=breakpoint_threshold_amount,
    )
    result: List[Any] = []
    for doc in documents:
        try:
            chunks = chunker.split_documents([doc])
            result.extend(chunks)
        except (IndexError, ValueError) as e:
            # 单句或极短文档可能导致 percentile 失败，整段保留为一块
            logger.debug("SemanticChunker 单段 fallback: %s", e)
            result.append(doc)
    return result


def load_and_chunk_documents(
    file_paths: List[str],
    embedding_model_name: str = "BAAI/bge-m3",
    breakpoint_threshold_type: str = "percentile",
    breakpoint_threshold_amount: int = 95,
    device: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """
    从多个 PDF/Word 文件解析并做语义分块。
    返回列表：每项 {"text": str, "source": str, "page_number": int | None, "chunk_index": int}。
    """
    use_fast = (os.getenv("USE_FAST_CHUNKING") or "").strip().lower() in ("1", "true", "yes")
    embeddings = None
    if not use_fast:
        import torch
        try:
            from langchain_huggingface import HuggingFaceEmbeddings
        except ImportError:
            from langchain_community.embeddings import HuggingFaceEmbeddings  # type: ignore
        if device is None:
            device = "cuda" if torch.cuda.is_available() else "cpu"
        embeddings = HuggingFaceEmbeddings(
            model_name=embedding_model_name,
            model_kwargs={"device": device},
            encode_kwargs={"normalize_embeddings": True},
        )

    all_docs: List[Any] = []
    for fp in file_paths:
        fp = os.path.abspath(fp)
        source = os.path.basename(fp)
        try:
            elements = _parse_with_unstructured(fp)
        except Exception as e:
            if isinstance(e, ValueError) and ("not a ZIP" in str(e) or "not a DOCX" in str(e).lower()):
                logger.warning("跳过无效文件 %s: %s", fp, e)
            else:
                logger.exception("解析文件失败 %s: %s", fp, e)
            continue
        if not elements:
            logger.warning("未解析到内容: %s", fp)
            continue
        # 按页合并后交给 SemanticChunker，保证语义块内逻辑连贯且保留页码
        all_docs.extend(_elements_to_documents_by_page(elements, source))

    if not all_docs:
        return []

    if use_fast:
        from langchain_text_splitters import RecursiveCharacterTextSplitter
        splitter = RecursiveCharacterTextSplitter(chunk_size=600, chunk_overlap=80, separators=["\n\n", "\n", "。", ".", " "])
        chunked: List[Any] = []
        for doc in all_docs:
            chunked.extend(splitter.split_documents([doc]))
        logger.info("使用快速分块（USE_FAST_CHUNKING），共 %d 块", len(chunked))
    else:
        assert embeddings is not None
        chunked = _run_semantic_chunker(
            all_docs,
            embeddings,
            breakpoint_threshold_type=breakpoint_threshold_type,
            breakpoint_threshold_amount=breakpoint_threshold_amount,
        )

    result: List[Dict[str, Any]] = []
    for i, doc in enumerate(chunked):
        text = (doc.page_content or "").strip()
        if not text:
            continue
        meta = getattr(doc, "metadata", None) or {}
        result.append({
            "text": text,
            "source": meta.get("source", "unknown"),
            "page_number": meta.get("page_number"),
            "chunk_index": i,
        })
    return result
