#!/usr/bin/env python3
"""Validate the MUSiKO editable music catalogue (standard-library only)."""
from __future__ import annotations
import csv
import json
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent
JSON_PATH = ROOT / "data" / "songs.json"
CSV_PATH = ROOT / "data" / "songs.csv"
EXPECTED_GENRES = {
    "K-pop", "Rap", "Hip hop", "90s hits", "Indie rock", "Indie rock português",
    "Boom bap", "Boom bap brasileiro", "Metal", "Rock", "Rap pop", "Meme songs", "EDM",
}
EXPECTED_PER_GENRE = 130
REQUIRED_FIELDS = {"id", "title", "artist", "genre", "spotifyUrl", "youtubeUrl", "previewUrl"}


def main() -> int:
    songs = json.loads(JSON_PATH.read_text(encoding="utf-8"))
    if not isinstance(songs, list):
        raise SystemExit("ERRO: songs.json tem de conter uma lista.")
    missing = [i for i, song in enumerate(songs, 1) if not REQUIRED_FIELDS.issubset(song)]
    if missing:
        raise SystemExit(f"ERRO: faltam campos obrigatórios nos registos: {missing[:10]}")

    counts = Counter(song["genre"] for song in songs)
    if set(counts) != EXPECTED_GENRES:
        raise SystemExit(f"ERRO: conjunto de géneros inesperado: {sorted(set(counts) ^ EXPECTED_GENRES)}")
    wrong_counts = {genre: counts[genre] for genre in sorted(EXPECTED_GENRES) if counts[genre] != EXPECTED_PER_GENRE}
    if wrong_counts:
        raise SystemExit(f"ERRO: número de músicas por género incorreto: {wrong_counts}")

    ids = [song["id"] for song in songs]
    if len(ids) != len(set(ids)):
        raise SystemExit("ERRO: existem IDs duplicados.")

    duplicates = defaultdict(list)
    for song in songs:
        key = (song["genre"].strip().casefold(), song["title"].strip().casefold(), song["artist"].strip().casefold())
        duplicates[key].append(song["id"])
    exact_dupes = {key: value for key, value in duplicates.items() if len(value) > 1}
    if exact_dupes:
        raise SystemExit(f"ERRO: existem duplicados exatos dentro de um género: {list(exact_dupes.items())[:5]}")

    with CSV_PATH.open(encoding="utf-8-sig", newline="") as handle:
        rows = list(csv.DictReader(handle))
    if len(rows) != len(songs):
        raise SystemExit(f"ERRO: JSON tem {len(songs)} registos e CSV tem {len(rows)}.")
    if [row["id"] for row in rows] != ids:
        raise SystemExit("ERRO: a ordem/IDs do CSV não correspondem ao JSON.")

    print(f"OK — {len(songs)} músicas, {len(EXPECTED_GENRES)} géneros, {EXPECTED_PER_GENRE} por género.")
    print("OK — IDs únicos; sem duplicados exatos dentro de cada género.")
    print("OK — JSON e CSV sincronizados.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
