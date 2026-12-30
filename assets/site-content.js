// Tawel Style — editable marketing copy, loaded from Supabase.
// Elements tagged data-content-key="some.key" get their text swapped in by
// applySiteContent() when a value exists; otherwise the HTML's own copy
// (already sitting inside the element) stands as the default.
let SITE_CONTENT = {};

async function loadSiteContent() {
  if (!supabaseClient) {
    console.warn('Supabase not configured — see assets/supabase-client.js');
    return SITE_CONTENT;
  }
  const early = await EARLY.content;
  const { data, error } = early ? { data: early } : await supabaseClient.from('site_content').select('key, value');

  if (error) {
    console.error('Failed to load site content:', error.message);
    return SITE_CONTENT;
  }

  SITE_CONTENT = Object.fromEntries((data || []).map((row) => [row.key, row.value]));
  return SITE_CONTENT;
}

function applySiteContent() {
  document.querySelectorAll('[data-content-key]').forEach((el) => {
    const key = el.getAttribute('data-content-key');
    const value = SITE_CONTENT[key];
    // Photos carry their default in data-fallback instead of src, so the
    // browser never downloads a default that is about to be replaced.
    if (el.tagName === 'IMG') {
      const src = value || el.getAttribute('data-fallback');
      if (src) setPicture(el, src);
      return;
    }
    if (!value) return;
    el.textContent = value;
    if (el.tagName === 'A' && el.getAttribute('href')?.startsWith('mailto:')) {
      el.setAttribute('href', `mailto:${value}`);
    }
  });
}

// Public pages call this first, before rendering anything else — if it
// returns true they should call renderLockScreen() and skip their normal
// render path. admin.html never calls this, so the owner can always get in
// to flip the lock back off.
// A local preview (localhost) is never locked, so the site can be worked on
// while it's closed to the public; add ?lock to see the locked page there.
async function isSiteLocked() {
  await loadSiteContent();
  if (['localhost', '127.0.0.1'].includes(location.hostname)) {
    return new URLSearchParams(location.search).has('lock');
  }
  const locked = SITE_CONTENT['site.locked'] === 'true';
  // Someone logged in to the admin in this browser sees the site as it will
  // open, with a reminder that visitors don't. ?lock shows them the locked page.
  const { data } = locked && supabaseClient ? await supabaseClient.auth.getSession() : {};
  if (!data?.session || new URLSearchParams(location.search).has('lock')) return locked;
  showPreviewBar();
  return false;
}

function showPreviewBar() {
  document.body.insertAdjacentHTML('beforeend', `
    <aside class="preview-bar" aria-label="Preview">
      <p>Preview. Visitors see the locked page.</p>
      <a href="admin.html">Admin</a>
    </aside>`);
}

// Email capture for the locked page: inserts into the guest_list table
// (public insert only — see supabase/schema.sql), then swaps to a thank-you.
function createGuestListForm(label) {
  const form = document.createElement('form');
  form.noValidate = true;
  form.innerHTML = `
    <div class="lock-form">
      <label class="field"><span>Email</span><input type="email" required autocomplete="email" /></label>
      <button type="submit" class="btn caps !px-6"></button>
    </div>
    <p class="text-[14px] text-bordeaux min-h-[3.4em] pt-3" role="status"></p>`;
  const input = form.querySelector('input');
  const submit = form.querySelector('button');
  const message = form.querySelector('[role="status"]');
  submit.textContent = label;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = input.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      message.textContent = 'Please enter a valid email address.';
      input.focus();
      return;
    }

    submit.disabled = true;
    message.textContent = '';
    const { error } = await supabaseClient.from('guest_list').insert({ email });

    if (error) {
      submit.disabled = false;
      message.textContent = error.message.includes('duplicate')
        ? "You're already on the list."
        : 'Something went wrong. Please try again.';
      return;
    }

    form.querySelector('.lock-form').remove();
    message.className = 'display display-md text-bordeaux';
    message.textContent = "You're on the list. We'll be in touch.";
  });

  return form;
}

// How often the locked-page photo rotates when lock.photos_alternate is
// 'true' — a fresh page load always shows the photo for "now" (the index
// is derived straight from the clock, not stored anywhere), and a page
// left open gets nudged onto the next one shortly after each boundary.
const LOCK_PHOTO_ROTATE_MS = 30 * 60 * 1000;

function lockPhotoIndexNow(count) {
  return Math.floor(Date.now() / LOCK_PHOTO_ROTATE_MS) % count;
}

async function loadLockPhotoGallery() {
  if (!supabaseClient) return [];
  const { data, error } = await supabaseClient.from('lock_photos').select('image').order('created_at', { ascending: true });
  if (error) return [];
  return (data || []).map((row) => row.image).filter(Boolean);
}

async function renderLockScreen() {
  const alternate = SITE_CONTENT['lock.photos_alternate'] === 'true';
  const uploaded = await loadLockPhotoGallery();
  const fallback = SITE_CONTENT['images.lock_photo'] || 'assets/img/lock/model.png';
  const gallery = uploaded.length ? uploaded : [fallback];

  // Each photo stands on one of the house colours; the colour moves on with
  // the photo.
  const grounds = ['var(--gold)', 'var(--emerald)', 'var(--bordeaux)'];
  let activeIndex = alternate ? lockPhotoIndexNow(gallery.length) : 0;

  document.title = 'Tawel Style';
  document.querySelectorAll('body > :not(#loader)').forEach((el) => el.remove());
  document.body.insertAdjacentHTML('afterbegin', `
    <main class="lock">
      <div class="lock-photo"><img alt="" /></div>
      <div class="lock-copy">
        <h1><img class="wordmark ink-write" style="width:min(100%, 560px)" alt="Tawel Style" /></h1>
        <img class="block h-auto mt-4 ml-[2%]" style="width:min(52%, 270px)" data-tagline alt="To all we ever love" />
        <p class="display display-md max-w-[16em] mt-14" data-eyebrow></p>
        <p class="soft mt-5 mb-9" data-sub></p>
        <a class="link caps w-fit mt-4" href="https://www.instagram.com/tawelstyle" target="_blank" rel="noopener noreferrer">Instagram</a>
      </div>
    </main>`);

  const find = (selector) => document.querySelector(`.lock ${selector}`);
  find('.wordmark').src = SITE_CONTENT['images.lock_logo'] || 'assets/img/lock/wordmark-maroon.png';
  find('[data-tagline]').src = SITE_CONTENT['images.lock_tagline'] || 'assets/img/lock/tagline-maroon.png';
  find('[data-eyebrow]').textContent = SITE_CONTENT['lock.eyebrow'] || 'Somethings are worth discovering before they are announced';
  find('[data-sub]').textContent = SITE_CONTENT['lock.subheading'] || "Preparing for it's first chapter";
  find('[data-sub]').after(createGuestListForm(SITE_CONTENT['lock.cta'] || 'Join the guest list'));

  const panel = find('.lock-photo');
  const photo = panel.querySelector('img');
  photo.sizes = '(min-width: 900px) 50vw, 100vw';
  const showPhoto = () => {
    setPicture(photo, gallery[activeIndex]);
    panel.style.backgroundColor = grounds[activeIndex % grounds.length];
  };
  showPhoto();

  // Only worth polling for a boundary crossing if there's actually more
  // than one photo to rotate through and alternating is turned on.
  if (alternate && gallery.length > 1) {
    setInterval(() => {
      const nextIndex = lockPhotoIndexNow(gallery.length);
      if (nextIndex === activeIndex) return;
      activeIndex = nextIndex;
      photo.style.opacity = '0';
      setTimeout(() => {
        showPhoto();
        photo.style.opacity = '1';
      }, 700);
    }, 60 * 1000);
  }
}

// THE VAULT's photos, in the order the owner added them.
async function loadVaultPhotos() {
  if (!supabaseClient) return [];
  const { data, error } = await supabaseClient.from('vault_images').select('name, image').order('created_at', { ascending: true });
  return error ? [] : (data || []);
}
