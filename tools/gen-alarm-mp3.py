#!/usr/bin/env python3
"""Генератор встроенного звука-сигнала «таймера» для ai-monitor.user.js.

Сигнал имитирует звук цифрового таймера: три коротких писка подряд
и пауза, цикл повторяется бесконечно (в скрипте воспроизводится с loop=true).

Звук синтезируется с нуля (чистый Python + lameenc), лицензия — CC0-1.0.

Использование:
    pip install lameenc
    python3 tools/gen-alarm-mp3.py                 # напечатает base64
    python3 tools/gen-alarm-mp3.py --mp3 out.mp3   # сохранит MP3
    python3 tools/gen-alarm-mp3.py --embed ai-monitor.user.js
                                                    # подставит data-URI в скрипт
"""

import argparse
import base64
import math
import re
import struct
import sys
from pathlib import Path

SAMPLE_RATE = 22050
BEEP_HZ = 1046.5          # C6 — характерный «бип» цифрового таймера
BEEP_MS = 280             # длительность одного писка
GAP_MS = 140              # пауза между писками в группе
PAUSE_MS = 500            # пауза после группы из трёх писков
BEEPS_PER_CYCLE = 3
PEAK = 0.90
BIT_RATE = 64             # kbps, mono
ID3_TEXT = "Arena AI Monitor - timer alarm"


def synth_samples():
    total_ms = BEEPS_PER_CYCLE * BEEP_MS + (BEEPS_PER_CYCLE - 1) * GAP_MS + PAUSE_MS
    n = int(SAMPLE_RATE * total_ms / 1000)
    samples = [0.0] * n

    attack = int(SAMPLE_RATE * 0.006)   # 6 ms, чтобы не щёлкало
    release = int(SAMPLE_RATE * 0.012)  # 12 ms

    for idx in range(BEEPS_PER_CYCLE):
        start_ms = idx * (BEEP_MS + GAP_MS)
        start = int(SAMPLE_RATE * start_ms / 1000)
        length = int(SAMPLE_RATE * BEEP_MS / 1000)
        for i in range(length):
            t = i / SAMPLE_RATE
            # «квадратная» волна из нечётных гармоник (1, 1/3, 1/5, 1/7)
            phase = 2.0 * math.pi * BEEP_HZ * t
            v = (
                math.sin(phase)
                + math.sin(3 * phase) / 3.0
                + math.sin(5 * phase) / 5.0
                + math.sin(7 * phase) / 7.0
            )
            # огибающая атака/затухание
            env = 1.0
            if i < attack:
                env = i / attack
            elif i > length - release:
                env = max(0.0, (length - i) / release)
            samples[start + i] += v * env * 0.35

    peak = max(abs(s) for s in samples) or 1.0
    scale = PEAK / peak
    return [s * scale for s in samples]


def build_id3v2():
    """Минимальный валидный ID3v2.4-тег (TIT2 + TSSE), как у исходного звука."""
    def frame(fid: bytes, text: str) -> bytes:
        payload = b"\x03" + text.encode("utf-8") + b"\x00"  # encoding UTF-8
        size = len(payload)
        syncsafe = bytes(
            [(size >> 21) & 0x7F, (size >> 14) & 0x7F, (size >> 7) & 0x7F, size & 0x7F]
        )
        return fid + syncsafe + b"\x00\x00" + payload

    body = frame(b"TIT2", ID3_TEXT) + frame(b"TSSE", "lameenc")
    size = len(body)
    header = (
        b"ID3"
        + b"\x04\x00"  # v2.4
        + b"\x00"  # flags
        + bytes([(size >> 21) & 0x7F, (size >> 14) & 0x7F, (size >> 7) & 0x7F, size & 0x7F])
    )
    return header + body


def encode_mp3(samples) -> bytes:
    try:
        import lameenc
    except ImportError:
        sys.exit("Сначала установите lameenc: pip install lameenc")

    pcm = b"".join(struct.pack("<h", int(max(-1.0, min(1.0, s)) * 32767)) for s in samples)
    enc = lameenc.Encoder()
    enc.set_bit_rate(BIT_RATE)
    enc.set_in_sample_rate(SAMPLE_RATE)
    enc.set_channels(1)
    enc.set_quality(2)
    mp3 = bytes(enc.encode(pcm)) + bytes(enc.flush())
    return build_id3v2() + mp3


def embed_data_uri(script_path: Path, b64: str) -> None:
    src = script_path.read_text(encoding="utf-8")
    pattern = re.compile(
        r'(// Встроенный звук[^\n]*(?:\n\s*//[^\n]*)*\n\s*const EMBEDDED_SOUND_DATA_URI = ")'
        r'data:audio/mpeg;base64,[^"]+(";)'
    )
    new_src, count = pattern.subn(r"\1data:audio/mpeg;base64," + b64 + r"\2", src, count=1)
    if count != 1:
        sys.exit(f"Не удалось найти EMBEDDED_SOUND_DATA_URI в {script_path}")
    # Обновляем комментарий над константой (одна строка-шапка + возможные продолжения)
    new_src = re.sub(
        r"// Встроенный звук завершения работы[^\n]*\n(?:\s*//[^\n]*\n)*(\s*const EMBEDDED_SOUND_DATA_URI)",
        "// Встроенный звук-сигнал «таймера» (CC0-1.0, синтезирован tools/gen-alarm-mp3.py,\n"
        "  // три писка + пауза, MP3 64kbps mono, в скрипте крутится в loop до выключения).\n"
        r"\1",
        new_src,
        count=1,
    )
    script_path.write_text(new_src, encoding="utf-8")
    print(f"Обновлён {script_path}")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--mp3", type=Path, help="куда сохранить MP3")
    ap.add_argument("--embed", type=Path, help="подставить data-URI в ai-monitor.user.js")
    args = ap.parse_args()

    samples = synth_samples()
    mp3 = encode_mp3(samples)
    b64 = base64.b64encode(mp3).decode("ascii")

    if args.mp3:
        args.mp3.write_bytes(mp3)
        print(f"MP3: {args.mp3} ({len(mp3)} байт)")
    if args.embed:
        embed_data_uri(args.embed, b64)

    total_ms = BEEPS_PER_CYCLE * BEEP_MS + (BEEPS_PER_CYCLE - 1) * GAP_MS + PAUSE_MS
    print(f"Цикл: {total_ms} ms, MP3: {len(mp3)} байт, base64: {len(b64)} символов")
    if not args.embed:
        print(b64)


if __name__ == "__main__":
    main()
