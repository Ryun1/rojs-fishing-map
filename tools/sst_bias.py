"""Check the Open-Meteo forecast sea temperature against the app's normal (data/sst-normal.json).

Fetches hourly sea_surface_temperature from the public Open-Meteo marine API at Madalena's
wavePt from 2022-11-23 (start of the history) to yesterday, takes daily means, subtracts the
normal for that day of year and prints the mean bias, the bias per month and n. A bias that
is steady and of one sign suggests an offset in sst-normal.json (see docs/research/conditions.md 5.2).

Usage (from the repository root): python3 -I tools/sst_bias.py
Python standard library only; needs network access, sends no personal data.
"""
import datetime
import json
import os
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
START = datetime.date(2022, 11, 23)
API = "https://marine-api.open-meteo.com/v1/marine"


def fetch(lat, lon, a, b):
    q = urllib.parse.urlencode({"latitude": lat, "longitude": lon, "hourly": "sea_surface_temperature",
                                "start_date": a.isoformat(), "end_date": b.isoformat(), "timezone": "GMT"})
    req = urllib.request.Request(API + "?" + q, headers={"User-Agent": "sst-bias-check"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.load(r)["hourly"]


def main():
    spots = json.load(open(os.path.join(ROOT, "data", "spots.json"), encoding="utf-8"))["spots"]
    lat, lon = next(s["wavePt"] for s in spots if s["id"] == "madalena")
    normal = json.load(open(os.path.join(ROOT, "data", "sst-normal.json"), encoding="utf-8"))["days"]
    end = datetime.date.today() - datetime.timedelta(days=1)
    sums = {}
    y = START.year
    while y <= end.year:
        a, b = max(START, datetime.date(y, 1, 1)), min(end, datetime.date(y, 12, 31))
        h = fetch(lat, lon, a, b)
        for t, v in zip(h["time"], h["sea_surface_temperature"]):
            if v is not None:
                s = sums.setdefault(t[:10], [0.0, 0])
                s[0] += v
                s[1] += 1
        y += 1
    per = {}
    for day, (tot, n) in sorted(sums.items()):
        d = datetime.date.fromisoformat(day)
        doy = min((d - datetime.date(d.year, 1, 1)).days, len(normal) - 1)
        per.setdefault(d.month, []).append(tot / n - normal[doy])
    allv = [v for m in per.values() for v in m]
    print(f"point {lat}, {lon}; {START} to {end}; n = {len(allv)} days")
    print(f"mean bias (forecast SST minus normal): {sum(allv) / len(allv):+.2f} C")
    for m in sorted(per):
        print(f"  month {m:2d}: {sum(per[m]) / len(per[m]):+.2f} C  (n = {len(per[m])})")


if __name__ == "__main__":
    main()
