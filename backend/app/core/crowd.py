"""Crowd counting on the reception computer. Counts people, stores no video.

This module is optional and deliberately isolated: nothing else in MediQueue AI
imports it, and the rest of the demo runs with no webcam and without OpenCV
installed. Run it beside the reception console:

    pip install -r requirements-crowd.txt
    python -m app.core.crowd --hospital-id 1 --pin 1234

What it does with each frame:

1. Grab a frame from the camera.
2. Count people in it.
3. Throw the frame away and POST only the integer.

The frame is never written to disk, never sent anywhere, and never held beyond
the next iteration. ``--show`` opens a local preview window for a demo; even
then nothing is saved. The POST body is ``{"count": <int>}`` and nothing else.

Detector
--------
Uses OpenCV's built-in HOG pedestrian detector, which ships inside
opencv-python and needs no model download, so the module works offline on a
fresh machine. It is adequate for counting heads in an OPD waiting area and is
not claimed to be more than that. ``CrowdCounter`` is a plain class, so a
pilot can swap in a better detector (for example a quantised person-detection
model on the Hexagon NPU) by replacing ``count_people`` alone.
"""

from __future__ import annotations

import argparse
import sys
import time
from dataclasses import dataclass


@dataclass
class CountResult:
    count: int
    #: Seconds the detector took, for the operator's console.
    elapsed_ms: int


class CrowdCounter:
    """Counts people in a frame. Holds no frames and writes nothing."""

    def __init__(self, camera_index: int = 0, min_confidence: float = 0.3) -> None:
        self.camera_index = camera_index
        self.min_confidence = min_confidence
        self._capture = None
        self._hog = None

    # -- lifecycle --------------------------------------------------------

    def open(self) -> None:
        import cv2  # imported here so the rest of the app never needs OpenCV

        self._capture = cv2.VideoCapture(self.camera_index, cv2.CAP_DSHOW)
        if not self._capture.isOpened():
            raise RuntimeError(
                f"Could not open camera {self.camera_index}. "
                "Check that no other application is using it."
            )
        self._hog = cv2.HOGDescriptor()
        self._hog.setSVMDetector(cv2.HOGDescriptor_getDefaultPeopleDetector())

    def close(self) -> None:
        if self._capture is not None:
            self._capture.release()
            self._capture = None

    def __enter__(self) -> "CrowdCounter":
        self.open()
        return self

    def __exit__(self, *_exc) -> None:
        self.close()

    # -- counting ---------------------------------------------------------

    def count_people(self, show: bool = False) -> CountResult:
        """Grab one frame, count the people in it, and discard the frame."""
        import cv2

        if self._capture is None or self._hog is None:
            raise RuntimeError("Call open() first.")

        started = time.perf_counter()
        ok, frame = self._capture.read()
        if not ok:
            raise RuntimeError("Camera returned no frame.")

        # Downscale: faster, and enough for counting heads across a room.
        height, width = frame.shape[:2]
        scale = 640 / max(width, 1)
        if scale < 1:
            frame = cv2.resize(frame, (640, int(height * scale)))

        boxes, weights = self._hog.detectMultiScale(
            frame, winStride=(8, 8), padding=(8, 8), scale=1.05
        )
        kept = [
            box
            for box, weight in zip(boxes, weights)
            if float(weight) >= self.min_confidence
        ]

        if show:
            for x, y, w, h in kept:
                cv2.rectangle(frame, (x, y), (x + w, y + h), (0, 200, 0), 2)
            cv2.putText(
                frame,
                f"People waiting: {len(kept)}  (no video is stored)",
                (10, 24),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.6,
                (0, 200, 0),
                2,
            )
            cv2.imshow("MediQueue AI - reception crowd count", frame)
            cv2.waitKey(1)

        # The frame goes out of scope here and is never persisted.
        del frame
        elapsed_ms = int((time.perf_counter() - started) * 1000)
        return CountResult(count=len(kept), elapsed_ms=elapsed_ms)


# --------------------------------------------------------------------------
# Reporting the count to the backend
# --------------------------------------------------------------------------


def report_count(api_base: str, reception_token: str, count: int) -> dict:
    """POST only the integer. No image data is in this request."""
    import httpx

    response = httpx.post(
        f"{api_base.rstrip('/')}/api/reception/crowd",
        json={"count": int(count)},
        headers={"Authorization": f"Bearer {reception_token}"},
        timeout=10.0,
    )
    response.raise_for_status()
    return response.json()


def login_reception(api_base: str, hospital_id: int, pin: str) -> str:
    import httpx

    response = httpx.post(
        f"{api_base.rstrip('/')}/api/auth/reception/login",
        json={"hospital_id": hospital_id, "pin": pin},
        timeout=10.0,
    )
    response.raise_for_status()
    return response.json()["token"]


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Count the waiting crowd on the reception computer. Stores no video."
    )
    parser.add_argument("--hospital-id", type=int, required=True)
    parser.add_argument("--pin", default="1234", help="reception PIN")
    parser.add_argument("--api", default="http://127.0.0.1:8000", help="backend base URL")
    parser.add_argument("--camera", type=int, default=0)
    parser.add_argument(
        "--interval", type=float, default=30.0, help="seconds between counts"
    )
    parser.add_argument(
        "--show", action="store_true", help="open a local preview window (still saves nothing)"
    )
    parser.add_argument(
        "--once", action="store_true", help="count once and exit, for testing"
    )
    args = parser.parse_args()

    try:
        import cv2  # noqa: F401
    except ImportError:
        print(
            "OpenCV is not installed. This module is optional:\n"
            "    pip install -r requirements-crowd.txt",
            file=sys.stderr,
        )
        return 2

    try:
        token = login_reception(args.api, args.hospital_id, args.pin)
    except Exception as exc:  # noqa: BLE001
        print(f"Could not sign in to the backend: {exc}", file=sys.stderr)
        return 1

    print("Counting the waiting crowd. No video or image is stored or transmitted.")
    print("Press Ctrl+C to stop.")

    try:
        with CrowdCounter(camera_index=args.camera) as counter:
            while True:
                try:
                    result = counter.count_people(show=args.show)
                    report_count(args.api, token, result.count)
                    print(
                        f"  people waiting: {result.count:3d}   "
                        f"({result.elapsed_ms} ms)   reported"
                    )
                except Exception as exc:  # noqa: BLE001
                    print(f"  skipped a cycle: {exc}", file=sys.stderr)
                if args.once:
                    break
                time.sleep(args.interval)
    except KeyboardInterrupt:
        print("\nStopped.")
    finally:
        try:
            import cv2

            cv2.destroyAllWindows()
        except Exception:  # noqa: BLE001
            pass
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
