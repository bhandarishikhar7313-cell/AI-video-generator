
const API = 'http://localhost:5001/api';
const API_ORIGIN = API.replace(/\/api$/, '');
let state = { category: 'technology', selectedArticle: null, script: null, images: [], videoUrl: null, rendering: false };
const DRAFT_KEY = 'newsreel-ai-draft';
const BUSY_KEY = 'newsreel-ai-busy';

function setBusy(isBusy) {
  if (isBusy) {
    localStorage.setItem(BUSY_KEY, '1');
  } else {
    localStorage.removeItem(BUSY_KEY);
  }
}

window.addEventListener("beforeunload", (event) => {
  saveDraft();
  if (state.rendering) {
    event.preventDefault();
    event.returnValue = '';
  }
});

window.addEventListener("beforeunload", () => {
    navigator.sendBeacon(
        "http://localhost:5001/api/cleanup-temp"
    );
});

function toast(msg, type='success') {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = `show ${type}`;
  setTimeout(() => t.className = '', 3200);
}

function saveDraft() {
  const titleEl = document.getElementById('storyTitle');
  const descEl = document.getElementById('storyDesc');
  if (!titleEl || !descEl) return;

  localStorage.setItem(DRAFT_KEY, JSON.stringify({
    category: state.category,
    title: titleEl.value,
    description: descEl.value,
    script: state.script,
    images: state.images,
    videoUrl: state.videoUrl
  }));
}

function restoreDraft() {
  try {
    const draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || '{}');

    if (draft.category) {
      state.category = draft.category;
      document.querySelectorAll('.pill').forEach(pill => {
        const isActive = pill.getAttribute('onclick')?.includes(`'${draft.category}'`);
        pill.classList.toggle('active', Boolean(isActive));
      });
    }

    if (draft.title) document.getElementById('storyTitle').value = draft.title;
    if (draft.description) document.getElementById('storyDesc').value = draft.description;
    if (draft.script) {
      state.script = draft.script;
      state.images = Array.isArray(draft.images) ? draft.images : [];
      state.videoUrl = draft.videoUrl || null;
      renderScript(state.script);
      if (state.images.length) renderImages(state.images);
      document.getElementById('videoBtn').disabled = false;
      setStep(state.videoUrl ? 4 : 3);
    }
    if (draft.videoUrl) {
      document.getElementById('videoWrap').innerHTML = `<video controls src="${mediaUrl(draft.videoUrl)}"></video>`;
      document.getElementById('downloadBtn').style.display = 'inline-flex';
    }
  } catch (e) {
    localStorage.removeItem(DRAFT_KEY);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  restoreDraft();
  document.getElementById('storyTitle').addEventListener('input', saveDraft);
  document.getElementById('storyDesc').addEventListener('input', saveDraft);
});

function setStep(n) {
  for (let i = 1; i <= 4; i++) {
    const el = document.getElementById(`step${i}`);
    if (!el) continue;
    el.classList.remove('active','done');
    if (i < n) el.classList.add('done');
    if (i === n) el.classList.add('active');
  }
}

function setCategory(el, cat) {
  document.querySelectorAll('.pill').forEach(p => p.classList.remove('active'));
  el.classList.add('active');
  state.category = cat;
  saveDraft();
}

async function fetchNews() {
  const btn  = document.getElementById('fetchBtn');
  const icon = document.getElementById('fetchBtnIcon');
  btn.disabled = true;
  icon.innerHTML = '<span class="loader"></span>';

  try {
    const resp = await fetch(`${API}/news?category=${state.category}`);
    const data = await resp.json();
    renderNewsList(data.articles || []);
    setStep(1);
    toast('Headlines loaded!', 'success');
  } catch(e) {
    // Demo mode - show sample articles
    renderNewsList([
      { title: "AI Breakthrough: New Model Surpasses Human Performance in Complex Tasks", description: "Researchers have developed a new AI model that outperforms humans in complex reasoning tasks, marking a new era in artificial intelligence." },
      { title: "Climate Tech Startups Raise Record $10 Billion in 2025", description: "Green energy and climate technology startups have attracted unprecedented investment as governments push for net-zero targets." },
      { title: "India's Space Program Achieves Historic Moon Mission Success", description: "ISRO celebrates another landmark achievement as the latest lunar mission successfully lands and begins scientific operations." },
    ]);
    toast('Demo mode — backend not running', 'error');
  } finally {
    state.rendering = false;
    setBusy(false);
    saveDraft();
    btn.disabled = false;
    icon.innerHTML = '⚡';
  }
}

function renderNewsList(articles) {
  const list = document.getElementById('newsList');
  if (!articles.length) {
    list.innerHTML = '<div class="empty"><div class="empty-icon">📭</div><p>No articles found</p></div>';
    return;
  }
  list.innerHTML = articles.map((a, i) => `
    <div class="news-item" onclick="selectArticle(${i})" id="article-${i}">
      <div class="news-item-badge">#${i+1}</div>
      <div class="news-item-title">${a.title}</div>
      <div class="news-item-desc">${(a.description||'').slice(0,100)}${a.description?.length>100?'...':''}</div>
    </div>
  `).join('');
  // store globally
  window._articles = articles;
}

function selectArticle(i) {
  const a = window._articles[i];
  state.selectedArticle = a;
  document.querySelectorAll('.news-item').forEach(el => el.classList.remove('active'));
  document.getElementById(`article-${i}`).classList.add('active');
  document.getElementById('storyTitle').value = a.title || '';
  document.getElementById('storyDesc').value  = a.description || '';
  saveDraft();
  toast('Story selected — generate script now!', 'success');
}

async function generateScript() {
  state.script = null;
  state.images = [];
  state.videoUrl = null;
  state.rendering = true;
  setBusy(true);

  document.getElementById('imagesGrid').innerHTML = `
    <div class="empty">
      <div class="empty-icon">🎨</div>
      <p>Generating new images...</p>
    </div>
  `;

  document.getElementById('videoWrap').innerHTML = `
    <div class="video-placeholder">
      <div class="big-icon">▶️</div>
      <p>Your video will appear here</p>
    </div>
  `;

  document.getElementById('downloadBtn').style.display = 'none';
  const title = document.getElementById('storyTitle').value.trim();
  const desc  = document.getElementById('storyDesc').value.trim();
  if (!title) {
    state.rendering = false;
    setBusy(false);
    toast('Please enter a headline first', 'error');
    return;
  }

  const btn  = document.getElementById('scriptBtn');
  const icon = document.getElementById('scriptBtnIcon');
  btn.disabled = true;
  icon.innerHTML = '<span class="loader"></span>';
  document.getElementById('scriptOutput').innerHTML = '<div class="empty"><p>Generating script with AI...</p></div>';

  try {
    const resp = await fetch(`${API}/generate-script`, {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ title, description: desc })
    });
    const data = await resp.json();
    state.script = data.script;
    state.images = data.images;
    renderScript(data.script);
    renderImages(data.images);
    document.getElementById('videoBtn').disabled = false;
    setStep(3);
    toast('Script generated!', 'success');
  } catch(e) {
    // Demo fallback
    const demoScript = {
      hook: `Breaking: ${title.slice(0,50)}!`,
      body: desc || 'This is a major development capturing global attention.',
      context: 'Experts and analysts are closely monitoring this situation.',
      cta: 'Stay informed. Follow us for real-time updates on this story.',
      scenes: [
        { text: `🔴 BREAKING: ${title.slice(0,40)}`, duration: 5 },
        { text: desc.slice(0,80) || 'A major story unfolds...', duration: 7 },
        { text: 'Experts weigh in on this development.', duration: 5 },
        { text: 'Like & subscribe for more news reels.', duration: 4 }
      ]
    };
    const demoImages = [
      'https://picsum.photos/seed/news1/640/360',
      'https://picsum.photos/seed/news2/640/360',
      'https://picsum.photos/seed/news3/640/360',
      'https://picsum.photos/seed/news4/640/360',
    ];
    state.script = demoScript;
    state.images = demoImages;
    renderScript(demoScript);
    renderImages(demoImages);
    document.getElementById('videoBtn').disabled = false;
    setStep(3);
    toast('Demo mode — showing sample script', 'error');
  } finally {
    btn.disabled = false;
    icon.innerHTML = '🤖';
  }
}

function renderScript(s) {
  document.getElementById('scriptOutput').innerHTML = `
    <div class="script-block">
      <div class="script-label">Hook</div>
      <div class="script-text">${s.hook||''}</div>
    </div>
    <div class="script-block">
      <div class="script-label">Body</div>
      <div class="script-text">${s.body||''}</div>
    </div>
    <div class="script-block">
      <div class="script-label">Context</div>
      <div class="script-text">${s.context||''}</div>
    </div>
    <div class="script-block">
      <div class="script-label">Call to Action</div>
      <div class="script-text">${s.cta||''}</div>
    </div>
    <div class="script-block">
      <div class="script-label">Scene Timeline</div>
      <div class="scenes-list">
        ${(s.scenes||[]).map((sc,i)=>`
          <div class="scene-row">
            <div class="scene-num">${i+1}</div>
            <div class="scene-text">${sc.text}</div>
            <div class="scene-dur">${sc.duration}s</div>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

function mediaUrl(url) {
  if (!url) return '';
  if (/^(https?:)?\/\//.test(url)) return url;
  if (url.startsWith('/api/')) return `${API_ORIGIN}${url}`;
  return `${API}${url}`;
}

function openImagePreview(url) {
  document.getElementById('imagePreviewImg').src = url;
  document.getElementById('imagePreview').classList.add('show');
}

function closeImagePreview() {
  document.getElementById('imagePreview').classList.remove('show');
  document.getElementById('imagePreviewImg').src = '';
}

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeImagePreview();
});

function renderImages(imgs) {
  document.getElementById('imagesGrid').innerHTML = `
    <div class="image-grid">
      ${imgs.slice(0,4).map((u,i)=>{
        const src = mediaUrl(u);
        return `<img src="${src}" alt="scene image ${i+1}" onclick="openImagePreview('${src}')" onerror="this.src='https://picsum.photos/640/360'"/>`;
      }).join('')}
    </div>
  `;
}

function updateVideoProgress(progress, message) {
  const pct = Math.max(0, Math.min(100, Math.round(progress || 0)));
  document.getElementById('progressBar').style.width = pct + '%';
  document.getElementById('statusText').textContent = `${message || 'Rendering video...'} ${pct}%`;
}

async function pollVideoProgress(jobId) {
  while (true) {
    const resp = await fetch(`${API}/video-progress/${jobId}`, { cache: 'no-store' });
    const data = await resp.json();

    if (!resp.ok || data.error) {
      throw new Error(data.error || 'Render progress unavailable');
    }

    updateVideoProgress(data.progress, data.status);

    if (data.done) {
      if (!data.success) throw new Error(data.error || data.status || 'Video render failed');
      return data;
    }

    await new Promise(resolve => setTimeout(resolve, 1000));
  }
}

async function createVideo() {
  if (!state.script) { toast('Generate a script first!', 'error'); return; }

  const btn  = document.getElementById('videoBtn');
  const icon = document.getElementById('videoBtnIcon');
  btn.disabled = true;
  icon.innerHTML = '<span class="loader"></span>';

  document.getElementById('videoProgress').style.display = 'block';
  setStep(4);

  let prog = 0;
  const interval = setInterval(() => {
    prog = Math.min(prog + Math.random() * 12, 90);
    document.getElementById('progressBar').style.width = prog + '%';
    const msgs = ['Compositing scenes...','Adding text overlays...','Encoding video...','Finalizing MP4...'];
    document.getElementById('statusText').textContent = msgs[Math.floor(prog/25)] || 'Processing...';
  }, 500);

  try {
    const resp = await fetch(`${API}/create-video`, {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ script: state.script, images: state.images })
    });
    const data = await resp.json();
    clearInterval(interval);
    document.getElementById('progressBar').style.width = '100%';
    document.getElementById('statusDot').className = 'dot green';
    document.getElementById('statusText').textContent = 'Video ready!';

    if (data.success) {
      state.videoUrl = data.video_url;
      document.getElementById('videoWrap').innerHTML = `<video controls autoplay src="${API}${data.video_url}"></video>`;
      document.getElementById('downloadBtn').style.display = 'inline-flex';
      toast('Video created successfully!', 'success');
    } else {
      throw new Error(data.message);
    }
  } catch(e) {
    clearInterval(interval);
    document.getElementById('progressBar').style.width = '100%';
    document.getElementById('statusDot').className = 'dot green';
    document.getElementById('statusText').textContent = 'Script & images ready — install MoviePy to render video';
    document.getElementById('videoWrap').innerHTML = `
      <div class="video-placeholder">
        <div class="big-icon">✅</div>
        <p style="color:#00d4aa;font-weight:600;">Script generated!</p>
        <p style="font-size:.78rem;margin-top:.3rem;">Run backend with MoviePy to render video</p>
      </div>`;
    toast('Install MoviePy on backend to render video', 'error');
  } finally {
    btn.disabled = false;
    icon.innerHTML = '🎬';
  }
}

function downloadVideo() {
  if (state.videoUrl) window.open(`${API}${state.videoUrl}`, '_blank');
}

createVideo = async function() {
  if (!state.script) { toast('Generate a script first!', 'error'); return; }

  const btn  = document.getElementById('videoBtn');
  const icon = document.getElementById('videoBtnIcon');
  btn.disabled = true;
  icon.innerHTML = '<span class="loader"></span>';
  state.rendering = true;
  setBusy(true);

  document.getElementById('videoProgress').style.display = 'block';
  document.getElementById('statusDot').className = 'dot orange';
  updateVideoProgress(0, 'Starting render...');
  setStep(4);

  try {
    const resp = await fetch(`${API}/create-video`, {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ script: state.script, images: state.images })
    });
    const data = await resp.json();

    if (!resp.ok || !data.success) {
      throw new Error(data.message || data.error || 'Could not start video render');
    }

    const result = data.job_id ? await pollVideoProgress(data.job_id) : data;
    updateVideoProgress(100, 'Video ready!');
    document.getElementById('statusDot').className = 'dot green';

    if (!result.success) {
      throw new Error(result.message || result.error || 'Video render failed');
    }

    state.videoUrl = result.video_url;
    document.getElementById('videoWrap').innerHTML = `<video controls autoplay src="${mediaUrl(result.video_url)}"></video>`;
    document.getElementById('downloadBtn').style.display = 'inline-flex';
    toast('Video created successfully!', 'success');
  } catch(e) {
    document.getElementById('statusDot').className = 'dot orange';
    document.getElementById('statusText').textContent = e.message || 'Video render failed';
    document.getElementById('videoWrap').innerHTML = `
      <div class="video-placeholder">
        <div class="big-icon">!</div>
        <p style="color:#ff4f6d;font-weight:600;">Video render failed</p>
        <p style="font-size:.78rem;margin-top:.3rem;">${e.message || 'Check the Flask terminal'}</p>
      </div>`;
    toast('Video render failed', 'error');
  } finally {
    state.rendering = false;
    setBusy(false);
    saveDraft();
    btn.disabled = false;
    icon.innerHTML = '🎬';
  }
};

downloadVideo = function() {
  if (state.videoUrl) window.open(mediaUrl(state.videoUrl), '_blank');
};
