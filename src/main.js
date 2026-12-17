import './styles/modular/tokens.css';
import './styles/modular/base.css';
import './styles/modular/login-portal.css';
import './styles/modular/student-app.css';
import './styles/modular/admin-app.css';
import './styles/modular/tcg-arena.css';
import Swal from 'sweetalert2';
import { supabase } from './lib/supabaseClient.js';
import { initGlobalCustomSelects } from './lib/customSelect.js';
import { initPwaInstall } from './lib/pwaInstall.js';
import { initGlobalSfxClickFeedback } from './lib/soundFx.js';
import { getCurrentProfile, logoutUser } from './services/authService.js';
import { renderLoginView, promptTwoFactorPinModal } from './components/loginView.js';
import { renderAdminShell } from './components/adminShell.js';
import { renderStudentShell } from './components/studentShell.js';

const rootEl = document.getElementById('app-root');

let currentAmbientMode = null;

export function setAmbientWorldMode(mode = 'real') {
  const layer = document.getElementById('spore-layer');
  if (!layer) return;
  if (currentAmbientMode === mode && layer.children.length > 0) return;
  currentAmbientMode = mode;
  layer.innerHTML = '';

  if (mode === 'mathworld') {
    const glyphs = ['π', '∞', '∑', '∫', '√', 'Δ', '✦', '◈'];
    const colors = ['#38bdf8', '#c084fc', '#fcd34d', '#2dd4bf'];
    for (let i = 0; i < 22; i++) {
      const el = document.createElement('div');
      const isGlyph = i % 2 === 0;
      el.className = isGlyph ? 'mw-rune-particle font-display' : 'mw-shard-particle';
      const clr = colors[i % colors.length];
      el.style.left = `${Math.random() * 96}vw`;
      el.style.color = clr;
      el.style.animationDuration = `${6 + Math.random() * 8}s`;
      el.style.animationDelay = `${Math.random() * 6}s`;
      if (isGlyph) {
        el.textContent = glyphs[i % glyphs.length];
        el.style.fontSize = `${13 + Math.random() * 12}px`;
      } else {
        const size = 4 + Math.random() * 6;
        el.style.width = `${size}px`;
        el.style.height = `${size}px`;
        el.style.backgroundColor = clr;
      }
      layer.appendChild(el);
    }
    return;
  }

  // โซนโลกจริง: ละอองสปอร์ป่าเห็ดเรืองแสง + หิ่งห้อยแสงอุ่น + สัญลักษณ์เศรษฐกิจนุ่มนวล
  const realSymbols = ['MTB', '%', 'π', '∑'];
  const colors = ['#2dd4bf', '#10b981', '#fcd34d', '#38bdf8', '#a78bfa'];
  for (let i = 0; i < 28; i++) {
    const clr = colors[i % colors.length];
    if (i % 6 === 0) {
      const sym = document.createElement('div');
      sym.className = 'real-float-glyph font-num';
      sym.textContent = realSymbols[Math.floor(i / 6) % realSymbols.length];
      sym.style.left = `${6 + Math.random() * 88}vw`;
      sym.style.color = clr;
      sym.style.animationDuration = `${13 + Math.random() * 10}s`;
      sym.style.animationDelay = `${Math.random() * 8}s`;
      layer.appendChild(sym);
    } else if (i % 4 === 1) {
      const firefly = document.createElement('div');
      firefly.className = 'spore-firefly';
      const size = 8 + Math.random() * 9;
      firefly.style.width = `${size}px`;
      firefly.style.height = `${size}px`;
      firefly.style.left = `${Math.random() * 96}vw`;
      firefly.style.color = clr;
      firefly.style.backgroundColor = clr;
      firefly.style.animationDuration = `${14 + Math.random() * 12}s`;
      firefly.style.animationDelay = `${Math.random() * 9}s`;
      layer.appendChild(firefly);
    } else {
      const dot = document.createElement('div');
      dot.className = 'spore-particle';
      const size = 3 + Math.random() * 5;
      dot.style.width = `${size}px`;
      dot.style.height = `${size}px`;
      dot.style.left = `${Math.random() * 100}vw`;
      dot.style.backgroundColor = clr;
      dot.style.animationDuration = `${10 + Math.random() * 12}s`;
      dot.style.animationDelay = `${Math.random() * 8}s`;
      layer.appendChild(dot);
    }
  }
}

async function handleUserAuthenticated(authUser) {
  const loader = document.getElementById('global-loader');
  loader.style.display = 'flex';
  try {
    const profile = await getCurrentProfile(authUser.id);
    loader.style.display = 'none';

    if (profile.status === 'suspended') {
      await logoutUser();
      await Swal.fire({ icon: 'error', title: 'บัญชีถูกระงับ', text: 'กรุณาติดต่อครูผู้สอน' });
      return showLogin();
    }

    const pinPassed = await promptTwoFactorPinModal(profile);
    if (!pinPassed) {
      await logoutUser();
      return showLogin();
    }

    if (profile.role === 'admin') {
      renderAdminShell(rootEl, profile, showLogin);
    } else {
      await renderStudentShell(rootEl, profile, showLogin);
    }
  } catch (err) {
    loader.style.display = 'none';
    await logoutUser();
    Swal.fire({ icon: 'error', title: 'ไม่สามารถโหลดโปรไฟล์ได้', text: err.message });
    showLogin();
  }
}

function showLogin() {
  renderLoginView(rootEl, handleUserAuthenticated);
}

async function bootstrap() {
  setAmbientWorldMode('real');
  initGlobalCustomSelects();
  initPwaInstall();
  initGlobalSfxClickFeedback();
  const { data } = await supabase.auth.getSession();
  if (data.session?.user) {
    await handleUserAuthenticated(data.session.user);
  } else {
    showLogin();
  }
}

bootstrap();