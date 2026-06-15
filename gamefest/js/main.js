/* ============================================================
   대전 게임문화 페스티벌 — 헤더 / 공통 UI 동작
   · 게임 히어로 높이(--hero-h)를 헤더 아래로 정확히 채움
   · 햄버거 → 드로어, 검색 토글, 언어 토글
   ============================================================ */
(function () {
  const root = document.documentElement;
  const header = document.querySelector(".site-header");

  // ── 게임 화면을 '헤더 제외 전체 높이'로 맞춤 ──
  function setHeroHeight() {
    if (!header) return;
    const bottom = header.getBoundingClientRect().bottom;
    const h = Math.max(380, window.innerHeight - bottom);
    root.style.setProperty("--hero-h", h + "px");
  }
  setHeroHeight();
  window.addEventListener("resize", setHeroHeight);
  window.addEventListener("load", setHeroHeight);

  // ── 헤더 드롭다운 ──
  // 메뉴와 드롭다운 사이를 빠르게 이동할 때 바로 닫히지 않도록 짧은 지연을 둡니다.
  document.querySelectorAll(".nav-item").forEach((item) => {
    const submenu = item.querySelector(".nav-submenu");
    if (!submenu) return;
    let closeTimer = null;

    function openSubmenu() {
      window.clearTimeout(closeTimer);
      item.classList.add("is-open");
    }

    function delayCloseSubmenu() {
      window.clearTimeout(closeTimer);
      closeTimer = window.setTimeout(() => item.classList.remove("is-open"), 220);
    }

    item.addEventListener("mouseenter", openSubmenu);
    item.addEventListener("mouseleave", delayCloseSubmenu);
    item.addEventListener("pointerenter", openSubmenu);
    item.addEventListener("pointerleave", delayCloseSubmenu);
    item.addEventListener("focusin", openSubmenu);
    item.addEventListener("focusout", delayCloseSubmenu);
  });

  // ── 모바일 드로어 ──
  const drawer = document.getElementById("drawer");
  document.querySelectorAll("[data-menu-open]").forEach((b) =>
    b.addEventListener("click", () => drawer && drawer.classList.add("is-open"))
  );
  document.querySelectorAll("[data-menu-close]").forEach((b) =>
    b.addEventListener("click", () => drawer && drawer.classList.remove("is-open"))
  );
  if (drawer) {
    drawer.addEventListener("click", (e) => {
      if (e.target === drawer) drawer.classList.remove("is-open");
    });
    drawer.querySelectorAll("a").forEach((a) =>
      a.addEventListener("click", () => drawer.classList.remove("is-open"))
    );
  }

  // ── 검색 토글 ──
  const searchBtn = document.getElementById("searchToggle");
  const searchBar = document.getElementById("searchBar");
  const searchInput = searchBar && searchBar.querySelector("input");

  function openSearch() {
    if (!searchBar) return;
    searchBar.classList.add("is-open");
    searchBtn && searchBtn.setAttribute("aria-expanded", "true");
    searchInput && searchInput.focus();
  }
  function closeSearch() {
    if (!searchBar) return;
    searchBar.classList.remove("is-open");
    searchBtn && searchBtn.setAttribute("aria-expanded", "false");
  }
  if (searchBtn && searchBar) {
    searchBtn.addEventListener("click", () =>
      searchBar.classList.contains("is-open") ? closeSearch() : openSearch()
    );
  }

  // ── 언어 토글(외관 전환 — 실제 번역은 추후) ──
  const langBtn = document.getElementById("langToggle");
  if (langBtn) {
    langBtn.addEventListener("click", () => {
      const next = root.getAttribute("lang") === "en" ? "ko" : "en";
      root.setAttribute("lang", next);
      langBtn.setAttribute(
        "title",
        next === "en" ? "Korean / English" : "한국어 / English"
      );
    });
  }

  // ── ESC 로 오버레이 닫기 ──
  window.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    drawer && drawer.classList.remove("is-open");
    closeSearch();
  });
})();
