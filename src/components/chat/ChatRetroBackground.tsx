interface ChatRetroBackgroundProps {
  active?: boolean;
  /** @deprecated Gunakan prop `active` untuk kontrol visibilitas Light Mode */
  isDark?: boolean;
}

/**
 * Wallpaper LiveChat Light Mode — "CAKRAWALA BARU" (Retro Colorful Abstract).
 * Komposisi layered rainbow arch portal dengan perspektif kedalaman, matahari & cakrawala
 * di dalam portal, sungai berkelok organik, bentuk abstrak di sisi kiri/kanan, gelombang
 * lavender di dasar, serta tekstur grain halus berbasis SVG/CSS yang ringan untuk mobile.
 *
 * Hanya aktif pada Light Mode. Dark Mode mempertahankan wallpaper doodle `.mj-livechat-wallpaper`.
 */
export function ChatRetroBackground({ active, isDark }: ChatRetroBackgroundProps) {
  const isVisible = active ?? (isDark === undefined ? true : !isDark);

  return (
    <div
      aria-hidden="true"
      data-testid="livechat-retro-bg"
      data-theme="light"
      data-wallpaper="cakrawala-baru"
      data-active={isVisible ? 'true' : 'false'}
      className={`lc-chat-canvas-bg lc-bg-layer pointer-events-none absolute inset-0 overflow-hidden select-none ${
        isVisible ? 'opacity-100' : 'opacity-0'
      }`}
    >
      {/* Lapisan 1: Atmosfer warna penuh & bentuk organik/starburst pengapit */}
      <svg
        viewBox="0 0 900 1200"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full absolute inset-0"
      >
        <defs>
          <linearGradient id="cb-sky-base" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FFB49F" />
            <stop offset="28%" stopColor="#FFA28D" />
            <stop offset="62%" stopColor="#FFAD42" />
            <stop offset="86%" stopColor="#E69AD8" />
            <stop offset="100%" stopColor="#E6B7F5" />
          </linearGradient>

          <radialGradient id="cb-crown-glow" cx="50%" cy="32%" r="48%">
            <stop offset="0%" stopColor="#FFD05A" stopOpacity="0.52" />
            <stop offset="55%" stopColor="#FF8C78" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#FFB49F" stopOpacity="0" />
          </radialGradient>

          <linearGradient id="cb-left-organic" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFD05A" />
            <stop offset="58%" stopColor="#FFAD42" />
            <stop offset="100%" stopColor="#FF8C78" />
          </linearGradient>

          <linearGradient id="cb-right-organic" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FF9E6D" />
            <stop offset="55%" stopColor="#FFAD42" />
            <stop offset="100%" stopColor="#F36C9C" />
          </linearGradient>

          <linearGradient id="cb-corner-left" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F36C9C" />
            <stop offset="52%" stopColor="#D94DB7" />
            <stop offset="100%" stopColor="#8150D5" />
          </linearGradient>

          <linearGradient id="cb-corner-right" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FF8C78" />
            <stop offset="48%" stopColor="#D94DB7" />
            <stop offset="100%" stopColor="#8150D5" />
          </linearGradient>
        </defs>

        <rect width="900" height="1200" fill="url(#cb-sky-base)" />
        <rect width="900" height="1200" fill="url(#cb-crown-glow)" />

        {/* Lengkungan lembut kiri atas & starburst retro */}
        <path
          d="M -60 210 C 80 140 210 220 265 360 C 315 485 220 650 110 730 L -60 760 Z"
          fill="#FFAD42"
          opacity="0.58"
        />
        <g transform="translate(86, 408)">
          <path
            d="M 0 -132 L 32 -52 L 114 -72 L 66 -2 L 128 54 L 46 58 L 36 138 L -14 70 L -94 108 L -66 28 L -134 -18 L -54 -38 L -66 -122 L -6 -66 Z"
            fill="#FFD05A"
            opacity="0.88"
          />
        </g>
        <path
          d="M -80 540 C 60 475 180 520 235 645 C 288 765 188 910 30 965 L -80 990 Z"
          fill="url(#cb-left-organic)"
          opacity="0.82"
        />

        {/* Bentuk organik hangat kanan atas & tengah */}
        <path
          d="M 960 150 C 810 130 685 240 650 385 C 618 515 690 660 805 710 L 960 740 Z"
          fill="url(#cb-right-organic)"
          opacity="0.52"
        />
        <circle cx="845" cy="495" r="145" fill="#FFD05A" opacity="0.46" />
        <path
          d="M 960 560 C 825 510 715 570 672 695 C 632 812 720 935 860 980 L 960 1005 Z"
          fill="#FF8C78"
          opacity="0.72"
        />

        {/* Gelombang pita magenta-oranye di sisi bawah kiri & kanan */}
        <path
          d="M -40 760 C 90 735 190 805 245 925 C 282 1005 320 1065 360 1120 L -40 1200 Z"
          fill="url(#cb-corner-left)"
          opacity="0.76"
        />
        <path
          d="M -40 855 C 72 840 148 912 182 1018 L -40 1140 Z"
          fill="#C77BEA"
          opacity="0.58"
        />
        <path
          d="M 940 770 C 825 745 725 815 668 940 C 630 1022 585 1075 540 1125 L 940 1200 Z"
          fill="url(#cb-corner-right)"
          opacity="0.78"
        />
        <path
          d="M 940 875 C 830 852 745 925 705 1030 L 940 1150 Z"
          fill="#E6B7F5"
          opacity="0.5"
        />
      </svg>

      {/* Lapisan 2: Portal lengkungan pelangi Cakrawala Baru (rasio terjaga di HP/tablet/desktop) */}
      <svg
        viewBox="0 0 760 1120"
        preserveAspectRatio="xMidYMax meet"
        className="w-full h-full absolute inset-0"
      >
        <defs>
          {/* Clipping interior lorong/portal arch */}
          <clipPath id="cb-portal-inner">
            <path d="M 244 1090 L 244 468 A 136 136 0 0 1 516 468 L 516 1090 Z" />
          </clipPath>

          <linearGradient id="cb-portal-sky" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FFB84D" />
            <stop offset="52%" stopColor="#FF9E52" />
            <stop offset="100%" stopColor="#FF8C78" />
          </linearGradient>

          <linearGradient id="cb-sun-disc" x1="25%" y1="0%" x2="75%" y2="100%">
            <stop offset="0%" stopColor="#D7A1F9" />
            <stop offset="48%" stopColor="#E78AE0" />
            <stop offset="78%" stopColor="#F36C9C" />
            <stop offset="100%" stopColor="#FF8C78" />
          </linearGradient>

          <linearGradient id="cb-river-base" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#D94DB7" />
            <stop offset="35%" stopColor="#F36C9C" />
            <stop offset="75%" stopColor="#E866B0" />
            <stop offset="100%" stopColor="#C77BEA" />
          </linearGradient>

          <linearGradient id="cb-ribbon-warm" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFD05A" />
            <stop offset="55%" stopColor="#FFAD42" />
            <stop offset="100%" stopColor="#FF8C78" />
          </linearGradient>

          <linearGradient id="cb-ribbon-lilac" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#C77BEA" />
            <stop offset="55%" stopColor="#D94DB7" />
            <stop offset="100%" stopColor="#F36C9C" />
          </linearGradient>
        </defs>

        {/* Pita lengkungan pelangi konsentris (luar → dalam) membentuk lorong/portal */}
        <g strokeLinejoin="round">
          {/* 1. Golden Yellow halo terluar */}
          <path d="M 60 1105 L 60 468 A 320 320 0 0 1 700 468 L 700 1105 Z" fill="#FFB946" />
          {/* 2. Warm Orange */}
          <path d="M 94 1105 L 94 468 A 286 286 0 0 1 666 468 L 666 1105 Z" fill="#FF9042" />
          {/* 3. Coral */}
          <path d="M 128 1105 L 128 468 A 252 252 0 0 1 632 468 L 632 1105 Z" fill="#F46E66" />
          {/* 4. Rose Pink */}
          <path d="M 158 1105 L 158 468 A 222 222 0 0 1 602 468 L 602 1105 Z" fill="#F36C9C" />
          {/* 5. Magenta */}
          <path d="M 186 1105 L 186 468 A 194 194 0 0 1 574 468 L 574 1105 Z" fill="#D94DB7" />
          {/* 6. Lilac */}
          <path d="M 214 1105 L 214 468 A 166 166 0 0 1 546 468 L 546 1105 Z" fill="#C77BEA" />
          {/* 7. Purple bingkai dalam portal */}
          <path d="M 244 1105 L 244 468 A 136 136 0 0 1 516 468 L 516 1105 Z" fill="#8150D5" />
        </g>

        {/* Isi dalam portal: langit emas, matahari pastel lilac-pink, bukit tipis, sungai berkelok */}
        <g clipPath="url(#cb-portal-inner)">
          {/* Langit dalam portal */}
          <rect x="240" y="320" width="280" height="330" fill="url(#cb-portal-sky)" />

          {/* Lingkaran matahari besar di tengah cakrawala */}
          <circle cx="380" cy="548" r="102" fill="url(#cb-sun-disc)" />

          {/* Siluet perbukitan rendah mengapit matahari */}
          <path
            d="M 235 612 C 272 572 308 574 345 604 L 345 645 L 235 645 Z"
            fill="#FFAD42"
            opacity="0.72"
          />
          <path
            d="M 412 606 C 450 568 488 574 526 610 L 526 645 L 412 645 Z"
            fill="#F58D4C"
            opacity="0.68"
          />
          <path
            d="M 235 628 C 290 612 345 626 392 618 C 440 610 486 620 526 628 L 526 650 L 235 650 Z"
            fill="#FF8C78"
            opacity="0.65"
          />

          {/* Lembah & sungai perspektif berkelok (S-curve) melebar ke depan */}
          <rect x="240" y="626" width="280" height="474" fill="url(#cb-river-base)" />

          {/* Pita langit/lavender jauh di bawah cakrawala */}
          <path
            d="M 244 628 L 516 628 L 516 654 C 460 638 415 642 365 652 C 320 660 280 652 244 644 Z"
            fill="#8150D5"
            opacity="0.45"
          />

          {/* Aliran sungai berkelok ke-1 (terjauh — emas/oranye) */}
          <path
            d="M 355 628 C 392 644 432 652 440 676 C 448 702 325 718 308 750 C 292 782 418 796 426 838 C 434 880 288 914 274 968 C 260 1020 356 1054 398 1100 L 244 1100 L 244 628 Z"
            fill="#FFAD42"
            opacity="0.42"
          />

          {/* Pita emas cerah berkelok utama */}
          <path
            d="M 366 628 C 414 640 468 656 462 688 C 456 720 330 726 322 764 C 314 802 448 814 454 866 C 460 918 320 946 312 1006 C 306 1052 368 1076 410 1100 L 458 1100 C 405 1068 362 1044 370 1004 C 380 956 508 926 504 862 C 500 802 368 788 374 758 C 380 726 494 714 494 676 C 494 646 446 634 404 628 Z"
            fill="url(#cb-ribbon-warm)"
          />

          {/* Pita coral-pink lembut menyusup sejajar */}
          <path
            d="M 340 638 C 306 664 388 686 382 718 C 376 750 264 762 260 806 C 256 850 388 866 392 920 C 396 974 268 1002 256 1064 L 256 1100 L 320 1100 C 330 1044 452 1008 446 930 C 440 860 318 842 320 804 C 322 768 426 752 432 716 C 438 682 356 662 372 642 Z"
            fill="#F36C9C"
            opacity="0.92"
          />

          {/* Pita kuning aksen tipis untuk kilau perspektif */}
          <path
            d="M 384 630 C 426 644 470 658 468 684 C 466 710 344 720 340 752 C 336 784 466 802 470 848 C 474 894 342 930 338 988 C 334 1038 394 1068 442 1100 L 464 1100 C 414 1064 368 1036 372 990 C 376 938 502 904 498 846 C 494 794 364 776 368 748 C 372 722 486 712 488 680 C 490 652 442 638 400 628 Z"
            fill="#FFD05A"
            opacity="0.82"
          />

          {/* Pita lilac-magenta bawah kiri/kanan memperdalam lorong */}
          <path
            d="M 244 790 C 296 798 332 824 330 858 C 328 892 276 916 244 934 Z"
            fill="url(#cb-ribbon-lilac)"
            opacity="0.88"
          />
          <path
            d="M 516 838 C 468 852 426 882 428 920 C 430 958 476 984 516 1004 Z"
            fill="#D94DB7"
            opacity="0.78"
          />
          <path
            d="M 244 962 C 306 968 358 1004 374 1054 C 384 1084 398 1094 416 1100 L 244 1100 Z"
            fill="#E6B7F5"
            opacity="0.74"
          />
          <path
            d="M 516 972 C 472 990 442 1028 430 1072 L 424 1100 L 516 1100 Z"
            fill="#C77BEA"
            opacity="0.84"
          />

          {/* Bayangan tipis sisi dalam dinding portal agar terasa seperti lorong 3D */}
          <rect x="244" y="468" width="12" height="632" fill="#5D32AD" opacity="0.24" />
          <rect x="504" y="468" width="12" height="632" fill="#5D32AD" opacity="0.24" />
        </g>

        {/* Highlight lengkungan tipis pada bibir portal ungu */}
        <path
          d="M 244 1080 L 244 468 A 136 136 0 0 1 516 468 L 516 1080"
          fill="none"
          stroke="#FFFFFF"
          strokeOpacity="0.16"
          strokeWidth="2.5"
        />
      </svg>

      {/* Lapisan 3: Gelombang lavender lembut di dasar memeluk portal & kolom ketik */}
      <svg
        viewBox="0 0 1200 180"
        preserveAspectRatio="none"
        className="w-full h-[15%] min-h-[76px] max-h-[140px] absolute bottom-0 inset-x-0"
      >
        <path
          d="M 0 68 C 160 126 320 144 490 122 C 660 100 840 124 1030 96 C 1100 86 1155 70 1200 56 L 1200 180 L 0 180 Z"
          fill="#E6B7F5"
        />
        <path
          d="M 0 106 C 190 142 380 156 590 132 C 810 108 1010 136 1200 94 L 1200 180 L 0 180 Z"
          fill="#D79FF0"
          opacity="0.58"
        />
      </svg>

      {/* Lapisan 4: Tekstur grain/noise halus (tile statis GPU-cached, ringan di Android) */}
      <div className="lc-cakrawala-grain absolute inset-0" />
    </div>
  );
}
