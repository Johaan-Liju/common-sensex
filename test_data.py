import tempfile
from pathlib import Path

import data

RSS = """<rss><channel>
<item><title>Reliance profit jumps - Reuters</title>
<link>https://news.google.com/rss/articles/abc</link>
<pubDate>Tue, 08 Dec 2026 10:00:00 GMT</pubDate>
<description>&lt;a href="x"&gt;Reliance profit &amp;amp; jumps&lt;/a&gt;&lt;font&gt;Reuters&lt;/font&gt;</description>
<source url="https://www.reuters.com">Reuters</source></item>
</channel></rss>"""

# RSS parsing
it = data.parse_news(RSS)[0]
assert it["kind"] == "news" and it["title"] == "Reliance profit jumps - Reuters"
assert it["url"] == "https://news.google.com/rss/articles/abc"
assert it["source"] == "Reuters" and it["domain"] == "www.reuters.com"
assert it["published_at"] == "2026-12-08T15:30:00+05:30", it["published_at"]
assert "<" not in it["text"] and "&amp;" not in it["text"] and "profit & jumps" in it["text"], it["text"]

# stable ids
assert data.parse_news(RSS)[0]["id"] == it["id"]
assert data.make_item("same text")["id"] == data.make_item("same text")["id"]

# make_item
u = data.make_item("Promoter pledge rumour", url="https://x.com/a")
assert u["kind"] == "user" and u["source"] == "Judge" and u["domain"] == "x.com"

# cache fallback
data.CACHE_DIR = Path(tempfile.mkdtemp())
ok = data._cached("news", "TCS", lambda: {"items": [dict(u)]}, {"items": []})
assert ok["stale"] is False and (data.CACHE_DIR / "news_TCS.json").exists()


def boom():
    raise RuntimeError("down")


bad = data._cached("news", "TCS", boom, {"items": []})
assert bad["stale"] is True and bad["fetched_at"] == ok["fetched_at"]
assert "down" in bad["error"] and bad["items"][0]["stale"] is True
none = data._cached("news", "INFY", boom, {"items": []})
assert none["items"] == [] and none["stale"] is True and "down" in none["error"]

# get_feed survives one failing fetcher
data.get_prices = lambda s: {"last_price": 1, "stale": False, "error": None, "fetched_at": "t"}
data.get_news = lambda s: (_ for _ in ()).throw(RuntimeError("news down"))
data.get_filings = lambda s: {"items": [u], "stale": False, "error": None, "fetched_at": "t"}
feed = data.get_feed("TCS")
assert feed["items"] == [u] and feed["prices"]["last_price"] == 1
assert len(feed["errors"]) == 1 and "news down" in feed["errors"][0]

print("all tests passed")
