"""NOAA IGRA 2.2 snapshots; no network access is needed by the running API."""
import argparse
import hashlib
import io
import json
import re
import zipfile
from datetime import datetime, timezone
from math import cos, radians, sin
from pathlib import Path
from urllib.request import urlopen

DATA = Path(__file__).parent / 'data' / 'igra.json'
BASE = 'https://www.ncei.noaa.gov/pub/data/igra/'


def recent(observed: datetime, now: datetime) -> bool:
    # Strictly less than five calendar years, including leap-day handling.
    try:
        cutoff = now.replace(year=now.year - 5)
    except ValueError:
        cutoff = now.replace(year=now.year - 5, day=28)
    return cutoff < observed <= now


def parse_soundings(text: str, station: str, now: datetime) -> list[dict]:
    soundings = []
    current = None
    for line in text.splitlines():
        if line.startswith('#'):
            current = None
            if line[1:12] != station:
                continue
            try:
                observed = datetime(int(line[13:17]), int(line[18:20]), int(line[21:23]),
                                    int(line[24:26]), tzinfo=timezone.utc)
            except ValueError:
                continue
            if observed <= now:
                current = {'id': station + ':' + observed.isoformat(),
                           'observedAt': observed.isoformat(), 'levels': []}
                soundings.append(current)
        elif current is not None and len(line) >= 51:
            try:
                pressure, height, temp, direction, speed = (
                    int(line[a:b]) for a, b in ((9, 15), (16, 21), (22, 27), (40, 45), (46, 51)))
            except ValueError:
                continue
            # -8888 is removed by QA; -9999 is missing. Preserve NOAA processing flags.
            if any(value in (-8888, -9999) for value in (pressure, height, temp, direction, speed)):
                continue
            kelvin = temp / 10 + 273.15
            if not (0 < pressure <= 120000 and 150 < kelvin < 350 and 0 <= direction <= 360 and 0 <= speed <= 1500):
                continue
            if any(line[i] not in ' AB' for i in (15, 21, 27)):
                continue
            current['levels'].append({
                'heightMslM': height, 'pressurePa': pressure, 'temperatureC': temp / 10,
                'airDensityKgM3': pressure / (287.05 * kelvin),
                'windFromDegrees': direction, 'windSpeedMps': speed / 10,
                'pressureFlag': line[15], 'heightFlag': line[21], 'temperatureFlag': line[27],
            })
    return [s for s in soundings if s['levels']]


def crosswind(level: dict, heading: float) -> float:
    """Heading clockwise from north; rightward horizontal wind is positive."""
    direction = radians(level['windFromDegrees'])
    east = -level['windSpeedMps'] * sin(direction)
    north = -level['windSpeedMps'] * cos(direction)
    return east * cos(radians(heading)) - north * sin(radians(heading))


def load_snapshot(now: datetime | None = None) -> dict:
    document = json.loads(DATA.read_text(encoding='utf-8'))
    now = now or datetime.now(timezone.utc)
    document['soundings'] = [dict(s, withinFiveYears=recent(datetime.fromisoformat(s['observedAt']), now))
                             for s in document['soundings'] if datetime.fromisoformat(s['observedAt']) <= now]
    return document


def refresh(station: str, output: Path = DATA) -> None:
    if not re.fullmatch(r'[A-Z0-9]{11}', station):
        raise ValueError('Use an 11-character IGRA station ID.')
    def download(url: str) -> bytes:
        with urlopen(url, timeout=60) as response:
            return response.read()
    metadata = download(BASE + 'igra2-station-list.txt').decode('utf-8')
    row = next((r for r in metadata.splitlines() if r[:11] == station), None)
    if row is None:
        raise ValueError('Station not found in NOAA metadata.')
    elevation = float(row[31:37])
    if elevation in (-999.9, -998.8):
        raise ValueError('Station elevation is missing; choose a station with known elevation.')
    directory = BASE + 'data/data-y2d/'
    index = download(directory).decode('utf-8')
    filenames = re.findall(r'href="(' + station + r'-data(?:-beg\d{4})?\.txt\.zip)"', index)
    if not filenames:
        raise ValueError('No recent archive available for this station.')
    source = directory + sorted(filenames)[-1]
    archive = download(source)
    now = datetime.now(timezone.utc)
    with zipfile.ZipFile(io.BytesIO(archive)) as zipped:
        members = [n for n in zipped.namelist() if n.endswith('.txt')]
        if len(members) != 1:
            raise ValueError('Expected one station text file in the NOAA ZIP.')
        soundings = parse_soundings(zipped.read(members[0]).decode('ascii'), station, now)
    for sounding in soundings:
        sounding['levels'] = [dict(level, heightAboveStationM=round(level['heightMslM'] - elevation, 1))
                               for level in sounding['levels'] if 0 <= level['heightMslM'] - elevation <= 5000]
    usable = [s for s in soundings if s['levels']]
    if not usable:
        raise ValueError('No usable observations in this station archive.')
    document = {
        'dataset': 'NOAA IGRA 2.2', 'downloadedAt': now.isoformat(),
        'sourceUrl': source, 'sha256': hashlib.sha256(archive).hexdigest(),
        'documentationUrl': BASE + 'data/igra2-data-format.txt',
        'station': {'id': station, 'name': row[41:71].strip(), 'latitude': float(row[12:20]),
                    'longitude': float(row[21:30]), 'elevationM': elevation},
        'densityMethod': 'Dry air: pressurePa / (287.05 * temperatureK)',
        'soundings': sorted(usable, key=lambda s: s['observedAt'])[-3:],
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    # Replace only after all network and parsing work has succeeded.
    temporary = output.with_suffix('.tmp')
    temporary.write_text(json.dumps(document, indent=2) + '\n', encoding='utf-8')
    temporary.replace(output)
    print(f'Saved {len(document["soundings"])} soundings from {source} to {output}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--station', default='USM00072201')
    args = parser.parse_args()
    refresh(args.station)
