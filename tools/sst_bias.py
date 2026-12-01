"""Measure the bias of the Open-Meteo model sea temperature against observed OISST, and compare both with the normal.

Fetches hourly sea_surface_temperature from the public Open-Meteo marine API at Madalena's wavePt
from 2022-11-23 (start of the history) to yesterday and takes daily means. It also fetches observed
daily NOAA OISST v2.1 (CoastWatch ERDDAP, keyless) at the cell nearest that point, for the same days
(OISST lags a couple of weeks, so only the days both have are used). It prints, with n and per month:
  1. model minus OISST: the model's own bias. If |mean| >= 0.2 C and the months agree in sign, put it in
     data/sst-normal.json as "offset" and make sstNormal return days[doy] + offset, so the anomaly is
     (model - bias) - normal. Measured 2026-12-01: +0.01 C, months mixed, so no offset.
  2. model minus the 1991-2020 normal (the old comparison; mixes model bias with real warming).
  3. OISST minus the normal: the real anomaly over the period.
See docs/research/conditions.md 5.2.

Usage (from the repository root): python3 -I tools/sst_bias.py
Python standard library only; needs network access, sends no personal data.
"""
import datetime
import json
import os
import time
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


def oisst_last(lat, lon):
    """Date (as text) of the last day in the dataset, from a request for its final time step."""
    clat, clon = int(lat // 0.25) * 0.25 + 0.125, int(lon // 0.25) * 0.25 + 0.125
    url = ("https://coastwatch.pfeg.noaa.gov/erddap/griddap/ncdcOisst21Agg_LonPM180.csv?sst"
           f"%5B(last)%5D%5B(0.0)%5D%5B({clat})%5D%5B({clon})%5D")
    for attempt in range(5):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "sst-bias-check"})
            with urllib.request.urlopen(req, timeout=300) as r:
                return r.read().decode().splitlines()[2][:10]
        except Exception as e:
            err = e
            time.sleep(20)
    raise SystemExit(f"OISST request failed: {err}")


def oisst(lat, lon, a, b):
    """Daily observed SST at the OISST cell (centres on .125/.375/.625/.875) nearest lat, lon."""
    clat, clon = int(lat // 0.25) * 0.25 + 0.125, int(lon // 0.25) * 0.25 + 0.125
    url = ("https://coastwatch.pfeg.noaa.gov/erddap/griddap/ncdcOisst21Agg_LonPM180.csv?sst"
           f"%5B({a.isoformat()}):1:({b.isoformat()})%5D%5B(0.0)%5D%5B({clat})%5D%5B({clon})%5D")
    for attempt in range(5):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "sst-bias-check"})
            with urllib.request.urlopen(req, timeout=300) as r:
                rows = r.read().decode().splitlines()[2:]
            return clat, clon, {row[:10]: float(row.split(",")[4]) for row in rows if row.split(",")[4] not in ("", "NaN")}
        except Exception as e:  # ERDDAP answers 503 now and then
            err = e
            time.sleep(20)
    raise SystemExit(f"OISST request failed for {a} to {b}: {err}")


def stats(title, per):
    allv = [v for m in per.values() for v in m]
    print(f"{title}: mean {sum(allv) / len(allv):+.2f} C, n = {len(allv)} days")
    for m in sorted(per):
        print(f"  month {m:2d}: {sum(per[m]) / len(per[m]):+.2f} C  (n = {len(per[m])})")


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
    # observed: one request per year, cut at the last day the dataset has (it lags by about two weeks)
    last = datetime.date.fromisoformat(oisst_last(lat, lon))
    obs = {}
    y = START.year
    while y <= end.year:
        a, b = max(START, datetime.date(y, 1, 1)), min(end, last, datetime.date(y, 12, 31))
        if a > b:
            break
        clat, clon, got = oisst(lat, lon, a, b)
        obs.update(got)
        y += 1
    mo, mn, on = {}, {}, {}
    for day in sorted(sums):
        if day not in obs:
            continue
        d = datetime.date.fromisoformat(day)
        norm = normal[min((d - datetime.date(d.year, 1, 1)).days, len(normal) - 1)]
        m = sums[day][0] / sums[day][1]
        mo.setdefault(d.month, []).append(m - obs[day])
        mn.setdefault(d.month, []).append(m - norm)
        on.setdefault(d.month, []).append(obs[day] - norm)
    print(f"model point {lat}, {lon}; OISST cell {clat}, {clon}; {START} to {max(obs)}")
    stats("1. model minus observed OISST (model bias)", mo)
    stats("2. model minus 1991-2020 normal", mn)
    stats("3. observed OISST minus 1991-2020 normal (real anomaly)", on)


if __name__ == "__main__":
    main()
