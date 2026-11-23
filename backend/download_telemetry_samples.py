"""Download public provider demo logs for local use; does not redistribute their data."""
import hashlib
import json
from datetime import datetime, timezone
from urllib.request import urlopen

from terminal.telemetry import SAMPLES, parse_flysight

SOURCES = [
    ('groundrush-2026', 'Groundrush public sample jump · 2026', 'https://groundrush.io/sample-jump.csv',
     'https://groundrush.io/', 'Provider demo, not independently certified; wingsuit-style flight may include lift and turns.'),
    ('flysight-manufacturer', 'FlySight manufacturer Prodigy 2 wingsuit example', 'https://flysight.ca/docs/sample.csv',
     'https://flysight.ca/examples/', 'Manufacturer describes a Prodigy 2 wingsuit flight with changing heading and wind. A vertical drag-only model cannot reproduce its lift dynamics.'),
]

SAMPLES.mkdir(parents=True, exist_ok=True)
catalog = []
for identifier, title, url, page, note in SOURCES:
    with urlopen(url, timeout=60) as response:
        raw = response.read(5_000_001)
    if len(raw) > 5_000_000:
        raise ValueError('Sample file exceeds 5 MB.')
    parsed = parse_flysight(raw.decode('utf-8-sig'))
    (SAMPLES / (identifier + '.csv')).write_bytes(raw)
    catalog.append({'id': identifier, 'title': title, 'sourceUrl': url, 'providerUrl': page,
                    'observedAt': parsed['observedAt'], 'note': note,
                    'downloadedAt': datetime.now(timezone.utc).isoformat(),
                    'sha256': hashlib.sha256(raw).hexdigest(),
                    'reuse': 'Public provider demo downloaded for local analysis. No separate dataset redistribution licence established; raw logs remain gitignored.'})
    print(title, parsed['observedAt'], parsed['accepted'], 'accepted,', parsed['rejected'], 'rejected')
(SAMPLES / 'catalog.json').write_text(json.dumps(catalog, indent=2) + '\n', encoding='utf-8')
