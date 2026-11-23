"""Read FlySight 1/2 GNSS logs for measured-versus-modeled comparisons."""
import csv
import io
import json
from datetime import datetime, timezone
from math import isfinite
from pathlib import Path

from .models import SimulationError

SAMPLES = Path(__file__).resolve().parents[2] / 'local-data' / 'telemetry'


def parse_flysight(content: str) -> dict:
    rows = list(csv.reader(io.StringIO(content.lstrip('\ufeff'))))
    columns = None
    records = []
    v2 = any(row and row[0] == '$FLYS' for row in rows[:20])
    for row in rows:
        if not row:
            continue
        if v2:
            if row[:2] == ['$COL', 'GNSS']:
                columns = row[2:]
            elif row[0] == '$GNSS' and columns:
                records.append(dict(zip(columns, row[1:])))
        elif columns is None:
            columns = [cell.strip() for cell in row]
        else:
            records.append(dict(zip(columns, row)))
    if not columns or not {'time', 'hMSL', 'velD'}.issubset(columns):
        raise SimulationError('telemetry', 'Choose a FlySight GNSS CSV containing time, hMSL and velD. SENSOR.CSV alone is not a jump track.')
    samples = []
    rejected = 0
    for row in records:
        try:
            observed = datetime.fromisoformat(row['time'].replace('Z', '+00:00'))
            if observed.tzinfo is None or observed > datetime.now(timezone.utc):
                raise ValueError('Missing timezone or future sample')
            height, velocity = float(row['hMSL']), float(row['velD'])
            if not all(isfinite(v) for v in (height, velocity)) or not -500 <= height <= 86000 or abs(velocity) > 500:
                raise ValueError('Invalid physical value')
            # Use recorded receiver accuracy, not a claim of independent certification.
            for field, maximum in (('vAcc', 30), ('sAcc', 5)):
                if field in row:
                    value = float(row[field])
                    if not isfinite(value) or not 0 <= value <= maximum:
                        raise ValueError('Poor reported accuracy')
            if 'gpsFix' in row and int(row['gpsFix']) != 3:
                raise ValueError('Not a 3D fix')
            if 'numSV' in row and int(row['numSV']) < 4:
                raise ValueError('Too few satellites')
            epoch = observed.timestamp()
            if samples and epoch <= samples[-1]['epoch']:
                raise ValueError('Non-increasing time')
        except (KeyError, ValueError, OverflowError):
            rejected += 1
            continue
        samples.append({'epoch': epoch, 'heightMslM': height, 'velocityMps': velocity})
    if len(samples) < 3:
        raise SimulationError('telemetry', 'Fewer than three valid GPS samples remain after timestamp and accuracy checks.')
    start = samples[0]['epoch']
    for sample in samples:
        sample['timeS'] = round(sample.pop('epoch') - start, 6)
    return {
        'format': 'FlySight 2 GNSS' if v2 else 'FlySight 1 GNSS',
        'observedAt': datetime.fromtimestamp(start, timezone.utc).isoformat(),
        'samples': samples, 'accepted': len(samples), 'rejected': rejected,
        'qualityNote': 'Receiver-reported vAcc ≤30 m, sAcc ≤5 m/s when present; 3D fix and ≥4 satellites when reported. Missing accuracy fields are not independently verified. CSV units must match the FlySight specification (m, m/s).',
    }


def sample_catalog() -> list[dict]:
    manifest = SAMPLES / 'catalog.json'
    if not manifest.exists():
        return []
    from .weather import recent
    now = datetime.now(timezone.utc)
    return [dict(item, withinFiveYears=recent(datetime.fromisoformat(item['observedAt']), now))
            for item in json.loads(manifest.read_text(encoding='utf-8'))
            if (SAMPLES / (item['id'] + '.csv')).exists()]
