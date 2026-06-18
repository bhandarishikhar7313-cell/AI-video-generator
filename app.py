import os
import json
import time
import textwrap
import asyncio
import requests
import tempfile
import threading
import uuid
import traceback
import shutil
from urllib.parse import urlparse

from flask import Flask, request, jsonify, send_file
from flask_cors import CORS
from dotenv import load_dotenv

from moviepy import (
    ImageClip,
    TextClip,
    CompositeVideoClip,
    concatenate_videoclips,
    ColorClip,
    AudioFileClip
)

load_dotenv()

app = Flask(__name__)
CORS(app)

@app.after_request
def add_header(response):
    response.headers["Cache-Control"] = "no-store"
    return response

NEWS_API_KEY = os.getenv("NEWS_API_KEY", "")
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
PEXELS_API_KEY = os.getenv("PEXELS_API_KEY", "")
OUTPUT_DIR = os.path.join(tempfile.gettempdir(), "newsreel_ai_outputs")

def clear_old_outputs():
    """
    Delete previously generated images, videos and audio
    before creating new content.
    """

    if not os.path.exists(OUTPUT_DIR):
        return

    for file in os.listdir(OUTPUT_DIR):
        path = os.path.join(OUTPUT_DIR, file)

        try:
            if os.path.isfile(path):
                os.remove(path)
        except Exception as e:
            print(f"Failed to delete {path}: {e}")

os.makedirs(OUTPUT_DIR, exist_ok=True)

sdxl_pipe = None
RENDER_JOBS = {}

def fallback_script(title, description):
    return {
        "hook": f"Breaking News: {title}",
        "body": description or "This is a major development capturing attention.",
        "context": "Experts are monitoring the situation.",
        "cta": "Stay tuned for more updates.",
        "scenes": [
            {"text": title[:60], "duration": 5},
            {"text": (description or "A major story is unfolding.")[:80], "duration": 6},
            {"text": "Experts react to the development.", "duration": 5},
            {"text": "Follow for more updates.", "duration": 4}
        ]
    }

def fetch_trending_news(category="technology", count=5):
    if not NEWS_API_KEY:
        return [{
            "title": "AI Breakthrough: New Model Surpasses Human Performance",
            "description": "Researchers developed a new AI model.",
            "url": "https://example.com"
        }]

    url = "https://newsapi.org/v2/top-headlines"
    params = {
        "category": category,
        "language": "en",
        "pageSize": count,
        "apiKey": NEWS_API_KEY
    }

    try:
        resp = requests.get(url, params=params, timeout=15)
        articles = resp.json().get("articles", [])
        return [{
            "title": a["title"],
            "description": a.get("description", ""),
            "url": a.get("url", "")
        } for a in articles if a.get("title")]
    except Exception as e:
        return [{"title": str(e), "description": "", "url": ""}]


def generate_script(title, description):
    if not GEMINI_API_KEY:
        return fallback_script(title, description)

    prompt = f"""
Create a 30-60 second news video script.

Title: {title}
Description: {description}

Return ONLY valid JSON:
{{
 "hook":"",
 "body":"",
 "context":"",
 "cta":"",
 "scenes":[
   {{"text":"", "duration":5}},
   {{"text":"", "duration":6}},
   {{"text":"", "duration":5}},
   {{"text":"", "duration":4}}
 ]
}}
"""

    try:
        from google import genai

        client = genai.Client(api_key=GEMINI_API_KEY)
        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=prompt
        )
    except Exception as e:
        print(f"Gemini failed, using fallback script: {e}")
        return fallback_script(title, description)

    raw = response.text.replace("```json", "").replace("```", "").strip()

    try:
        return json.loads(raw)
    except Exception:
        return fallback_script(title, description)

def load_sdxl():
    global sdxl_pipe

    if sdxl_pipe is None:
        import torch
        from diffusers import AutoPipelineForText2Image

        sdxl_pipe = AutoPipelineForText2Image.from_pretrained(
            "stabilityai/sdxl-turbo",
            torch_dtype=torch.float16,
            variant="fp16"
        ).to("cuda")

        sdxl_pipe.enable_attention_slicing()

    return sdxl_pipe

def fetch_images_from_pexels(query="news", count=4):

    if not PEXELS_API_KEY:
        raise Exception("No Pexels key")

    headers = {
        "Authorization": PEXELS_API_KEY
    }

    params = {
        "query": query,
        "per_page": count,
        "orientation": "landscape"
    }

    response = requests.get(
        "https://api.pexels.com/v1/search",
        headers=headers,
        params=params,
        timeout=20
    )

    photos = response.json().get("photos", [])

    if not photos:
        raise Exception("No photos returned")

    return [
        photo["src"]["large"]
        for photo in photos
    ]

def fetch_scene_images_from_pexels(script_data):
    scenes = script_data.get("scenes", [])
    title_query = script_data.get("hook") or script_data.get("body") or "news"
    images = []

    for scene in scenes:
        query = f"{scene.get('text', '')} {title_query}".strip()[:120]
        try:
            scene_images = fetch_images_from_pexels(query=query or "news", count=1)
            images.append(scene_images[0])
        except Exception:
            continue

    if len(images) >= max(1, len(scenes)):
        return images

    remaining = max(4, len(scenes)) - len(images)
    if remaining > 0:
        images.extend(fetch_images_from_pexels(query=title_query, count=remaining))

    return images[:max(4, len(scenes))]

def generate_scene_images(script_data):
    """
    Generate AI images locally using SDXL.
    If SDXL fails, use Pexels.
    If Pexels fails, use Picsum.
    """

    image_urls = []

    try:
        pipe = load_sdxl()

        for idx, scene in enumerate(script_data.get("scenes", [])):
            prompt = f"""
            Photorealistic editorial news image, cinematic documentary still,
            16:9 landscape frame, sharp details, natural lighting, no text,
            no logos, no watermark.
            News topic: {script_data.get('hook', '')}
            Scene: {scene.get('text', '')}
            """

            image = pipe(
                prompt,
                num_inference_steps=2,
                guidance_scale=0.0
            ).images[0]

            filename = f"scene_{int(time.time())}_{idx}.png"
            path = os.path.join(OUTPUT_DIR, filename)

            image.save(path)

            image_urls.append(
                f"/api/image/{filename}"
            )

        print("✅ SDXL images generated")
        return image_urls

    except Exception as e:
        print(f"⚠️ SDXL failed: {e}")
        print("⚠️ Falling back to Pexels")

        try:
            return fetch_scene_images_from_pexels(script_data)

        except Exception as e2:
            print(f"⚠️ Pexels failed: {e2}")

            return [
                f"https://picsum.photos/seed/news{i}/1280/720"
                for i in range(
                    max(4, len(script_data.get("scenes", [])))
                )
            ]

async def create_voice(text, output_path):
    import edge_tts

    communicate = edge_tts.Communicate(
        text=text,
        voice="en-US-JennyNeural"
    )

    await communicate.save(output_path)


def resolve_image_path(image_url, index):
    if not image_url:
        return None

    if image_url.startswith("/api/image/"):
        filename = image_url.rsplit("/", 1)[-1]
        path = os.path.join(OUTPUT_DIR, filename)
        return path if os.path.exists(path) else None

    if image_url.startswith(("http://", "https://")):
        parsed = urlparse(image_url)
        ext = os.path.splitext(parsed.path)[1]
        if ext.lower() not in [".jpg", ".jpeg", ".png", ".webp"]:
            ext = ".jpg"

        path = os.path.join(OUTPUT_DIR, f"remote_scene_{index}{ext}")
        response = requests.get(image_url, timeout=30)
        response.raise_for_status()

        with open(path, "wb") as f:
            f.write(response.content)

        return path

    return image_url if os.path.exists(image_url) else None


def clip_with_duration(clip, duration):
    if hasattr(clip, "with_duration"):
        return clip.with_duration(duration)
    return clip.set_duration(duration)


def clip_resized(clip, size):
    if hasattr(clip, "resized"):
        return clip.resized(size)
    return clip.resize(size)


def clip_with_position(clip, position):
    if hasattr(clip, "with_position"):
        return clip.with_position(position)
    return clip.set_position(position)


def clip_with_opacity(clip, opacity):
    if hasattr(clip, "with_opacity"):
        return clip.with_opacity(opacity)
    return clip.set_opacity(opacity)


def clip_with_audio(clip, audio):
    if hasattr(clip, "with_audio"):
        return clip.with_audio(audio)
    return clip.set_audio(audio)


def make_text_clip(text):
    try:
        return TextClip(
            text=text,
            font_size=38,
            color="white",
            method="caption",
            size=(1200, None)
        )
    except TypeError:
        return TextClip(
            text,
            fontsize=38,
            color="white",
            method="caption",
            size=(1200, None)
        )


def update_render_job(job_id, **fields):
    if not job_id:
        return

    job = RENDER_JOBS.setdefault(job_id, {})
    job.update(fields)


try:
    from proglog import ProgressBarLogger

    class MoviePyProgressLogger(ProgressBarLogger):
        def __init__(self, job_id):
            super().__init__()
            self.job_id = job_id

        def bars_callback(self, bar, attr, value, old_value=None):
            if bar != "frame_index" or attr != "index":
                return

            total = self.bars.get(bar, {}).get("total")
            if total:
                percent = min(99, round((value / total) * 100))
                update_render_job(
                    self.job_id,
                    progress=percent,
                    status=f"Rendering video frames: {percent}%"
                )
except Exception:
    MoviePyProgressLogger = None


def create_motion_background(image_path, duration, scene_index):
    direction = -1 if scene_index % 2 else 1
    bg = clip_resized(
        clip_with_duration(ImageClip(image_path), duration),
        (1440, 810)
    )

    def position(t):
        drift = 50 * (t / max(duration, 1))
        x = -80 + (direction * drift)
        y = -45
        return (x, y)

    return clip_with_position(bg, position)


def create_video(script_data, image_urls, output_filename, job_id=None):

    narration = " ".join([
        script_data.get("hook", ""),
        script_data.get("body", ""),
        script_data.get("context", ""),
        script_data.get("cta", "")
    ])

    audio_path = os.path.join(OUTPUT_DIR, "voice.mp3")
    update_render_job(job_id, progress=5, status="Generating voiceover...")
    asyncio.run(create_voice(narration, audio_path))

    clips = []

    for i, scene in enumerate(script_data.get("scenes", [])):
        scene_count = max(1, len(script_data.get("scenes", [])))
        update_render_job(
            job_id,
            progress=10 + round((i / scene_count) * 25),
            status=f"Compositing scene {i + 1} of {scene_count}..."
        )
        duration = scene.get("duration", 5)

        image_url = image_urls[i % len(image_urls)] if image_urls else ""
        image_path = resolve_image_path(image_url, i)

        if not image_path:
            raise FileNotFoundError(f"Could not load image for scene {i + 1}: {image_url}")

        bg = create_motion_background(image_path, duration, i)

        bar = ColorClip((1280, 120), color=(0, 0, 0))
        bar = clip_with_opacity(bar, 0.6)
        bar = clip_with_duration(bar, duration)
        bar = clip_with_position(bar, ("center", 560))

        wrapped = "\n".join(
            textwrap.wrap(scene.get("text", ""), width=50)
        )

        txt = make_text_clip(wrapped)
        txt = clip_with_duration(txt, duration)
        txt = clip_with_position(txt, ("center", 575))

        clips.append(
            CompositeVideoClip([bg, bar, txt], size=(1280, 720))
        )

    final = concatenate_videoclips(clips, method="compose")

    if os.path.exists(audio_path):
        final = clip_with_audio(final, AudioFileClip(audio_path))

    out_path = os.path.join(OUTPUT_DIR, output_filename)

    update_render_job(job_id, progress=40, status="Encoding MP4...")

    logger = MoviePyProgressLogger(job_id) if MoviePyProgressLogger and job_id else "bar"
    final.write_videofile(
        out_path,
        fps=24,
        codec="libx264",
        audio_codec="aac",
        logger=logger
    )

    return out_path


TEMP_DIR = "temp"

@app.route("/api/cleanup-temp", methods=["POST"])
def cleanup_temp():
    try:
        if os.path.exists(TEMP_DIR):
            for item in os.listdir(TEMP_DIR):
                path = os.path.join(TEMP_DIR, item)

                if os.path.isfile(path):
                    os.remove(path)

                elif os.path.isdir(path):
                    shutil.rmtree(path)

        return jsonify({"success": True})

    except Exception as e:
        return jsonify({
            "success": False,
            "error": str(e)
        }), 500

@app.route("/api/news", methods=["GET"])
def get_news():
    category = request.args.get("category", "technology")
    return jsonify({"articles": fetch_trending_news(category)})


@app.route("/api/generate-script", methods=["POST"])
def gen_script():
    clear_old_outputs()

    data = request.json

    title = data.get("title", "")
    desc = data.get("description", "")

    script = generate_script(title, desc)

    images = generate_scene_images(script)

    return jsonify({
        "script": script,
        "images": images
    })

def run_render_job(job_id, script, images, filename):
    try:
        update_render_job(job_id, progress=1, status="Starting render...", success=False)
        create_video(script, images, filename, job_id=job_id)
        update_render_job(
            job_id,
            progress=100,
            status="Video ready!",
            success=True,
            done=True,
            video_url=f"/api/video/{filename}"
        )
    except Exception as e:
        traceback.print_exc()
        update_render_job(
            job_id,
            status=str(e),
            success=False,
            done=True,
            error=str(e)
        )


@app.route("/api/create-video", methods=["POST"])
def gen_video():
    data = request.json

    script = data.get("script", {})
    images = data.get("images", [])
    filename = f"video_{int(time.time())}.mp4"
    job_id = uuid.uuid4().hex

    RENDER_JOBS[job_id] = {
        "progress": 0,
        "status": "Queued...",
        "success": False,
        "done": False,
        "video_url": None
    }

    thread = threading.Thread(
        target=run_render_job,
        args=(job_id, script, images, filename),
        daemon=True
    )
    thread.start()

    return jsonify({
        "success": True,
        "job_id": job_id
    })


@app.route("/api/video-progress/<job_id>")
def video_progress(job_id):
    job = RENDER_JOBS.get(job_id)
    if not job:
        return jsonify({"success": False, "error": "Render job not found"}), 404
    return jsonify(job)


@app.route("/api/video/<filename>")
def serve_video(filename):
    return send_file(
        os.path.join(OUTPUT_DIR, filename),
        mimetype="video/mp4"
    )


@app.route("/api/image/<filename>")
def serve_image(filename):
    return send_file(
        os.path.join(OUTPUT_DIR, filename),
        mimetype="image/png"
    )


@app.route("/api/health")
def health():
    return jsonify({
        "status": "ok",
        "task": "AI Video Generation Tool"
    })


if __name__ == "__main__":
    app.run(debug=False, use_reloader=False, port=5001)