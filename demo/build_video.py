"""Build the Gnome Tavern demo video from captured live screenshots + narration.

Six segments, each video duration = narration duration + 0.55 s tail. Video is
1080p30 H.264; audio is the generated Indonesian voice-over. Every motion is a
deterministic ffmpeg expression (smoothstep pan, slow zoom), so the build is
reproducible from the files in demo/shots and demo/audio.
"""
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(HERE, "shots")
AUDIO = os.path.join(HERE, "audio")
SEG = os.path.join(HERE, "segments")
FPS = 30
TAIL = 0.55


def probe_duration(path):
    out = subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "default=nw=1:nk=1", path],
        text=True,
    )
    return float(out.strip())


def smoothstep(dur, var="t"):
    return f"(3*pow({var}/{dur:.3f},2)-2*pow({var}/{dur:.3f},3))"


def run(cmd):
    p = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    if p.returncode != 0:
        print("FAILED:", " ".join(cmd[:8]), "...")
        print(p.stdout[-4000:])
        raise SystemExit(1)


def build_segment(index, shot, audio, kind, out_h=1080, **kw):
    dur = probe_duration(audio) + TAIL
    out = os.path.join(SEG, f"{index:02d}-{shot}.mp4")

    if kind == "zoom":
        # slow zoom in from 1.0 to 1.06, output size fixed
        vf = (
            f"[0:v]scale=1920:1080:flags=lanczos,setsar=1,"
            f"zoompan=z='1+0.06*on/({dur:.3f}*{FPS})':"
            f"x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:"
            f"s=1920x1080:fps={FPS},format=yuv420p[v]"
        )
        inputs = ["-loop", "1", "-t", f"{dur:.3f}", "-i", os.path.join(SHOTS, f"{shot}.png")]

    elif kind == "pan":
        # vertical pan across a tall capture, constant crop size
        src_h = kw["src_h"]
        travel = kw.get("travel", src_h - out_h)
        vf = (
            f"[0:v]scale=1920:{src_h}:flags=lanczos,setsar=1,"
            f"crop=1920:{out_h}:0:'min({travel},{travel}*{smoothstep(dur)})',"
            f"fps={FPS},format=yuv420p[v]"
        )
        inputs = ["-loop", "1", "-t", f"{dur:.3f}", "-i", os.path.join(SHOTS, f"{shot}.png")]

    elif kind == "zoom_top":
        # content-height page: hold the top crop and add a slow zoom instead of panning into empty space
        src_h = kw["src_h"]
        vf = (
            f"[0:v]scale=1920:{src_h}:flags=lanczos,setsar=1,"
            f"crop=1920:{out_h}:0:0,"
            f"zoompan=z='1+0.05*on/({dur:.3f}*{FPS})':"
            f"x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:"
            f"s=1920x1080:fps={FPS},format=yuv420p[v]"
        )
        inputs = ["-loop", "1", "-t", f"{dur:.3f}", "-i", os.path.join(SHOTS, f"{shot}.png")]

    elif kind == "inset":
        # blurred dashboard backdrop + sharp element card, centred
        bg_src = os.path.join(SHOTS, kw["bg"])
        fg_src = os.path.join(SHOTS, f"{shot}.png")
        vf = (
            f"[0:v]scale=1920:-2:flags=lanczos,crop=1920:1080:0:0,"
            f"boxblur=26:2,eq=brightness=0.02:saturation=1.05[bg];"
            f"[1:v]scale={kw.get('fg_w', 1720)}:-2:flags=lanczos[fg];"
            f"[bg][fg]overlay=(W-w)/2:(H-h)/2,format=yuv420p[v]"
        )
        inputs = []
        inputs += ["-loop", "1", "-t", f"{dur:.3f}", "-i", bg_src]
        inputs += ["-loop", "1", "-t", f"{dur:.3f}", "-i", fg_src]

    elif kind == "pan_in_block":
        # pan inside an already-cropped close-up (constant output size)
        travel = kw["travel"]
        vf = (
            f"[0:v]scale=1920:{kw['src_h']}:flags=lanczos,setsar=1,"
            f"crop=1920:{out_h}:0:'{travel}*{smoothstep(dur)}',"
            f"fps={FPS},format=yuv420p[v]"
        )
        inputs = ["-loop", "1", "-t", f"{dur:.3f}", "-i", os.path.join(SHOTS, f"{shot}.png")]

    else:
        raise ValueError(kind)

    aidx = 2 if kind == "inset" else 1
    cmd = [
        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
        *inputs,
        "-i", audio,
        "-filter_complex",
        vf + f";[{aidx}:a]apad=pad_dur={TAIL},aresample=48000[a]",
        "-map", "[v]", "-map", "[a]",
        "-t", f"{dur:.3f}",
        "-c:v", "libx264", "-preset", "medium", "-crf", "20",
        "-pix_fmt", "yuv420p", "-r", str(FPS),
        "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
        out,
    ]
    run(cmd)
    print(f"segment {index:02d} {shot}: {dur:.2f}s -> {os.path.basename(out)}")
    return out


def main():
    os.makedirs(SEG, exist_ok=True)
    audio = {
        "intro": os.path.join(AUDIO, "01-intro.mp3"),
        "hall": os.path.join(AUDIO, "02-hall.mp3"),
        "strongbox": os.path.join(AUDIO, "03-strongbox.mp3"),
        "civic": os.path.join(AUDIO, "04-civic.mp3"),
        "constitution": os.path.join(AUDIO, "05-constitution.mp3"),
        "outro": os.path.join(AUDIO, "06-outro.mp3"),
    }

    parts = [
        build_segment(1, "title", audio["intro"], "zoom"),
        build_segment(2, "hall", audio["hall"], "zoom_top", src_h=2200),
        build_segment(3, "hall-strongbox", audio["strongbox"], "inset", bg="hall.png", fg_w=1720),
        build_segment(4, "civic", audio["civic"], "pan", src_h=2600, travel=740),
        build_segment(5, "civic-civic-block", audio["constitution"], "pan_in_block", src_h=1224, travel=144),
        build_segment(6, "outro", audio["outro"], "zoom"),
    ]

    list_path = os.path.join(SEG, "concat.txt")
    with open(list_path, "w", encoding="utf-8") as fh:
        for p in parts:
            fh.write(f"file '{os.path.basename(p)}'\n")

    final = os.path.join(HERE, "gnome-tavern-demo.mp4")
    run([
        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
        "-f", "concat", "-safe", "0", "-i", list_path,
        "-c", "copy", "-movflags", "+faststart", final,
    ])

    dur = probe_duration(final)
    probe = subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries",
         "stream=index,codec_type,codec_name,width,height,r_frame_rate",
         "-of", "json", final],
        text=True,
    )
    info = json.loads(probe)
    print("FINAL:", final)
    print("duration:", round(dur, 2), "s")
    for s in info["streams"]:
        print(" stream", s["index"], s["codec_type"], s.get("codec_name"),
              f"{s.get('width')}x{s.get('height')}" if s.get("width") else "",
              s.get("r_frame_rate", ""))
    size = os.path.getsize(final)
    print("size:", round(size / 1024 / 1024, 2), "MiB")
    if dur < 70 or size < 1_000_000:
        print("WARNING: output looks incomplete")
        sys.exit(1)


if __name__ == "__main__":
    main()
