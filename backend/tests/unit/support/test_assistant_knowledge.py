"""Unit tests for the assistant markdown knowledge base."""

from __future__ import annotations

from pathlib import Path

from lending.support.application.assistant_ports import KnowledgeArticle
from lending.support.infrastructure.assistant_knowledge import MarkdownKnowledgeBase


def test_markdown_knowledge_base_search_by_title_and_slug() -> None:
    articles = [
        KnowledgeArticle(
            slug="how-to-repay",
            title="How do I repay my loan?",
            topics=["repayment"],
            body="You can repay your loan using MTN MoMo or Airtel Money.",
        ),
        KnowledgeArticle(
            slug="id-photo-tips",
            title="How to take clear ID photos",
            topics=["id_check"],
            body="Make sure your National ID is flat and well-lit with no glare.",
        ),
    ]
    kb = MarkdownKnowledgeBase(articles)

    results = kb.search("repay loan")
    assert len(results) >= 1
    assert results[0].slug == "how-to-repay"

    results_id = kb.search("photo id")
    assert len(results_id) >= 1
    assert results_id[0].slug == "id-photo-tips"


def test_markdown_knowledge_base_loads_real_articles() -> None:
    knowledge_dir = Path(__file__).resolve().parents[3] / "config" / "knowledge"
    kb = MarkdownKnowledgeBase.load_from_dir(knowledge_dir)
    articles = kb.all_articles()

    assert len(articles) == 56

    # Test common borrower queries
    repay_res = kb.search("how can I repay early?")
    assert any("repay" in a.slug for a in repay_res)

    payout_res = kb.search("payout failed money not received")
    assert any("payout" in a.slug for a in payout_res)
