"""U.S. Standard Atmosphere 1976, lower-atmosphere equations (0–86 km)."""
from math import exp

EARTH_RADIUS_M = 6356766.0
G0 = 9.80665
R_AIR = 8314.32 / 28.9644
HEIGHTS = (0, 11000, 20000, 32000, 47000, 51000, 71000, 84852)
LAPSES = (-0.0065, 0, 0.001, 0.0028, 0, -0.0028, -0.002)


def standard_density(geometric_altitude_m: float) -> float:
    if not 0 <= geometric_altitude_m <= 86000:
        raise ValueError('Standard atmosphere supports 0–86000 m above mean sea level.')
    height = EARTH_RADIUS_M * geometric_altitude_m / (EARTH_RADIUS_M + geometric_altitude_m)
    temperature, pressure = 288.15, 101325.0
    for lower, upper, lapse in zip(HEIGHTS, HEIGHTS[1:], LAPSES):
        delta = min(height, upper) - lower
        next_temperature = temperature + lapse * delta
        pressure *= (temperature / next_temperature) ** (G0 / (R_AIR * lapse)) if lapse else exp(-G0 * delta / (R_AIR * temperature))
        temperature = next_temperature
        if height <= upper:
            break
    return pressure / (R_AIR * temperature)
