# 🎬 AI Video Generation Tool

<p align="center">
  <img src="Architecture.png" alt="AI Video Generation Tool Architecture" width="100%">
</p>

An AI-powered web application that automatically converts trending news articles into engaging short-form videos using Generative AI.

The system fetches trending news, generates structured scripts using Gemini AI, creates scene images using Stable Diffusion XL Turbo, generates voice narration with Edge TTS, and combines everything into a final MP4 video using MoviePy.

---

## 🚀 Features

* Fetch trending news articles by category
* Generate structured video scripts using Gemini AI
* Generate scene images using Stable Diffusion XL Turbo
* Convert scripts to natural voice narration using Edge TTS
* Automatically create MP4 videos with captions
* Download generated videos directly
* Fully automated end-to-end pipeline

---

## 🏗️ Pipeline

```text
NewsAPI
   ↓
Gemini AI
   ↓
Structured Video Script
   ↓
SDXL Turbo
   ↓
Scene Images
   ↓
Edge TTS
   ↓
Voice Narration
   ↓
MoviePy
   ↓
Final MP4 Video
```

---

## 🛠️ Tech Stack

### Backend

* Python
* Flask
* Flask-CORS

### AI Models

* Google Gemini
* Stable Diffusion XL Turbo

### Media Processing

* MoviePy
* FFmpeg

### Text-to-Speech

* Edge TTS

### Frontend

* HTML
* CSS
* JavaScript

### APIs

* NewsAPI
* Pexels API
* Hugging Face Hub

---

## 📖 How the Project Works

### 1. News Collection

The application fetches trending news articles from NewsAPI across categories such as Technology, Science, Business, Sports, and Health.

The selected article provides:

* Title
* Description
* Context

which become the input for the AI pipeline.

---

### 2. Script Generation

The selected article is sent to Gemini AI.

Gemini analyzes the news and generates a structured script containing:

* Hook
* Main Story
* Context
* Call-To-Action
* Scene Breakdown

This converts raw news into a format suitable for video storytelling.

---

### 3. Scene Image Generation

Each generated scene is transformed into an image prompt.

Stable Diffusion XL Turbo generates custom visuals for every scene, ensuring that the video contains relevant imagery instead of generic stock footage.

Generated outputs:

* Scene 1 Image
* Scene 2 Image
* Scene 3 Image
* Scene 4 Image

---

### 4. Voice Narration

The generated script is converted into natural speech using Edge TTS.

The narration acts as the voice-over for the final video.

Output:

```text
voice.mp3
```

---

### 5. Video Creation

MoviePy combines:

* AI-generated images
* Voice narration
* Text overlays
* Scene transitions

to produce a final MP4 video.

Output:

```text
final_video.mp4
```

---

## ⚙️ Installation

### Clone Repository

```bash
git clone https://github.com/bhandarishikhar7313-cell/AI-video-generator
cd ai-video-generation-tool
```

### Create Virtual Environment

```bash
python -m venv venv
```

### Activate Environment

#### Windows

```bash
venv\Scripts\activate
```

#### Linux / Mac

```bash
source venv/bin/activate
```

### Install Dependencies

```bash
pip install -r requirements.txt
```

---

## 🔑 Environment Variables

Create a `.env` file in the project root.

```env
GEMINI_API_KEY=YOUR_GEMINI_API_KEY
NEWS_API_KEY=YOUR_NEWSAPI_KEY
PEXELS_API_KEY=YOUR_PEXELS_API_KEY
HF_TOKEN=YOUR_HUGGINGFACE_TOKEN
```

---

## ▶️ Run Application

```bash
python app.py
```

Application will start at:

```text
http://127.0.0.1:5001
```

---

## 📊 Results

The application successfully:

* Fetches real-world news articles
* Generates AI-powered scripts
* Produces AI-generated images
* Creates voice narration
* Generates complete MP4 videos

The generated videos can be used for:

* YouTube Shorts
* Instagram Reels
* TikTok
* Educational Content
* News Summaries

---

## 🔮 Future Improvements

* Multiple language support
* Background music generation
* Automatic subtitle generation
* Social media auto-posting
* Video style customization
* Batch video generation

---

## 📜 License

This project is developed for educational and demonstration purposes.

---

## 👨‍💻 Author

Developed as part of an AI Automation and Generative AI project demonstrating the integration of LLMs, Diffusion Models, Speech Synthesis, and Video Processing into a single automated pipeline.
