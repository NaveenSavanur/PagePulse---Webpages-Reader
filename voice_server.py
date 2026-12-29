import asyncio
import io
import json
import os
import shutil
import urllib.request
import wave
from pathlib import Path
from typing import Dict

import edge_tts
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from piper_tts import PiperVoice, SynthesisConfig
from pydantic import BaseModel

BASE_DIR = Path(__file__).resolve().parent
VOICES_DIR = BASE_DIR / "voices"
VOICES_DIR.mkdir(parents=True, exist_ok=True)

app = FastAPI(title="PagePulse Free Voice Manager")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

HF_BASE = "https://huggingface.co/rhasspy/piper-voices/resolve/main"

# Curated free OFFLINE Piper neural ONNX voices (downloaded directly into voices/<id>/)
OFFLINE_CATALOG = [
    {
        "id": "en_US-lessac-medium",
        "name": "Lessac",
        "lang": "en-US",
        "region": "United States",
        "gender": "Female",
        "style": "Clear & natural",
        "estMB": 63,
        "relPath": "en/en_US/lessac/medium/en_US-lessac-medium",
    },
    {
        "id": "en_US-amy-medium",
        "name": "Amy",
        "lang": "en-US",
        "region": "United States",
        "gender": "Female",
        "style": "Warm & friendly",
        "estMB": 63,
        "relPath": "en/en_US/amy/medium/en_US-amy-medium",
    },
    {
        "id": "en_US-ryan-medium",
        "name": "Ryan",
        "lang": "en-US",
        "region": "United States",
        "gender": "Male",
        "style": "Smooth narrator",
        "estMB": 63,
        "relPath": "en/en_US/ryan/medium/en_US-ryan-medium",
    },
    {
        "id": "en_US-joe-medium",
        "name": "Joe",
        "lang": "en-US",
        "region": "United States",
        "gender": "Male",
        "style": "Calm & steady",
        "estMB": 63,
        "relPath": "en/en_US/joe/medium/en_US-joe-medium",
    },
    {
        "id": "en_US-kristin-medium",
        "name": "Kristin",
        "lang": "en-US",
        "region": "United States",
        "gender": "Female",
        "style": "Crisp & articulate",
        "estMB": 63,
        "relPath": "en/en_US/kristin/medium/en_US-kristin-medium",
    },
    {
        "id": "en_US-lessac-low",
        "name": "Lessac Lite",
        "lang": "en-US",
        "region": "United States",
        "gender": "Female",
        "style": "Compact & fast",
        "estMB": 29,
        "relPath": "en/en_US/lessac/low/en_US-lessac-low",
    },
    {
        "id": "en_GB-alba-medium",
        "name": "Alba",
        "lang": "en-GB",
        "region": "United Kingdom",
        "gender": "Female",
        "style": "Scottish-British",
        "estMB": 63,
        "relPath": "en/en_GB/alba/medium/en_GB-alba-medium",
    },
    {
        "id": "en_GB-cori-medium",
        "name": "Cori",
        "lang": "en-GB",
        "region": "United Kingdom",
        "gender": "Female",
        "style": "Polished British",
        "estMB": 63,
        "relPath": "en/en_GB/cori/medium/en_GB-cori-medium",
    },
    {
        "id": "en_GB-alan-medium",
        "name": "Alan",
        "lang": "en-GB",
        "region": "United Kingdom",
        "gender": "Male",
        "style": "Clear British",
        "estMB": 63,
        "relPath": "en/en_GB/alan/medium/en_GB-alan-medium",
    },
    {
        "id": "en_GB-jenny_dioco-medium",
        "name": "Jenny Dioco",
        "lang": "en-GB",
        "region": "United Kingdom",
        "gender": "Female",
        "style": "Expressive British",
        "estMB": 63,
        "relPath": "en/en_GB/jenny_dioco/medium/en_GB-jenny_dioco-medium",
    },
]

# Free ONLINE Microsoft Neural voices (via edge-tts — streamed online, NO download)
ONLINE_CATALOG = [
    {"id": "en-IN-NeerjaExpressiveNeural", "name": "Neerja Expressive", "lang": "en-IN", "region": "India", "gender": "Female", "style": "Warm & expressive"},
    {"id": "en-IN-NeerjaNeural", "name": "Neerja", "lang": "en-IN", "region": "India", "gender": "Female", "style": "Clear & natural"},
    {"id": "en-IN-PrabhatNeural", "name": "Prabhat", "lang": "en-IN", "region": "India", "gender": "Male", "style": "Calm & clear"},
    {"id": "en-US-AriaNeural", "name": "Aria", "lang": "en-US", "region": "United States", "gender": "Female", "style": "Natural & conversational"},
    {"id": "en-US-JennyNeural", "name": "Jenny", "lang": "en-US", "region": "United States", "gender": "Female", "style": "Friendly & smooth"},
    {"id": "en-US-AvaMultilingualNeural", "name": "Ava Multilingual", "lang": "en-US", "region": "United States", "gender": "Female", "style": "Studio expressive"},
    {"id": "en-US-AndrewMultilingualNeural", "name": "Andrew Multilingual", "lang": "en-US", "region": "United States", "gender": "Male", "style": "Warm narrator"},
    {"id": "en-US-GuyNeural", "name": "Guy", "lang": "en-US", "region": "United States", "gender": "Male", "style": "Balanced & crisp"},
    {"id": "en-US-BrianMultilingualNeural", "name": "Brian Multilingual", "lang": "en-US", "region": "United States", "gender": "Male", "style": "Smooth storyteller"},
    {"id": "en-US-EmmaMultilingualNeural", "name": "Emma Multilingual", "lang": "en-US", "region": "United States", "gender": "Female", "style": "Bright & articulate"},
    {"id": "en-GB-SoniaNeural", "name": "Sonia", "lang": "en-GB", "region": "United Kingdom", "gender": "Female", "style": "Polished & natural"},
    {"id": "en-GB-RyanNeural", "name": "Ryan", "lang": "en-GB", "region": "United Kingdom", "gender": "Male", "style": "Clear British narrator"},
    {"id": "en-GB-LibbyNeural", "name": "Libby", "lang": "en-GB", "region": "United Kingdom", "gender": "Female", "style": "Light & conversational"},
    {"id": "en-AU-NatashaNeural", "name": "Natasha", "lang": "en-AU", "region": "Australia", "gender": "Female", "style": "Warm & relaxed"},
    {"id": "en-AU-WilliamNeural", "name": "William", "lang": "en-AU", "region": "Australia", "gender": "Male", "style": "Natural & steady"},
    {"id": "en-CA-ClaraNeural", "name": "Clara", "lang": "en-CA", "region": "Canada", "gender": "Female", "style": "Crisp & friendly"},
    {"id": "en-CA-LiamNeural", "name": "Liam", "lang": "en-CA", "region": "Canada", "gender": "Male", "style": "Even & clear"},
    {"id": "en-IE-EmilyNeural", "name": "Emily", "lang": "en-IE", "region": "Ireland", "gender": "Female", "style": "Soft & lyrical"},
]

OFFLINE_MAP = {v["id"]: v for v in OFFLINE_CATALOG}
ONLINE_MAP = {v["id"]: v for v in ONLINE_CATALOG}

_loaded_piper: Dict[str, PiperVoice] = {}
_sample_cache: Dict[str, bytes] = {}


class SpeakRequest(BaseModel):
    voice_id: str
    text: str
    rate: float = 1.0
    pitch: float = 1.0


def folder_size(path: Path) -> int:
    total = 0
    if not path.exists():
        return 0
    for root, _dirs, files in os.walk(path):
        for fname in files:
            fpath = Path(root) / fname
            try:
                total += fpath.stat().st_size
            except OSError:
                pass
    return total


def format_rate(rate: float) -> str:
    pct = int(round((max(0.5, min(2.0, rate)) - 1.0) * 100))
    return f"{pct:+d}%"


def format_pitch(pitch: float) -> str:
    hz = int(round((max(0.75, min(1.3, pitch)) - 1.0) * 50))
    return f"{hz:+d}Hz"


async def _edge_stream_once(text: str, voice_id: str, rate: float, pitch: float) -> bytes:
    communicate = edge_tts.Communicate(
        text=text,
        voice=voice_id,
        rate=format_rate(rate),
        pitch=format_pitch(pitch),
    )
    chunks = []
    async for chunk in communicate.stream():
        if chunk["type"] == "audio":
            chunks.append(chunk["data"])
    data = b"".join(chunks)
    if not data:
        raise RuntimeError("Online voice service returned empty audio.")
    return data


async def synthesize_edge_mp3(text: str, voice_id: str, rate: float, pitch: float) -> bytes:
    last_err = None
    for attempt in range(2):
        try:
            return await asyncio.wait_for(
                _edge_stream_once(text, voice_id, rate, pitch),
                timeout=18.0,
            )
        except Exception as exc:
            last_err = exc
            if attempt == 0:
                await asyncio.sleep(0.35)
    raise HTTPException(
        status_code=502,
        detail=f"Online voice failed: {type(last_err).__name__}: {last_err}",
    )


def synthesize_piper_wav(text: str, voice_id: str, rate: float) -> bytes:
    vdir = VOICES_DIR / voice_id
    onnx_path = vdir / f"{voice_id}.onnx"
    cfg_path = vdir / f"{voice_id}.onnx.json"
    if not onnx_path.is_file() or not cfg_path.is_file():
        raise HTTPException(status_code=404, detail="Offline voice is not downloaded")

    voice = _loaded_piper.get(voice_id)
    if voice is None:
        voice = PiperVoice.load(str(onnx_path), config_path=str(cfg_path))
        _loaded_piper[voice_id] = voice

    length_scale = 1.0 / max(0.5, min(2.0, rate))
    syn_cfg = SynthesisConfig(length_scale=length_scale)

    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav_file:
        voice.synthesize_wav(text, wav_file, syn_config=syn_cfg)
    return buf.getvalue()


@app.get("/health")
async def health():
    return {
        "ok": True,
        "engines": ["piper-tts (offline)", "edge-tts (online)"],
        "voices_dir": str(VOICES_DIR),
    }


@app.get("/voices")
async def list_voices():
    offline = []
    for entry in OFFLINE_CATALOG:
        vdir = VOICES_DIR / entry["id"]
        onnx_ok = (vdir / f"{entry['id']}.onnx").is_file()
        cfg_ok = (vdir / f"{entry['id']}.onnx.json").is_file()
        downloaded = onnx_ok and cfg_ok
        offline.append(
            {
                "id": entry["id"],
                "name": entry["name"],
                "lang": entry["lang"],
                "region": entry["region"],
                "gender": entry["gender"],
                "style": entry["style"],
                "estMB": entry["estMB"],
                "engine": "piper",
                "mode": "offline",
                "downloaded": downloaded,
                "sizeBytes": folder_size(vdir) if downloaded else 0,
                "folder": f"voices/{entry['id']}/",
            }
        )

    online = [
        {
            **entry,
            "engine": "edge",
            "mode": "online",
            "downloaded": False,
            "sizeBytes": 0,
        }
        for entry in ONLINE_CATALOG
    ]

    return {
        "ok": True,
        "voices_dir": str(VOICES_DIR),
        "offline": offline,
        "online": online,
    }


def _download_bytes(url: str, timeout: float = 30.0) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "PagePulseReader/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def _download_to_file(url: str, dest: Path, timeout: float = 180.0) -> None:
    req = urllib.request.Request(url, headers={"User-Agent": "PagePulseReader/1.0"})
    tmp_path = dest.with_suffix(dest.suffix + ".part")
    with urllib.request.urlopen(req, timeout=timeout) as resp, open(tmp_path, "wb") as f:
        shutil.copyfileobj(resp, f, length=1024 * 128)
    tmp_path.replace(dest)


@app.post("/voices/{voice_id}/download")
async def download_voice(voice_id: str):
    if voice_id not in OFFLINE_MAP:
        raise HTTPException(status_code=404, detail="Not a downloadable offline voice")

    entry = OFFLINE_MAP[voice_id]
    vdir = VOICES_DIR / voice_id
    vdir.mkdir(parents=True, exist_ok=True)

    onnx_url = f"{HF_BASE}/{entry['relPath']}.onnx"
    cfg_url = f"{HF_BASE}/{entry['relPath']}.onnx.json"
    onnx_dest = vdir / f"{voice_id}.onnx"
    cfg_dest = vdir / f"{voice_id}.onnx.json"

    try:
        cfg_bytes = await asyncio.to_thread(_download_bytes, cfg_url, 30.0)
        cfg_dest.write_bytes(cfg_bytes)
        await asyncio.to_thread(_download_to_file, onnx_url, onnx_dest, 180.0)

        (vdir / "voice.json").write_text(
            json.dumps(
                {
                    "id": entry["id"],
                    "name": entry["name"],
                    "lang": entry["lang"],
                    "region": entry["region"],
                    "gender": entry["gender"],
                    "style": entry["style"],
                    "engine": "piper",
                },
                indent=2,
            ),
            encoding="utf-8",
        )
    except Exception as exc:
        if vdir.exists():
            shutil.rmtree(vdir, ignore_errors=True)
        raise HTTPException(status_code=500, detail=f"Download failed: {exc}")

    return {
        "ok": True,
        "voice_id": voice_id,
        "downloaded": True,
        "sizeBytes": folder_size(vdir),
        "folder": f"voices/{voice_id}/",
    }


@app.delete("/voices/{voice_id}")
async def delete_voice(voice_id: str):
    if voice_id not in OFFLINE_MAP:
        raise HTTPException(status_code=404, detail="Not a downloadable offline voice")

    _loaded_piper.pop(voice_id, None)
    vdir = VOICES_DIR / voice_id
    if vdir.exists():
        shutil.rmtree(vdir)

    return {"ok": True, "voice_id": voice_id, "downloaded": False}


@app.get("/voices/{voice_id}/sample")
async def get_piper_sample(voice_id: str):
    if voice_id not in OFFLINE_MAP:
        raise HTTPException(status_code=404, detail="Unknown offline voice")

    if voice_id in _sample_cache:
        return Response(content=_sample_cache[voice_id], media_type="audio/mpeg")

    entry = OFFLINE_MAP[voice_id]
    # relPath is e.g. en/en_US/lessac/medium/en_US-lessac-medium
    folder_rel = entry["relPath"].rsplit("/", 1)[0]
    sample_url = f"{HF_BASE}/{folder_rel}/samples/speaker_0.mp3"

    try:
        data = await asyncio.to_thread(_download_bytes, sample_url, 20.0)
        _sample_cache[voice_id] = data
        return Response(content=data, media_type="audio/mpeg")
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Could not fetch sample: {exc}")


@app.post("/speak")
async def speak(req: SpeakRequest):
    text = (req.text or "").strip()
    if not text:
        raise HTTPException(status_code=400, detail="Text is empty")

    if req.voice_id in OFFLINE_MAP:
        wav_bytes = synthesize_piper_wav(text, req.voice_id, req.rate)
        return Response(content=wav_bytes, media_type="audio/wav")

    if req.voice_id in ONLINE_MAP:
        mp3_bytes = await synthesize_edge_mp3(text, req.voice_id, req.rate, req.pitch)
        return Response(content=mp3_bytes, media_type="audio/mpeg")

    raise HTTPException(status_code=404, detail="Unknown voice_id")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8765, log_level="warning")
