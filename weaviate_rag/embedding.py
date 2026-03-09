"""
BGE-M3 向量化：sentence-transformers 加载，支持 batch 与 device 选择。
当无法从 HuggingFace 拉取 BGE-M3 时，可设 USE_WEAVIATE_RAG_EMBEDDING_FALLBACK=1 或
WEAVIATE_RAG_EMBEDDING_MODEL=minilm，改用 all-MiniLM-L6-v2（384 维），建索引与检索需一致。
"""
import logging
import os
from typing import List, Optional, Union

logger = logging.getLogger(__name__)

_BGE_M3_MODEL = None
MINILM_MODEL = "sentence-transformers/all-MiniLM-L6-v2"
BGE_M3_MODEL = "BAAI/bge-m3"


def _prefer_minilm() -> bool:
    v = (os.getenv("USE_WEAVIATE_RAG_EMBEDDING_FALLBACK") or os.getenv("WEAVIATE_RAG_EMBEDDING_MODEL") or "").strip().lower()
    return v in ("1", "true", "yes", "minilm")


def get_embedding_model(
    model_name: str = "BAAI/bge-m3",
    device: Optional[str] = None,
):
    """获取 embedding 模型单例；BGE-M3 加载失败时会自动退回 MiniLM（若未显式禁用）。"""
    global _BGE_M3_MODEL
    if _BGE_M3_MODEL is not None:
        return _BGE_M3_MODEL
    try:
        import torch
        from sentence_transformers import SentenceTransformer
    except ImportError as e:
        raise ImportError("请安装 sentence-transformers 与 torch: pip install sentence-transformers torch") from e

    if device is None:
        device = "cuda" if torch.cuda.is_available() else "cpu"
    if _prefer_minilm():
        model_name = MINILM_MODEL
        logger.info("使用 MiniLM 作为 embedding（WEAVIATE_RAG_EMBEDDING 回退）: %s", model_name)
    else:
        logger.info("加载 embedding 模型: %s, device=%s", model_name, device)
    try:
        _BGE_M3_MODEL = SentenceTransformer(model_name, device=device)
        return _BGE_M3_MODEL
    except Exception as e:
        if model_name != MINILM_MODEL:
            logger.warning("加载 %s 失败（%s），改用 MiniLM。建索引与检索将均为 384 维。", model_name, e)
            _BGE_M3_MODEL = SentenceTransformer(MINILM_MODEL, device=device)
            return _BGE_M3_MODEL
        raise


def embed_texts_batch(
    texts: List[str],
    model_name: str = "BAAI/bge-m3",
    device: Optional[str] = None,
    batch_size: int = 32,
    normalize: bool = True,
) -> List[List[float]]:
    """
    将文本列表批量转为向量。控制 batch_size 以控制显存。
    若环境变量要求或 BGE-M3 不可用，会使用 MiniLM。
    返回 list of list of float，长度与 texts 一致。
    """
    if not texts:
        return []
    if _prefer_minilm():
        model_name = MINILM_MODEL
    model = get_embedding_model(model_name=model_name, device=device)
    vectors = model.encode(
        texts,
        batch_size=batch_size,
        normalize_embeddings=normalize,
        show_progress_bar=len(texts) > 50,
    )
    if hasattr(vectors, "tolist"):
        vectors = vectors.tolist()
    return list(vectors)
