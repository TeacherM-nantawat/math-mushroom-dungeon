import './styles/dungeon-theme.css';
import Swal from 'sweetalert2';
import { supabase } from './lib/supabaseClient.js';
import { initGlobalCustomSelects } from './lib/customSelect.js';
import { initPwaInstall } from './lib/pwaInstall.js';
import { getCurrentProfile, logoutUser } from './services/authService.js';
import { renderLoginView, promptTwoFactorPinModal } from './components/loginView.js';
import { renderAdminShell } from './components/adminShell.js';
import { renderStudentShell } from './components/studentShell.js';

const rootEl = document.getElementById('app-root');

function spawnMushroomSpores() {
  const layer = document.getElementById('spore-layer');
  if (!layer || layer.children.length > 0) return;
  const colors = ['#2dd4bf', '#8b5cf6', '#f59e0b', '#10b981'];
  for (let i = 0; i < 24; i++) {
    const dot = document.createElement('div');
    dot.className = 'spore-particle';
    const size = 3 + Math.random() * 5;
    dot.style.width = `${size}px`;
    dot.style.height = `${size}px`;
    dot.style.left = `${Math.random() * 100}vw`;
    dot.style.backgroundColor = colors[i % colors.length];
    dot.style.animationDuration = `${9 + Math.random() * 12}s`;
    dot.style.animationDelay = `${Math.random() * 8}s`;
    layer.appendChild(dot);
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
  spawnMushroomSpores();
  initGlobalCustomSelects();
  initPwaInstall();
  const { data } = await supabase.auth.getSession();
  if (data.session?.user) {
    await handleUserAuthenticated(data.session.user);
  } else {
    showLogin();
  }
}

bootstrap();