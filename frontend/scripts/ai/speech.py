"""One offline Qwen model, in its own venv. Only a private pipe to the local app."""
from __future__ import annotations

import base64
import contextlib
import json
import os
import queue
import sys
import threading
from pathlib import Path

# Native libraries may print banners. Keep the protocol on a separate descriptor.
wire = os.fdopen(os.dup(sys.stdout.fileno()), "wb", buffering=0)
os.dup2(sys.stderr.fileno(), sys.stdout.fileno())
kind, model_dir, helpers = sys.argv[1:4]
jobs: queue.Queue = queue.Queue()
interrupted = threading.Event()
closed = threading.Event()


def reply(**fields):
    wire.write((json.dumps(fields, ensure_ascii=True, separators=(",", ":")) + "\n").encode())


def listen():
    try:
        for line in sys.stdin.buffer:
            packet = json.loads(line)
            if packet.get("stop"):
                interrupted.set()
            else:
                jobs.put(packet["input"])
    finally:
        closed.set()
        interrupted.set()
        jobs.put(None)


class Cancelled(Exception):
    pass


def ensure_active():
    if interrupted.is_set() or closed.is_set():
        raise Cancelled


def start():
    import numpy as np
    import torch

    torch.set_num_threads(5)
    torch.set_num_interop_threads(1)
    try:
        cuda = (kind == "tts" and os.getenv("YUMAI_VOICE_DEVICE") != "cpu" and
                torch.cuda.is_available() and torch.cuda.is_bf16_supported() and
                torch.cuda.mem_get_info()[0] >= 3584 * 1024**2)
    except (RuntimeError, OSError):
        cuda = False
    device = "cuda" if cuda else "cpu"
    options = dict(device_map=device, dtype=torch.bfloat16 if cuda else torch.float32,
                   attn_implementation="sdpa", local_files_only=True)
    if kind == "asr":
        from qwen_asr import Qwen3ASRModel
        model = Qwen3ASRModel.from_pretrained(model_dir, max_new_tokens=192, **options)

        def run(data: str):
            pcm = base64.b64decode(data, validate=True)
            x = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768
            if np.mean(x*x) < 1e-6:
                return {"text": ""}
            value = model.transcribe(audio=(x, 16000), language="Chinese")[0].text.strip()
            return {"text": value}
    else:
        from qwen_tts import Qwen3TTSModel
        model = Qwen3TTSModel.from_pretrained(model_dir, **options)
        talker = model.model.talker
        eos = model.model.config.talker_config.codec_eos_token_id
        graph = None
        # Optional local CUDA accelerator. Standard Qwen generation also works without it.
        if cuda and (Path(helpers) / "qwen_graph.py").is_file():
            sys.path.insert(0, helpers)
            try:
                from qwen_graph import prepare, use_graph
                graph = prepare(torch, talker)
            except Exception:
                graph = None

        def run(data: str):
            codes = []
            sent = 0

            def publish(audio, rate, final=False):
                nonlocal sent
                end = len(audio) if final else len(audio) - rate // 4
                if end <= sent:
                    return
                raw = (np.clip(audio[sent:end], -1, 1) * 32767).astype("<i2").tobytes()
                for i in range(0, len(raw), 24576):
                    ensure_active()
                    reply(rate=int(rate), pcm=base64.b64encode(raw[i:i + 24576]).decode("ascii"))
                sent = end

            def observe(_, __, output):
                ensure_active()
                frame = output.hidden_states[-1] if output.hidden_states else None
                if frame is None or int(frame[0, 0]) == eos:
                    return
                codes.append(frame[0])
                # Decode stable prefixes only. Retain 250 ms of right context between chunks.
                if len(codes) >= 14 and (len(codes) - 14) % (12 if graph else 20) == 0:
                    wav, sr = model.model.speech_tokenizer.decode([{"audio_codes": torch.stack(codes)}])
                    publish(wav[0], sr)

            handle = talker.register_forward_hook(observe)
            try:
                with use_graph(talker, graph) if graph else contextlib.nullcontext():
                    wav, sr = model.generate_custom_voice(text=data, language="Chinese", speaker="Vivian",
                        do_sample=False, subtalker_dosample=False, max_new_tokens=1024)
                ensure_active()
                publish(wav[0], sr, final=True)
            finally:
                handle.remove()
            if not sent:
                raise ValueError("No audio")
            return {"samples": sent}

    threading.Thread(target=listen, daemon=True).start()
    reply(ready=True, device=device, kind=kind)
    while not closed.is_set():
        payload = jobs.get()
        if payload is None:
            break
        interrupted.clear()
        try:
            with torch.inference_mode():
                result = run(payload)
            reply(done=True, **result)
        except Cancelled:
            reply(done=True, cancelled=True)
        except Exception as exc:
            reply(done=True, error=type(exc).__name__)


if __name__ == "__main__":
    try:
        start()
    except Exception as exc:
        reply(error=type(exc).__name__)
        raise

