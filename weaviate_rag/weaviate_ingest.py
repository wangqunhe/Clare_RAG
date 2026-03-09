"""
Weaviate 入库：Schema（text, source, page_number, chunk_index）+ 自定义向量，开启 BM25。
当官方 client（gRPC）连接失败但 curl 能 200 时，可设 USE_WEAVIATE_REST_INGEST=1 改用纯 REST 入库。
"""
import logging
import os
from typing import Any, List, Optional

logger = logging.getLogger(__name__)

# BGE-M3 向量维度
BGE_M3_DIMENSION = 1024

# 默认 collection 名（可与现有 GenAICourses 并存，建议新 pipeline 用新名避免与旧索引混淆）
DEFAULT_RAG_COLLECTION = "RAGChunksBGE"


def _safe_str(s: Any) -> str:
    """转为 str 并保证可安全序列化为 UTF-8，避免 ascii codec 错误。"""
    if s is None:
        return ""
    t = str(s).strip()
    return t.encode("utf-8", errors="replace").decode("utf-8")


def _ascii_key(key: str) -> str:
    """移除 API Key 中的非 ASCII 字符，避免 'ascii codec can't encode'。若 Key 含非 ASCII 请从控制台重新复制。"""
    out = "".join(c for c in (key or "") if ord(c) < 128)
    if len(out) != len(key or ""):
        logger.warning("WEAVIATE_API_KEY 含非 ASCII 字符已移除；若连接失败请从 Weaviate 控制台重新复制 Key。")
    return out.strip()


def _get_client(weaviate_url: str, weaviate_api_key: str):
    import weaviate
    from weaviate.classes.init import Auth
    try:
        from weaviate.classes.init import AdditionalConfig, Timeout
        _has_timeout = True
    except ImportError:
        _has_timeout = False
    url = (weaviate_url or "").strip()
    key = _ascii_key(weaviate_api_key or "")
    if not url:
        raise ValueError("WEAVIATE_URL 不能为空")
    if not key:
        raise ValueError(
            "WEAVIATE_API_KEY 为空或仅含非 ASCII 字符。请从 Weaviate Cloud 控制台复制 API Key 并设置环境变量。"
        )
    kwargs = dict(
        cluster_url=url,
        auth_credentials=Auth.api_key(key),
    )
    if _has_timeout:
        kwargs["additional_config"] = AdditionalConfig(
            timeout=Timeout(init=60, query=120, insert=180),
        )
    return weaviate.connect_to_weaviate_cloud(**kwargs)


def ensure_collection(
    client: Any,
    collection_name: str = DEFAULT_RAG_COLLECTION,
    delete_existing: bool = False,
) -> None:
    """
    确保 Weaviate 中存在目标 collection：text（可 BM25）、source、page_number、chunk_index，自定义向量。
    """
    from weaviate.classes.config import Configure, Property, DataType

    if delete_existing:
        try:
            coll = client.collections.get(collection_name)
            coll.config.delete()
            logger.info("已删除 collection: %s", collection_name)
        except Exception as e:
            logger.debug("删除 collection 时（可能本不存在）: %s", e)

    try:
        _ = client.collections.get(collection_name)
        logger.info("collection 已存在: %s", collection_name)
        return
    except Exception:
        pass

    # 自带向量，无 vectorizer；TEXT 属性默认参与 BM25（inverted index）
    try:
        client.collections.create(
            name=collection_name,
            vector_config=Configure.Vectors.self_provided(),
            properties=[
                Property(name="text", data_type=DataType.TEXT),
                Property(name="source", data_type=DataType.TEXT),
                Property(name="page_number", data_type=DataType.INT),
                Property(name="chunk_index", data_type=DataType.INT),
            ],
        )
        logger.info("已创建 collection: %s", collection_name)
    except Exception as e:
        logger.exception("创建 collection 失败: %s", e)
        raise


def ingest_chunks(
    client: Any,
    chunks: List[dict],
    vectors: List[List[float]],
    collection_name: str = DEFAULT_RAG_COLLECTION,
    batch_size: int = 50,
) -> int:
    """
    将块与向量批量写入 Weaviate。chunks 每项含 text, source, page_number, chunk_index。
    """
    from weaviate.classes.data import DataObject

    if len(chunks) != len(vectors):
        raise ValueError("chunks 与 vectors 长度不一致")

    coll = client.collections.get(collection_name)
    inserted = 0
    for i in range(0, len(chunks), batch_size):
        batch_chunks = chunks[i : i + batch_size]
        batch_vectors = vectors[i : i + batch_size]
        objects = []
        for c, vec in zip(batch_chunks, batch_vectors):
            page = c.get("page_number")
            if page is None and "page_number" in c:
                page = c["page_number"]
            try:
                obj = DataObject(
                    properties={
                        "text": _safe_str(c.get("text") or ""),
                        "source": _safe_str(c.get("source") or "unknown"),
                        "page_number": int(page) if page is not None else 0,
                        "chunk_index": int(c.get("chunk_index", 0)),
                    },
                    vector=vec,
                )
                objects.append(obj)
            except Exception as e:
                logger.warning("跳过无效块: %s", e)
                continue
        if objects:
            coll.data.insert_many(objects)
            inserted += len(objects)
    return inserted


def _rest_base(weaviate_url: str) -> str:
    u = (weaviate_url or "").strip().rstrip("/")
    if not u.startswith("http"):
        u = "https://" + u
    return u.rstrip("/") + "/v1"


def _ensure_schema_rest(
    base: str,
    api_key: str,
    collection_name: str,
    clear_first: bool,
) -> None:
    import httpx
    key = _ascii_key(api_key or "")
    headers = {"Authorization": f"Bearer {key}", "Content-Type": "application/json"}
    if clear_first:
        try:
            r = httpx.delete(f"{base}/schema/{collection_name}", headers=headers, timeout=30)
            if r.status_code in (200, 204, 404):
                logger.info("REST: 已删除 collection %s", collection_name)
        except Exception as e:
            logger.debug("REST 删除 collection: %s", e)
    try:
        r = httpx.get(f"{base}/schema/{collection_name}", headers=headers, timeout=10)
        if r.status_code == 200:
            logger.info("REST: collection 已存在: %s", collection_name)
            return
    except Exception:
        pass
    body = {
        "class": collection_name,
        "properties": [
            {"name": "text", "dataType": ["text"]},
            {"name": "source", "dataType": ["text"]},
            {"name": "page_number", "dataType": ["int"]},
            {"name": "chunk_index", "dataType": ["int"]},
        ],
        "vectorizer": "none",
    }
    r = httpx.post(f"{base}/schema", json=body, headers=headers, timeout=30)
    r.raise_for_status()
    logger.info("REST: 已创建 collection: %s", collection_name)


def _ingest_chunks_rest(
    base: str,
    api_key: str,
    chunks: List[dict],
    vectors: List[List[float]],
    collection_name: str,
    batch_size: int = 50,
) -> int:
    import httpx
    if len(chunks) != len(vectors):
        raise ValueError("chunks 与 vectors 长度不一致")
    key = _ascii_key(api_key or "")
    headers = {"Authorization": f"Bearer {key}", "Content-Type": "application/json"}
    inserted = 0
    for i in range(0, len(chunks), batch_size):
        batch_chunks = chunks[i : i + batch_size]
        batch_vectors = vectors[i : i + batch_size]
        objects = []
        for c, vec in zip(batch_chunks, batch_vectors):
            page = c.get("page_number")
            if page is None and "page_number" in c:
                page = c["page_number"]
            objects.append({
                "class": collection_name,
                "properties": {
                    "text": _safe_str(c.get("text") or ""),
                    "source": _safe_str(c.get("source") or "unknown"),
                    "page_number": int(page) if page is not None else 0,
                    "chunk_index": int(c.get("chunk_index", 0)),
                },
                "vector": vec,
            })
        if not objects:
            continue
        r = httpx.post(f"{base}/batch/objects", json={"objects": objects}, headers=headers, timeout=120)
        r.raise_for_status()
        inserted += len(objects)
    return inserted


def run_ingest(
    weaviate_url: str,
    weaviate_api_key: str,
    chunks: List[dict],
    vectors: List[List[float]],
    collection_name: str = DEFAULT_RAG_COLLECTION,
    clear_first: bool = False,
) -> int:
    """连接 Weaviate，确保 collection 存在并写入数据。返回写入条数。"""
    use_rest = (os.getenv("USE_WEAVIATE_REST_INGEST") or "").strip().lower() in ("1", "true", "yes")
    if use_rest:
        base = _rest_base(weaviate_url)
        _ensure_schema_rest(base, weaviate_api_key, collection_name, clear_first)
        return _ingest_chunks_rest(base, weaviate_api_key, chunks, vectors, collection_name)
    try:
        client = _get_client(weaviate_url, weaviate_api_key)
    except Exception as e:
        logger.warning("官方 client 连接失败（%s），改用 REST 入库", e)
        base = _rest_base(weaviate_url)
        _ensure_schema_rest(base, weaviate_api_key, collection_name, clear_first)
        return _ingest_chunks_rest(base, weaviate_api_key, chunks, vectors, collection_name)
    try:
        ensure_collection(client, collection_name=collection_name, delete_existing=clear_first)
        return ingest_chunks(client, chunks, vectors, collection_name=collection_name)
    finally:
        client.close()
