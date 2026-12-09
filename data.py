"""Live data layer: prices, news, NSE filings. Falls back to data/cache/ when a source is down."""
import hashlib
import html
import json
import re
import sys
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.parse import quote_plus, urlparse

import requests
import yfinance as yf

if sys.platform == "win32":
    # Antivirus HTTPS scanning re-signs traffic with a root only the Windows store trusts:
    # make requests (via truststore) and yfinance's libcurl (via a PEM bundle) use that store.
    import os, ssl, tempfile
    import certifi
    import truststore
    truststore.inject_into_ssl()
    _pem = Path(tempfile.gettempdir()) / "promptwaves_ca.pem"
    _pem.write_text(Path(certifi.where()).read_text() + "".join(
        ssl.DER_cert_to_PEM_cert(c) for c, enc, _ in ssl.enum_certificates("ROOT") if enc == "x509_asn"))
    os.environ["CURL_CA_BUNDLE"] = str(_pem)

IST = timezone(timedelta(hours=5, minutes=30))
CACHE_DIR = Path(__file__).parent / "data" / "cache"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36"

UNIVERSE = {
    "RELIANCE": {"name": "Reliance Industries", "sector": "Energy", "site": "ril.com"},
    "TCS": {"name": "Tata Consultancy Services", "sector": "IT", "site": "tcs.com"},
    "HDFCBANK": {"name": "HDFC Bank", "sector": "Financials", "site": "hdfcbank.com"},
    "INFY": {"name": "Infosys", "sector": "IT", "site": "infosys.com"},
    "ITC": {"name": "ITC", "sector": "FMCG", "site": "itcportal.com"},
}


def now_ist():
    return datetime.now(IST).isoformat(timespec="seconds")


def strip_html(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s or ""))).strip()


def _item(kind, source, domain, title, text, url, published_at):
    key = url or text
    return {
        "id": hashlib.sha1(key.encode()).hexdigest()[:10], "kind": kind, "source": source,
        "domain": domain, "title": title, "text": text, "url": url,
        "published_at": published_at, "fetched_at": now_ist(), "stale": False,
    }


def make_item(text, source="Judge", url=None):
    return _item("user", source, urlparse(url).netloc if url else "", text[:80], text, url, now_ist())


def _cached(kind, symbol, fetch, empty):
    """Run fetch(); on success save it, on failure return the saved copy marked stale."""
    path = CACHE_DIR / f"{kind}_{symbol}.json"
    try:
        res = fetch()
        res.update(fetched_at=now_ist(), stale=False, error=None)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(res))
        return res
    except Exception as e:
        err = f"{kind} {symbol}: {type(e).__name__}: {e}"
        if path.exists():
            res = json.loads(path.read_text())  # keeps its original fetched_at
            for it in res.get("items", []):
                it["stale"] = True
        else:
            res = dict(empty, fetched_at=None)
        return dict(res, stale=True, error=err)


def get_prices(symbol):
    def fetch():
        out = {}
        for key, tick in (("stock", symbol + ".NS"), ("nifty", "^NSEI")):
            closes = yf.Ticker(tick).history(period="3y")["Close"].dropna()
            if len(closes) < 2:
                raise ValueError(f"no price history for {tick}")
            out[key] = {d.strftime("%Y-%m-%d"): round(float(v), 2) for d, v in closes.items()}
        v = list(out["stock"].values())
        return {"last_price": v[-1], "change_1d_pct": round((v[-1] / v[-2] - 1) * 100, 2),
                "closes": out["stock"], "nifty_closes": out["nifty"]}
    return _cached("prices", symbol, fetch,
                   {"last_price": None, "change_1d_pct": None, "closes": {}, "nifty_closes": {}})


def parse_news(xml_text):
    items = []
    for it in ET.fromstring(xml_text).iter("item"):
        src = it.find("source")
        title = strip_html(it.findtext("title"))
        pub = it.findtext("pubDate")
        when = parsedate_to_datetime(pub).astimezone(IST).isoformat(timespec="seconds") if pub else None
        items.append(_item(
            "news", src.text if src is not None else "Google News",
            urlparse(src.get("url", "")).netloc if src is not None else "news.google.com",
            title, strip_html(it.findtext("description")) or title, it.findtext("link"), when))
    return items[:15]


def search_news(query, days=2):
    """Live Google News RSS search; returns parsed items (raises on network errors)."""
    q = quote_plus(f"{query} when:{days}d")
    r = requests.get(f"https://news.google.com/rss/search?q={q}&hl=en-IN&gl=IN&ceid=IN:en",
                     headers={"User-Agent": UA}, timeout=20)
    r.raise_for_status()
    return parse_news(r.content)


def get_news(symbol):
    return _cached("news", symbol, lambda: {"items": search_news(UNIVERSE[symbol]["name"], 7)}, {"items": []})


def _ist_str(s):  # NSE format "09-Dec-2026 19:16:51", already IST
    return datetime.strptime(s, "%d-%b-%Y %H:%M:%S").replace(tzinfo=IST).isoformat(timespec="seconds")


def get_filings(symbol):
    # NSE's all-company RSS feed gives 0-2 items per symbol, so use the corporate-announcements
    # JSON endpoint (as nsetools / stock-nse-india do): warm cookies on the homepage first.
    def fetch():
        s = requests.Session()
        s.headers.update({"User-Agent": UA, "Accept": "*/*", "Accept-Language": "en-US,en;q=0.9",
                          "Referer": "https://www.nseindia.com/"})
        s.get("https://www.nseindia.com", timeout=20)
        r = s.get("https://www.nseindia.com/api/corporate-announcements",
                  params={"index": "equities", "symbol": symbol}, timeout=30)
        r.raise_for_status()
        rows = sorted(r.json(), key=lambda a: a["sort_date"], reverse=True)[:10]
        return {"items": [_item("filing", "NSE", "nseindia.com", f'{a["desc"]}: {(a["attchmntText"] or "")[:90]}'.strip(": "), f'{a["desc"]}. {a["attchmntText"] or ""}'.strip(),
                                a["attchmntFile"] or "https://www.nseindia.com/companies-listing/corporate-filings-announcements",
                                _ist_str(a["an_dt"])) for a in rows]}
    return _cached("filings", symbol, fetch, {"items": []})


def get_feed(symbol):
    parts, errors = {}, []
    for name, fn in (("prices", get_prices), ("news", get_news), ("filings", get_filings)):
        try:
            parts[name] = fn(symbol)
        except Exception as e:  # a fetcher must not stop the others
            parts[name] = {"items": [], "fetched_at": None, "stale": True, "error": f"{name}: {e}"}
        if parts[name].get("error"):
            errors.append(parts[name]["error"])
    return {"prices": parts["prices"], "items": parts["news"]["items"] + parts["filings"]["items"],
            "errors": errors, "sources": {k: v for k, v in parts.items() if k != "prices"}}


if __name__ == "__main__":
    sym = (sys.argv[1] if len(sys.argv) > 1 else "RELIANCE").upper()
    f = get_feed(sym)
    p = f["prices"]
    print(f"{sym} last price: {p['last_price']} ({p['change_1d_pct']}% 1d), fetched_at {p['fetched_at']}, "
          f"{len(p['closes'])} stock closes, {len(p['nifty_closes'])} Nifty closes")
    for kind in ("news", "filings"):
        src = f["sources"][kind]
        print(f"{kind}: {len(src['items'])} items")
        for it in src["items"][:3]:
            print(f"  - {it['title']} [{it['source']}]")
    for name, d in (("prices", p), *f["sources"].items()):
        print(f"{name}: {'STALE' if d['stale'] else 'LIVE'} (fetched_at {d['fetched_at']})")
    print("errors:", f["errors"] or "none")
