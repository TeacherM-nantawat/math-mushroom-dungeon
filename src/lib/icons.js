import { createIcons, icons } from 'lucide';

export function refreshIcons() {
  createIcons({ icons });
}

export function iconHtml(name, size = 16, extraClass = '') {
  return `<i data-lucide="${name}" style="width:${size}px;height:${size}px;display:inline-block;vertical-align:middle;" class="${extraClass}"></i>`;
}

// ภาพ SVG ส่วนบนของซุ้มประตูเห็ดแดง: หมวกเห็ด, ป้ายไม้, โคมไฟ, และธง π ซ้าย-ขวา
export function getMushroomArchwaySvg() {
  return `
  <svg class="mushroom-cap-svg" viewBox="0 0 640 245" fill="none" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <radialGradient id="redCapGrad" cx="50%" cy="32%" r="65%">
        <stop offset="0%" stop-color="#ef4444" />
        <stop offset="55%" stop-color="#dc2626" />
        <stop offset="100%" stop-color="#7f1d1d" />
      </radialGradient>
      <linearGradient id="woodSignGrad" x1="0" y1="70" x2="0" y2="160" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#78350f" />
        <stop offset="50%" stop-color="#5c280b" />
        <stop offset="100%" stop-color="#3f1a06" />
      </linearGradient>
      <linearGradient id="goldTrimGrad" x1="0" y1="0" x2="640" y2="0" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#d97706" />
        <stop offset="50%" stop-color="#fde047" />
        <stop offset="100%" stop-color="#d97706" />
      </linearGradient>
      <radialGradient id="lanternGlow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#fef08a" stop-opacity="0.95" />
        <stop offset="50%" stop-color="#f59e0b" stop-opacity="0.45" />
        <stop offset="100%" stop-color="#f59e0b" stop-opacity="0" />
      </radialGradient>
      <linearGradient id="blueBannerGrad" x1="0" y1="145" x2="0" y2="245" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#1e3a8a" />
        <stop offset="100%" stop-color="#172554" />
      </linearGradient>
      <linearGradient id="gillCreamGrad" x1="0" y1="110" x2="0" y2="175" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#fed7aa" />
        <stop offset="100%" stop-color="#fef3c7" />
      </linearGradient>
    </defs>

    <!-- 1. ใต้หมวกเห็ด (ครีบเห็ดสีครีมอุ่น) -->
    <path d="M95 148 C150 182 490 182 545 148 L510 120 L130 120 Z" fill="url(#gillCreamGrad)" stroke="#7c2d12" stroke-width="2.5"/>

    <!-- 2. หมวกเห็ดแดงใหญ่ + จุดขาว -->
    <path d="M52 136 C56 32 185 8 320 8 C455 8 584 32 588 136 C515 162 420 156 320 156 C220 156 125 162 52 136 Z"
          fill="url(#redCapGrad)" stroke="#450a0a" stroke-width="3.5" />
    <path d="M56 136 C125 160 220 154 320 154 C420 154 515 160 584 136" stroke="#fca5a5" stroke-opacity="0.6" stroke-width="3" fill="none"/>

    <!-- จุดขาวบนหมวกเห็ด -->
    <ellipse cx="135" cy="72" rx="22" ry="16" transform="rotate(-18 135 72)" fill="#fffbeb" fill-opacity="0.92"/>
    <ellipse cx="215" cy="36" rx="26" ry="15" transform="rotate(-8 215 36)" fill="#fffbeb" fill-opacity="0.94"/>
    <ellipse cx="320" cy="24" rx="22" ry="12" fill="#fffbeb" fill-opacity="0.95"/>
    <ellipse cx="425" cy="38" rx="25" ry="15" transform="rotate(9 425 38)" fill="#fffbeb" fill-opacity="0.94"/>
    <ellipse cx="505" cy="74" rx="22" ry="16" transform="rotate(18 505 74)" fill="#fffbeb" fill-opacity="0.92"/>
    <circle cx="88" cy="108" r="10" fill="#fffbeb" fill-opacity="0.88"/>
    <circle cx="552" cy="108" r="10" fill="#fffbeb" fill-opacity="0.88"/>

    <!-- 3. ธงน้ำเงินขลิบทองสัญลักษณ์ π ด้านซ้ายและขวา -->
    <line x1="36" y1="154" x2="112" y2="146" stroke="#92400e" stroke-width="6" stroke-linecap="round"/>
    <circle cx="36" cy="154" r="5" fill="#fbbf24" stroke="#78350f" stroke-width="1.5"/>
    <path d="M44 156 L104 150 L104 238 L74 224 L44 238 Z" fill="url(#blueBannerGrad)" stroke="#f59e0b" stroke-width="2.5"/>
    <text x="74" y="203" text-anchor="middle" fill="#fde047" font-family="Cinzel, serif" font-size="34" font-weight="bold">π</text>

    <line x1="528" y1="146" x2="604" y2="154" stroke="#92400e" stroke-width="6" stroke-linecap="round"/>
    <circle cx="604" cy="154" r="5" fill="#fbbf24" stroke="#78350f" stroke-width="1.5"/>
    <path d="M536 150 L596 156 L596 238 L566 224 L536 238 Z" fill="url(#blueBannerGrad)" stroke="#f59e0b" stroke-width="2.5"/>
    <text x="566" y="203" text-anchor="middle" fill="#fde047" font-family="Cinzel, serif" font-size="34" font-weight="bold">π</text>

    <!-- 4. โคมไฟตะเกียงสว่างซ้าย-ขวา -->
    <circle cx="132" cy="186" r="38" fill="url(#lanternGlow)"/>
    <line x1="132" y1="148" x2="132" y2="164" stroke="#1e293b" stroke-width="3"/>
    <path d="M122 164 L142 164 L146 172 L118 172 Z" fill="#1e293b"/>
    <rect x="121" y="172" width="22" height="24" rx="4" fill="#fef08a" stroke="#451a03" stroke-width="2.5"/>
    <ellipse cx="132" cy="184" rx="5" ry="7" fill="#ffffff"/>
    <path d="M119 196 L145 196 L138 203 L126 203 Z" fill="#1e293b"/>

    <circle cx="508" cy="186" r="38" fill="url(#lanternGlow)"/>
    <line x1="508" y1="148" x2="508" y2="164" stroke="#1e293b" stroke-width="3"/>
    <path d="M498 164 L518 164 L522 172 L494 172 Z" fill="#1e293b"/>
    <rect x="497" y="172" width="22" height="24" rx="4" fill="#fef08a" stroke="#451a03" stroke-width="2.5"/>
    <ellipse cx="508" cy="184" rx="5" ry="7" fill="#ffffff"/>
    <path d="M495 196 L521 196 L514 203 L502 203 Z" fill="#1e293b"/>

    <!-- 5. ป้ายไม้หัวซุ้มประตู (ข้อความคมชัด 100%) -->
    <path d="M115 76 C220 56 420 56 525 76 L536 144 C420 128 220 128 104 144 Z"
          fill="url(#woodSignGrad)" stroke="url(#goldTrimGrad)" stroke-width="3.5"/>
    <polygon points="122,82 128,88 122,94 116,88" fill="#fde047"/>
    <polygon points="518,82 524,88 518,94 512,88" fill="#fde047"/>
    <polygon points="320,58 326,64 320,70 314,64" fill="#fde047"/>

    <text x="320" y="102" text-anchor="middle" fill="#fef3c7" font-family="Prompt, sans-serif" font-size="22" font-weight="700" stroke="#291002" stroke-width="0.6">
      ยินดีต้อนรับเข้าสู่ห้องเรียนคณิตศาสตร์
    </text>
    <text x="320" y="124" text-anchor="middle" fill="#fcd34d" font-family="Cinzel, serif" font-size="11.5" font-weight="700" letter-spacing="1.4">
      WELCOME TO THE MATHEMATICS CLASSROOM.
    </text>
  </svg>
  `;
}

// ภาพ SVG ส่วนฐานบันไดหิน คริสตัล เห็ดจิ๋ว หนังสือเวทมนตร์ และป้ายกราฟคณิตศาสตร์
export function getMushroomStepsSvg() {
  return `
  <svg class="mushroom-steps-svg" viewBox="0 0 640 125" fill="none" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="crystalGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#a5f3fc"/>
        <stop offset="55%" stop-color="#38bdf8"/>
        <stop offset="100%" stop-color="#7c3aed"/>
      </linearGradient>
    </defs>

    <!-- ขั้นบันไดหินตรงกลาง -->
    <rect x="115" y="12" width="410" height="22" rx="4" fill="#94a3b8" stroke="#475569" stroke-width="2"/>
    <rect x="92" y="34" width="456" height="24" rx="4" fill="#cbd5e1" stroke="#475569" stroke-width="2"/>
    <rect x="70" y="58" width="500" height="28" rx="5" fill="#e2e8f0" stroke="#475569" stroke-width="2"/>
    <polygon points="145,12 495,12 525,86 115,86" fill="#fde047" fill-opacity="0.22"/>

    <!-- คริสตัลสีฟ้า-ม่วง ด้านซ้าย -->
    <polygon points="94,76 106,22 118,76" fill="url(#crystalGrad)" stroke="#e0f2fe" stroke-width="1.2"/>
    <polygon points="110,78 124,36 134,78" fill="url(#crystalGrad)" stroke="#e0f2fe" stroke-width="1.2"/>
    <polygon points="80,78 90,44 100,78" fill="#6366f1" stroke="#c7d2fe" stroke-width="1"/>

    <!-- กองหนังสือคณิตศาสตร์ด้านซ้ายล่าง -->
    <rect x="28" y="88" width="66" height="14" rx="3" fill="#7c2d12" stroke="#431407" stroke-width="1.5"/>
    <rect x="34" y="74" width="56" height="14" rx="3" fill="#1e3a8a" stroke="#172554" stroke-width="1.5"/>
    <rect x="42" y="60" width="42" height="14" rx="3" fill="#b45309" stroke="#78350f" stroke-width="1.5"/>
    <polygon points="63,63 69,71 57,71" fill="#fde047"/>

    <!-- เห็ดจิ๋วซ้าย -->
    <rect x="26" y="52" width="12" height="22" rx="3" fill="#fef3c7"/>
    <path d="M10 55 C12 34 52 34 54 55 Z" fill="#dc2626" stroke="#7f1d1d" stroke-width="1.5"/>
    <circle cx="24" cy="46" r="3.5" fill="#fff"/>
    <circle cx="40" cy="44" r="3" fill="#fff"/>

    <!-- คริสตัลสีฟ้า-ม่วง ด้านขวา -->
    <polygon points="518,76 530,24 542,76" fill="url(#crystalGrad)" stroke="#e0f2fe" stroke-width="1.2"/>
    <polygon points="502,78 514,40 524,78" fill="#6366f1" stroke="#c7d2fe" stroke-width="1"/>

    <!-- ป้ายไม้กราฟคณิตศาสตร์และรูปกรวย ด้านขวา -->
    <rect x="572" y="68" width="10" height="42" fill="#5c280b"/>
    <g transform="rotate(4 575 45)">
      <rect x="536" y="18" width="82" height="56" rx="5" fill="#78350f" stroke="#451a03" stroke-width="2"/>
      <line x1="546" y1="54" x2="576" y2="54" stroke="#fef3c7" stroke-width="1.5"/>
      <line x1="561" y1="28" x2="561" y2="64" stroke="#fef3c7" stroke-width="1.5"/>
      <path d="M548 34 Q561 62 574 32" stroke="#fde047" stroke-width="1.8" fill="none"/>
      <polygon points="596,30 584,60 608,60" stroke="#fef3c7" stroke-width="1.5" fill="none"/>
      <ellipse cx="596" cy="60" rx="12" ry="4" stroke="#fef3c7" stroke-width="1.3" fill="none"/>
    </g>

    <!-- เห็ดจิ๋วขวา -->
    <rect x="540" y="88" width="10" height="18" rx="3" fill="#fef3c7"/>
    <path d="M528 90 C530 74 560 74 562 90 Z" fill="#dc2626" stroke="#7f1d1d" stroke-width="1.5"/>
    <circle cx="540" cy="83" r="3" fill="#fff"/>
    <circle cx="551" cy="84" r="2.2" fill="#fff"/>
  </svg>
  `;
}