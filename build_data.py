# -*- coding: utf-8 -*-
"""
Build JSON data files for the GitHub Pages travel dashboard.
Usage:
    python build_data.py                 # build all (geom, county dates, flights)
    python build_data.py --flights       # rebuild flights.json only
    python build_data.py --counties-only # rebuild counties_dates.json only (no shapefile needed)
"""

import argparse
import datetime as dt
import json
import math
import re
from functools import lru_cache
from pathlib import Path

import numpy as np
import pandas as pd

# =============================================================================
# Config (adjust paths to match your local machine)
# =============================================================================
REPO_DIR = Path(__file__).resolve().parent
DATA_DIR = REPO_DIR  # the site loads these JSON files from the repo root

COUNTY_DIR = Path(r"C:\Users\amste\Documents\Python\County Hosting")
SHAPEFILE = COUNTY_DIR / r"cb_2024_us_county_5m\cb_2024_us_county_5m.shp"
SHEET_URL = (
    "https://docs.google.com/spreadsheets/d/"
    "1VN97wHIbw2C3bNeIRyO8OfazNnvMg9hCadJ4L4pfkeo/export?format=csv"
)

FLIGHT_DIR = Path(r"C:\Users\amste\Documents\Python")
AIRPORT_LOOKUP = FLIGHT_DIR / "Airport Coordinate Lookup.csv"
NPIAS_PATH = COUNTY_DIR / "NPIAS.xlsx"

SIMPLIFY_TOL = 0.001
GRID_SIZE = 0.0001
BASELINE_YEAR = 2010
EARTH_RADIUS_MI = 3958.756

STATUSES = [
    ("Lived In",         "LIVED",     "l", "#000080"),
    ("Stayed Overnight", "SLEPT",     "s", "#4169e1"),
    ("Visited",          "VISITED",   "v", "#6bc3e6"),
    ("Transited",        "TRANSITED", "t", "#b6ddfa"),
]

DEFAULT_COLOR = "#1a1a1a"
AIRLINE_COLORS = {
    "JBU": "#004a8f", "DAL": "#7a0000", "AAL": "darkgreen", "UAL": "#0c9df7",
    "SWA": "#cc5500", "CPA": "#006564", "HDA": "#B40434", "AFR": "#002157",
    "EIN": "#006472", "EZY": "#FF6600", "NKS": "#FFEC00", "QFA": "#E0001B",
    "VIR": "#E4002B", "ASA": "#01426A", "NOZ": "#EB0324", "BAW": "#2A5C9A",
    "RYR": "#073590", "ICE": "#003A7B", "SWR": "#E60005",
}
AIRLINE_NAMES = {
    "JBU": "JetBlue", "DAL": "Delta", "AAL": "American", "UAL": "United",
    "CPA": "Cathay Pacific", "HDA": "Dragon", "AFR": "Air France",
    "EIN": "Aer Lingus", "EZY": "EasyJet", "NKS": "Spirit", "QFA": "Qantas",
    "VIR": "Virgin Atlantic", "ASA": "Alaska", "NOZ": "Norwegian",
    "BAW": "British Airways", "RYR": "Ryanair", "ICE": "Icelandair",
    "SWR": "Swiss", "SWA": "Southwest",
}
EXTRA_PALETTE = [
    "#e07a5f", "#81b29a", "#f2cc8f", "#6d597a",
    "#b56576", "#355070", "#eaac8b", "#3d8361",
]
AIRPORT_ALIASES = {"DJT": "PBI"}
EQUIPMENT_COLUMNS = ["Aircraft Type Name", "Aircraft Type", "Equipment", "Aircraft"]
CITY_LABEL_FROM = {
    "EWR": "LGA", "MIA": "South Florida", "FLL": "South Florida",
    "PBI": "South Florida", "SMO": "LAX", "GSP": "Greenville, SC",
}
PERIOD_START = 2010
PERIOD_WIDTH = 2
PERIOD_RAMP = ((170, 212, 255), (0, 48, 95))


def write_json(path: Path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, separators=(",", ":")), encoding="utf-8")
    print(f"Wrote {path} ({path.stat().st_size / 1024:,.1f} KB)")


# =============================================================================
# Counties
# =============================================================================
def _ym(v):
    return None if pd.isna(v) else int(v.year * 100 + v.month)


def build_county_dates():
    df = pd.read_csv(SHEET_URL)
    for c in ["TRANSITED", "VISITED", "SLEPT", "LIVED"]:
        df[c] = pd.to_datetime(df[c])
    df["POPULATION"] = df["POPULATION"].astype(str).str.replace(",", "").astype(int)
    df["GEOID"] = df["GEOID"].astype(int)

    records = {}
    for r in df.itertuples():
        rec = {"n": r.NAMELSAD, "st": r.STATE_NAME, "p": int(r.POPULATION)}
        for _, col, key, _ in STATUSES:
            val = _ym(getattr(r, col))
            if val is not None:
                rec[key] = val
        records[str(r.GEOID)] = rec

    payload = {
        "updated": dt.date.today().isoformat(),
        "baselineYear": BASELINE_YEAR,
        "levels": [{"label": l, "key": k, "color": c} for l, _, k, c in STATUSES],
        "counties": records,
    }
    write_json(DATA_DIR / "counties_dates.json", payload)


def build_county_geom():
    import geopandas as gpd
    import shapely
    from shapely import set_precision

    gdf = gpd.read_file(SHAPEFILE).to_crs("EPSG:4326")
    gdf["GEOID"] = gdf["GEOID"].astype(int)
    if SIMPLIFY_TOL:
        gdf["geometry"] = gdf.geometry.simplify(SIMPLIFY_TOL, preserve_topology=True)
    gdf["geometry"] = gdf["geometry"].apply(lambda g: set_precision(g, grid_size=GRID_SIZE))
    gdf = gdf.loc[~gdf.geometry.is_empty & gdf.geometry.notna()]

    feats, bounds = [], {}
    for r in gdf.itertuples():
        geom = json.loads(shapely.to_geojson(shapely.transform(r.geometry, lambda a: a.round(4))))
        feats.append({"type": "Feature", "id": str(r.GEOID), "properties": {"id": str(r.GEOID)}, "geometry": geom})
    for st, grp in gdf.groupby("STATE_NAME"):
        w, so, e, n = grp.total_bounds
        bounds[st] = [[round(float(so), 3), round(float(w), 3)], [round(float(n), 3), round(float(e), 3)]]

    write_json(DATA_DIR / "counties_geom.json", {"geo": {"type": "FeatureCollection", "features": feats}, "bounds": bounds})


# =============================================================================
# Flights
# =============================================================================
@lru_cache(maxsize=None)
def great_circle(lat1, lon1, lat2, lon2):
    la1, lo1, la2, lo2 = map(math.radians, (lat1, lon1, lat2, lon2))
    p1 = np.array([math.cos(la1) * math.cos(lo1), math.cos(la1) * math.sin(lo1), math.sin(la1)])
    p2 = np.array([math.cos(la2) * math.cos(lo2), math.cos(la2) * math.sin(lo2), math.sin(la2)])
    omega = math.acos(float(np.clip(p1 @ p2, -1.0, 1.0)))
    miles = omega * EARTH_RADIUS_MI
    if omega < 1e-9 or math.sin(omega) < 1e-9:
        return [[[lon1, lat1], [lon2, lat2]]], miles
    n = max(16, int(omega * 45))
    t = np.linspace(0, 1, n)[:, None]
    pts = (np.sin((1 - t) * omega) * p1 + np.sin(t * omega) * p2) / math.sin(omega)
    lat = np.degrees(np.arctan2(pts[:, 2], np.hypot(pts[:, 0], pts[:, 1])))
    lon = np.degrees(np.arctan2(pts[:, 1], pts[:, 0]))
    segs, cur = [], [[lon[0], lat[0]]]
    for i in range(1, n):
        if abs(lon[i] - lon[i - 1]) > 180:
            edge = 180.0 if lon[i - 1] > 0 else -180.0
            nxt = lon[i] + (360 if lon[i - 1] > 0 else -360)
            frac = (edge - lon[i - 1]) / (nxt - lon[i - 1])
            lat_c = lat[i - 1] + frac * (lat[i] - lat[i - 1])
            cur.append([edge, lat_c])
            segs.append(cur)
            cur = [[-edge, lat_c]]
        cur.append([lon[i], lat[i]])
    segs.append(cur)
    return segs, miles


def load_hubs():
    if not NPIAS_PATH.exists():
        return []
    try:
        xl = pd.ExcelFile(NPIAS_PATH)
    except Exception:
        return []
    for sheet in xl.sheet_names:
        raw = xl.parse(sheet, header=None, dtype=object)
        for i in range(min(len(raw), 40)):
            row = ["" if pd.isna(c) else str(c).strip().lower() for c in raw.iloc[i]]
            code_j = next((j for j, c in enumerate(row) if re.fullmatch(r"(faa\s*)?loc\.?\s*id|location\s*id", c)), None)
            if code_j is None:
                continue
            hub_j = next((j for j, c in enumerate(row) if re.match(r"hub\b", c)), None)
            enp_j = next((j for j, c in enumerate(row) if "enplan" in c and "23" in c), None) or \
                    next((j for j, c in enumerate(row) if "enplan" in c), None)
            if hub_j is not None and enp_j is not None:
                rows = raw.iloc[i + 1:]
                code = rows[code_j].fillna("").astype(str).str.strip().str.upper().replace(AIRPORT_ALIASES)
                hub = rows[hub_j].fillna("").astype(str).str.strip().str.upper().str[:1]
                enp = pd.to_numeric(rows[enp_j].fillna("").astype(str).str.replace(r"[,\s*]", "", regex=True), errors="coerce").fillna(0)
                out = pd.DataFrame({"c": code, "h": hub, "e": enp})
                out = out.loc[out["c"].str.fullmatch(r"[A-Z0-9]{3,4}") & out["h"].isin(list("LMS"))].drop_duplicates("c")
                return [{"c": r.c, "h": r.h, "e": int(r.e)} for r in out.itertuples()]
    return []


def build_flights():
    export = sorted(FLIGHT_DIR.glob("FlightyExport-*.csv"))[-1]
    fl = pd.read_csv(export)
    fl["Date"] = pd.to_datetime(fl["Date"])
    fl = fl.loc[(fl["Date"] < pd.Timestamp.today()) & (fl["Canceled"] == False)].copy()

    raw_ap = pd.read_csv(AIRPORT_LOOKUP)
    ap = raw_ap.loc[raw_ap["AIRPORT_IS_LATEST"] == 1].groupby("AIRPORT").last().reset_index()
    ap = ap.rename(columns={
        "AIRPORT": "code", "DISPLAY_AIRPORT_NAME": "name",
        "DISPLAY_AIRPORT_CITY_NAME_FULL": "city", "LATITUDE": "lat", "LONGITUDE": "lon",
    })[["code", "name", "city", "lat", "lon"]]

    eq_col = next((c for c in EQUIPMENT_COLUMNS if c in fl.columns), None)
    r = fl[["Date", "From", "To", "Airline"]].copy()
    r["Equipment"] = fl[eq_col].fillna("—").astype(str) if eq_col else "—"
    r[["From", "To"]] = r[["From", "To"]].replace(AIRPORT_ALIASES)

    counts = pd.concat([r["From"], r["To"]]).value_counts()
    from_first = (r["From"].map(counts) > r["To"].map(counts)) | (
        (r["From"].map(counts) == r["To"].map(counts)) & (r["From"] < r["To"])
    )
    r["Airport 1"] = np.where(from_first, r["From"], r["To"])
    r["Airport 2"] = np.where(from_first, r["To"], r["From"])
    r = (r.merge(ap.add_suffix("_1"), left_on="Airport 1", right_on="code_1")
          .merge(ap.add_suffix("_2"), left_on="Airport 2", right_on="code_2"))
    r["Display"] = r["Airline"].map(AIRLINE_NAMES).fillna(r["Airline"])

    meta = {}
    for sfx in ("1", "2"):
        for code, name, city, lat, lon in r[[f"code_{sfx}", f"name_{sfx}", f"city_{sfx}", f"lat_{sfx}", f"lon_{sfx}"]].drop_duplicates(f"code_{sfx}").itertuples(index=False):
            meta.setdefault(code, {"n": str(name), "c": str(city), "lat": round(float(lat), 4), "lon": round(float(lon), 4)})
    for code, m in meta.items():
        tgt = CITY_LABEL_FROM.get(code)
        m["l"] = m["c"] if tgt is None else (meta[tgt]["c"] if tgt in meta else tgt)

    arcs = {}
    for (a1, a2), g in r.groupby(["Airport 1", "Airport 2"]):
        row = g.iloc[0]
        segs, miles = great_circle(row["lat_1"], row["lon_1"], row["lat_2"], row["lon_2"])
        arcs[f"{a1}|{a2}"] = {"s": [[[round(lo, 3), round(la, 3)] for lo, la in seg] for seg in segs], "m": round(miles)}

    fixed = {AIRLINE_NAMES[c]: col for c, col in AIRLINE_COLORS.items()}
    extra = [n for n in sorted(r["Display"].unique()) if n not in fixed]
    air_colors = {**fixed, **{n: EXTRA_PALETTE[i % len(EXTRA_PALETTE)] for i, n in enumerate(extra)}}

    years = sorted(set(int(y) for y in r["Date"].dt.year))
    spans = [(f"Before {PERIOD_START}", -9999, PERIOD_START - 1)] if min(years) < PERIOD_START else []
    lo = PERIOD_START
    while lo <= max(years):
        hi = min(lo + PERIOD_WIDTH - 1, max(years))
        spans.append((str(lo) if hi == lo else f"{lo}–{hi}", lo, hi))
        lo = hi + 1
    spans = [sp for sp in spans if any(sp[1] <= y <= sp[2] for y in years)]
    (r0, g0, b0), (r1, g1, b1) = PERIOD_RAMP
    periods = [
        {"label": l, "lo": a, "hi": b, "color": "#{:02x}{:02x}{:02x}".format(
            round(r0 + (r1 - r0) * (i / max(1, len(spans) - 1))),
            round(g0 + (g1 - g0) * (i / max(1, len(spans) - 1))),
            round(b0 + (b1 - b0) * (i / max(1, len(spans) - 1))))}
        for i, (l, a, b) in enumerate(spans)
    ]

    payload = {
        "updated": dt.date.today().isoformat(),
        "flights": [
            [int(y), disp, fr, to, d.strftime("%Y-%m-%d"), eq, a1, a2, code]
            for y, disp, fr, to, d, eq, a1, a2, code in zip(
                r["Date"].dt.year, r["Display"], r["From"], r["To"], r["Date"],
                r["Equipment"], r["Airport 1"], r["Airport 2"], r["Airline"]
            )
        ],
        "arcs": arcs,
        "airports": meta,
        "periods": periods,
        "airlineColors": {a: air_colors.get(a, "#9aa0a6") for a in r["Display"].unique()},
        "codeColors": AIRLINE_COLORS,
        "defaultColor": DEFAULT_COLOR,
        "hubs": load_hubs(),
    }
    write_json(DATA_DIR / "flights.json", payload)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--flights", action="store_true")
    p.add_argument("--counties-only", action="store_true")
    args = p.parse_args()

    if args.counties_only:
        build_county_dates()
    elif args.flights:
        build_flights()
    else:
        build_county_geom()
        build_county_dates()
        build_flights()