#!/usr/bin/env python3
"""
Generates site/public/data/atmosphere.json: NRLMSISE-00 species number
densities and neutral temperature versus altitude.

Run manually when the altitude range or solar conditions need to change; the
output is committed so that neither the site build nor a visitor needs a
Fortran/C atmosphere model.

    python3 scripts/gen_atmosphere.py

Solar and geomagnetic conditions are pinned to stated moderate values rather
than anything date-specific, so the table is reproducible and the demo page can
honestly describe what it is showing. Thermospheric density varies by well over
an order of magnitude across the solar cycle, which is exactly why the demo
states its assumptions instead of implying a single true answer.

Reference: Picone, J. M., Hedin, A. E., Drob, D. P., & Aikin, A. C. (2002).
NRLMSISE-00 empirical model of the atmosphere: Statistical comparisons and
scientific issues. Journal of Geophysical Research, 107(A12), 1468.
"""

import datetime as dt
import json
import os

from nrlmsise00 import msise_model

# --- pinned conditions --------------------------------------------------------
# Moderate solar activity, quiet geomagnetic field, equinox, local noon at the
# equator. "Moderate" is the conventional reference case for drag studies.
EPOCH = dt.datetime(2024, 3, 20, 12, 0, 0)  # equinox, noon UTC
LATITUDE_DEG = 0.0
LONGITUDE_DEG = 0.0
F107A = 150.0  # 81-day running mean of F10.7 solar flux
F107 = 150.0   # previous-day F10.7
AP = 4.0       # daily geomagnetic index (quiet)

ALT_MIN_KM = 150
ALT_MAX_KM = 900
ALT_STEP_KM = 10

# msise_model returns densities d[0..8] in cm^-3 and temperatures t[0..1] in K.
# Index map per the model's documented output ordering.
IDX_HE, IDX_O, IDX_N2, IDX_O2 = 0, 1, 2, 3
IDX_TOTAL_MASS = 5  # g/cm^3
IDX_H = 6
IDX_T_EXO, IDX_T_ALT = 0, 1

CM3_TO_M3 = 1.0e6          # cm^-3 -> m^-3
G_CM3_TO_KG_M3 = 1.0e3     # g/cm^3 -> kg/m^3


def main() -> None:
    altitudes, rows = [], {k: [] for k in ("N2", "O2", "O", "He", "H", "T", "rho")}

    for alt_km in range(ALT_MIN_KM, ALT_MAX_KM + 1, ALT_STEP_KM):
        d, t = msise_model(
            EPOCH, float(alt_km), LATITUDE_DEG, LONGITUDE_DEG, F107A, F107, AP
        )
        altitudes.append(alt_km)
        rows["He"].append(d[IDX_HE] * CM3_TO_M3)
        rows["O"].append(d[IDX_O] * CM3_TO_M3)
        rows["N2"].append(d[IDX_N2] * CM3_TO_M3)
        rows["O2"].append(d[IDX_O2] * CM3_TO_M3)
        rows["H"].append(d[IDX_H] * CM3_TO_M3)
        rows["rho"].append(d[IDX_TOTAL_MASS] * G_CM3_TO_KG_M3)
        rows["T"].append(t[IDX_T_ALT])

    # Round to 4 significant figures: the model's own accuracy is nowhere near
    # 17 digits, and it keeps the shipped JSON small.
    def sig4(x: float) -> float:
        return float(f"{x:.4g}")

    payload = {
        "model": "NRLMSISE-00",
        "reference": "Picone et al. (2002), JGR 107(A12), 1468",
        "generatedBy": "site/scripts/gen_atmosphere.py",
        "conditions": {
            "epochUtc": EPOCH.isoformat() + "Z",
            "latitudeDeg": LATITUDE_DEG,
            "longitudeDeg": LONGITUDE_DEG,
            "f107a": F107A,
            "f107": F107,
            "ap": AP,
            "description": (
                "Moderate solar activity (F10.7 = 150), quiet geomagnetic field "
                "(Ap = 4), equinox, local noon at the equator."
            ),
        },
        "units": {
            "altitudeKm": "km",
            "numberDensity": "m^-3",
            "temperatureK": "K",
            "massDensityKgM3": "kg/m^3",
        },
        "altitudeKm": altitudes,
        "numberDensity": {
            k: [sig4(v) for v in rows[k]] for k in ("N2", "O2", "O", "He", "H")
        },
        "temperatureK": [sig4(v) for v in rows["T"]],
        "massDensityKgM3": [sig4(v) for v in rows["rho"]],
    }

    out_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                           "public", "data")
    os.makedirs(out_dir, exist_ok=True)
    out = os.path.join(out_dir, "atmosphere.json")
    with open(out, "w") as fh:
        json.dump(payload, fh, separators=(",", ":"))

    print(f"wrote {out}: {len(altitudes)} altitudes "
          f"({ALT_MIN_KM}-{ALT_MAX_KM} km step {ALT_STEP_KM}), "
          f"{os.path.getsize(out) / 1024:.1f} KB")
    for a in (200, 400, 500, 800):
        i = altitudes.index(a)
        print(f"  {a:3d} km: rho={payload['massDensityKgM3'][i]:.3e} kg/m^3  "
              f"T={payload['temperatureK'][i]:.0f} K  "
              f"n(O)={payload['numberDensity']['O'][i]:.3e} m^-3")


if __name__ == "__main__":
    main()
