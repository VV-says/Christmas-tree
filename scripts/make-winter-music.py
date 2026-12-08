"""Render the bundled original music-box loop. Standard library only."""
from array import array
from math import exp, pi, sin
from pathlib import Path
import sys
import wave

RATE = 24_000
BEAT = 0.65
BAR = 4
MELODY = (
    ((0, 76), (1, 79), (2, 81), (3.25, 79)),
    ((0, 74), (1.5, 76), (2.5, 72)),
    ((0, 72), (1, 76), (2, 79), (3.5, 76)),
    ((0, 74), (1.5, 71), (2.5, 67)),
    ((0, 76), (1, 79), (2, 84), (3.25, 81)),
    ((0, 79), (1.5, 76), (2.5, 74)),
    ((0, 72), (1, 77), (2, 76), (3, 74)),
    ((0, 71), (1.5, 74), (2.5, 72)),
)
HARMONY = (
    (48, 55, 64), (47, 55, 62), (45, 52, 60), (43, 50, 59),
    (48, 55, 64), (52, 55, 62), (41, 53, 60), (43, 50, 59),
)
length = round(len(MELODY) * BAR * BEAT * RATE)
mix = [0.0] * length


def bell(beat, midi, gain, tail):
    start = round(beat * BEAT * RATE)
    hz = 440 * 2 ** ((midi - 69) / 12)
    for i in range(round(tail * RATE)):
        t = i / RATE
        phase = 2 * pi * hz * t
        envelope = min(1, t / .012) * exp(-2.8 * t) * min(1, (tail - t) / .09)
        ring = sin(phase) + .24 * exp(-4.5 * t) * sin(2.01 * phase) + .12 * exp(-12 * t) * sin(3.5 * phase)
        # Wrap the tail across the loop boundary instead of cutting it off.
        mix[(start + i) % length] += gain * envelope * ring


for bar, (notes, chord) in enumerate(zip(MELODY, HARMONY)):
    start = bar * BAR
    for beat, midi in notes:
        bell(start + beat, midi, .13, 2.15)
        bell(start + beat + .34, midi, .016, 1.25)
    for beat, midi in zip((0, 1.5, 2.5), chord):
        bell(start + beat, midi, .068, 2.5)

pcm = array("h", (round(s * 32767) for s in mix))
if sys.byteorder != "little":
    pcm.byteswap()
output = Path(__file__).resolve().parents[1] / "public" / "audio" / "winter-music-box.wav"
output.parent.mkdir(parents=True, exist_ok=True)
with wave.open(str(output), "wb") as file:
    file.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
    file.writeframes(pcm.tobytes())
