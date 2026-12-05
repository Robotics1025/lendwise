"""Knowledge base indexed from markdown articles in backend/config/knowledge."""

from __future__ import annotations

import re
from pathlib import Path

import yaml  # type: ignore[import-untyped]

from lending.support.application.assistant_ports import KnowledgeArticle, KnowledgeBase

_WORD_RE = re.compile(r"[a-z0-9]+")
_STOP_WORDS = frozenset(
    {
        "a",
        "an",
        "the",
        "and",
        "or",
        "in",
        "on",
        "at",
        "to",
        "for",
        "of",
        "with",
        "is",
        "it",
        "my",
        "i",
        "do",
        "can",
        "how",
        "what",
        "why",
    }
)


def _tokenize(text: str) -> list[str]:
    return [w for w in _WORD_RE.findall(text.lower()) if len(w) > 1 and w not in _STOP_WORDS]


class MarkdownKnowledgeBase(KnowledgeBase):
    def __init__(self, articles: list[KnowledgeArticle]) -> None:
        self._articles = list(articles)

    @classmethod
    def load_from_dir(cls, directory: Path) -> MarkdownKnowledgeBase:
        articles: list[KnowledgeArticle] = []
        if not directory.exists():
            return cls([])

        for p in sorted(directory.glob("*.md")):
            if p.name in ("index.md", "GAPS.md"):
                continue
            text = p.read_text(encoding="utf-8")
            if text.startswith("---"):
                parts = text.split("---", 2)
                if len(parts) >= 3:
                    meta = yaml.safe_load(parts[1]) or {}
                    slug = str(meta.get("slug") or p.stem)
                    title = str(meta.get("title") or slug)
                    raw_topics = meta.get("topics") or []
                    topics = [str(t) for t in raw_topics] if isinstance(raw_topics, list) else []
                    body = parts[2].strip()
                    articles.append(
                        KnowledgeArticle(
                            slug=slug,
                            title=title,
                            topics=topics,
                            body=body,
                        )
                    )
        return cls(articles)

    def all_articles(self) -> list[KnowledgeArticle]:
        return list(self._articles)

    def search(self, query: str, *, limit: int = 3) -> list[KnowledgeArticle]:
        if not self._articles:
            return []

        query_lower = query.lower().strip()
        tokens = _tokenize(query)
        if not tokens:
            return self._articles[:limit]

        scored: list[tuple[float, KnowledgeArticle]] = []

        for article in self._articles:
            title_lower = article.title.lower()
            slug_lower = article.slug.lower()
            body_lower = article.body.lower()
            topics_joined = " ".join(article.topics).lower()

            score = 0.0

            # Exact phrase bonus
            if query_lower in title_lower:
                score += 30.0
            if query_lower in body_lower:
                score += 15.0

            for tok in tokens:
                if tok in title_lower:
                    score += 10.0
                if tok in slug_lower:
                    score += 8.0
                if tok in topics_joined:
                    score += 6.0
                # Count frequency in body (capped to prevent long articles dominating)
                body_count = min(body_lower.count(tok), 5)
                score += body_count * 1.5

            if score > 0:
                scored.append((score, article))

        scored.sort(key=lambda pair: pair[0], reverse=True)
        results = [article for _, article in scored[:limit]]
        if not results:
            results = self._articles[:limit]
        return results
