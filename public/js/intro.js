"use strict";

(function initSkySenseIntro() {
    const STORAGE_KEY = "skysense.introSeen";
    const INTRO_DURATION_MS = 2000;
    const FADE_DURATION_MS = 350;

    const root = document.documentElement;
    const overlay = document.getElementById("introOverlay");

    function markSeen() {
        try {
            window.sessionStorage.setItem(STORAGE_KEY, "1");
        } catch (error) {
            // Abaikan bila sessionStorage dibatasi browser.
        }
    }

    function hasSeenIntro() {
        try {
            return window.sessionStorage.getItem(STORAGE_KEY) === "1";
        } catch (error) {
            return false;
        }
    }

    function prefersReducedMotion() {
        return typeof window.matchMedia === "function" &&
            window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }

    let finished = false;
    let autoTimer = null;

    function finishIntro(immediate = false) {
        if (finished) return;
        finished = true;
        window.clearTimeout(autoTimer);
        markSeen();

        if (!overlay) {
            root.classList.remove("intro-active");
            root.classList.add("intro-complete");
            return;
        }

        if (immediate) {
            overlay.hidden = true;
            root.classList.remove("intro-active");
            root.classList.add("intro-complete");
            return;
        }

        overlay.classList.add("is-leaving");
        root.classList.add("intro-complete");

        window.setTimeout(() => {
            overlay.hidden = true;
            root.classList.remove("intro-active");
        }, FADE_DURATION_MS);
    }

    if (!overlay || hasSeenIntro() || prefersReducedMotion()) {
        finishIntro(true);
        return;
    }

    overlay.hidden = false;
    root.classList.add("intro-active");

    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && !finished && root.classList.contains("intro-active")) {
            event.preventDefault();
            finishIntro(false);
        }
    });

    autoTimer = window.setTimeout(() => {
        finishIntro(false);
    }, INTRO_DURATION_MS);
})();
