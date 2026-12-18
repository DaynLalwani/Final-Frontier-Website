/* Final Frontier — scroll-driven story */
(() => {
  "use strict";

  /* ------------------------------------------------------------------------
     Constants and helpers
     ------------------------------------------------------------------------ */

  const P = {
    heroEnd: 0.055,
    launchEnd: 0.12,
    stemEnd: 0.5,
    crossEnd: 0.71,
    land: 0.86,
  };

  const CHAPTER_FRACTIONS = [0.19, 0.37, 0.55, 0.73, 0.91];

  // Flame tip inside the cropped, grayscale rocket art (relative to its size).
  const ROCKET_TIP_X_RATIO = 19 / 38;
  const ROCKET_TIP_Y_RATIO = 4 / 162;

  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  const smoothstep = (edge0, edge1, x) => {
    if (edge0 === edge1) return x < edge0 ? 0 : 1;
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  };

  const easeInOutSine = (t) => -(Math.cos(Math.PI * t) - 1) / 2;
  const easeInOutQuad = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let reduceMotion = motionQuery.matches;

  /* ------------------------------------------------------------------------
     DOM references
     ------------------------------------------------------------------------ */

  const els = {
    body: document.body,
    stage: $("#stage"),
    journey: $("#journey"),
    world: $("#world"),
    trail: $("#trail"),
    route: $("#route"),
    title: $("#title"),
    eyebrow: $("#eyebrow"),
    heroCopy: $("#hero-copy"),
    heroSub: $("#hero-sub"),
    flyer: $("#flyer"),
    flyerTrail: $(".flyer-trail"),
    chapterEls: $$(".chapter"),
    rocket: $("#rocket"),
    rsvpWrap: $("#rsvp-wrap"),
    rsvp: $("#rsvp"),
    rsvpNote: $("#rsvp-note"),
    chute: $("#chute"),
    hint: $("#scroll-hint"),
    kinetic: $("#kinetic"),
    rail: $("#rail"),
    railFill: $("#rail-fill"),
    railButtons: $$(".rail-list button"),
    dust: $("#dust"),
    skipLink: $("#skip-link"),
    brand: $("#brand"),
  };

  /* ------------------------------------------------------------------------
     State
     ------------------------------------------------------------------------ */

  let G = null;
  let booted = false;
  let lastActiveChapter = -1;
  let rsvpLive = false;
  let rsvpLit = false;
  let introShortcut = false;

  /* ------------------------------------------------------------------------
     Title characters and line splitting
     ------------------------------------------------------------------------ */

  function splitTitleChars() {
    let index = 0;

    $$(".word", els.title).forEach((word) => {
      if (word.dataset.split === "1") return;

      const letters = Array.from(word.textContent.trim());
      word.textContent = "";

      letters.forEach((letter) => {
        const span = document.createElement("span");
        span.className = "char";
        span.textContent = letter;
        span.style.setProperty("--i", String(index));
        index += 1;
        word.appendChild(span);
      });

      word.dataset.split = "1";
    });
  }

  function wrapLines(el) {
    if (!el.dataset.raw) {
      el.dataset.raw = el.textContent.trim().replace(/\s+/g, " ");
    }

    const words = el.dataset.raw.split(" ");
    el.textContent = "";

    const probes = words.map((word, i) => {
      const span = document.createElement("span");
      span.textContent = word;
      el.appendChild(span);
      if (i < words.length - 1) el.appendChild(document.createTextNode(" "));
      return span;
    });

    // Group word probes by their vertical position to recover natural lines.
    const rows = [];
    let row = null;
    let rowTop = null;

    probes.forEach((probe, i) => {
      const top = probe.offsetTop;
      if (row === null || Math.abs(top - rowTop) > 2) {
        row = [];
        rows.push(row);
        rowTop = top;
      }
      row.push(words[i]);
    });

    el.textContent = "";

    return rows.map((lineWords) => {
      const line = document.createElement("span");
      line.className = "line";

      const inner = document.createElement("span");
      inner.className = "line-inner";
      inner.textContent = lineWords.join(" ");

      line.appendChild(inner);
      el.appendChild(line);
      return inner;
    });
  }

  function rewrapChapters() {
    if (!G) return;

    G.chapters.forEach((chapter) => {
      const lines = [];
      $$(".reveal-lines", chapter.el).forEach((el) => {
        lines.push(...wrapLines(el));
      });
      chapter.lines = lines;
    });
  }

  /* ------------------------------------------------------------------------
     Geometry + layout
     ------------------------------------------------------------------------ */

  function progressForDistance(d, g = G) {
    if (!g) return 0;
    if (d <= g.dLaunch) {
      const t = g.dLaunch > 0 ? clamp(d / g.dLaunch, 0, 1) : 0;
      return P.heroEnd + (P.launchEnd - P.heroEnd) * t;
    }
    const t = clamp((d - g.dLaunch) / Math.max(1e-6, g.dStemEnd - g.dLaunch), 0, 1);
    return P.launchEnd + t * (P.stemEnd - P.launchEnd);
  }

  function layoutAll() {
    if (!els.stage) return;

    const VW = els.stage.clientWidth;
    const VH = els.stage.clientHeight;
    if (!VW || !VH) return;

    // Match the CSS mobile breakpoint (which uses the viewport width).
    const isMobile = window.innerWidth < 760;

    els.body.classList.add("is-measuring");
    els.world.style.transform = "translate3d(0, 0, 0)";
    els.rocket.style.transform = "none";
    els.chute.style.transform = "none";
    els.flyer.style.transform = "translate3d(-9999px, 0, 0)";

    // -- Title fitting -----------------------------------------------------
    els.title.style.fontSize = "";
    els.title.style.left = "";
    els.title.style.top = "";
    els.title.style.whiteSpace = "";

    if (!isMobile) {
      els.title.style.whiteSpace = "nowrap";
      els.title.style.fontSize = "100px";

      const widthAt100 = els.title.offsetWidth || 1;
      const targetWidth = VW * 0.792;
      const fitted = (targetWidth / widthAt100) * 100;
      const fontSize = Math.min(fitted, VH * 0.31);

      els.title.style.fontSize = `${fontSize.toFixed(2)}px`;
      els.title.style.left = `${Math.round(VW * 0.104)}px`;
      els.title.style.top = `${Math.round(VH * 0.368)}px`;
    } else {
      els.title.style.left = "22px";
      els.title.style.top = `${Math.round(VH * 0.318)}px`;
    }

    // -- Hero measurements -------------------------------------------------
    const stageRect = els.stage.getBoundingClientRect();
    const toStage = (rect) => ({
      left: rect.left - stageRect.left,
      top: rect.top - stageRect.top,
      right: rect.right - stageRect.left,
      bottom: rect.bottom - stageRect.top,
      width: rect.width,
      height: rect.height,
    });

    const titleBox = toStage(els.title.getBoundingClientRect());
    const firstChar = $(".char", els.title);

    let firstGlyph;
    if (firstChar) {
      const range = document.createRange();
      range.selectNodeContents(firstChar);
      firstGlyph = toStage(range.getBoundingClientRect());
    } else {
      firstGlyph = {
        left: titleBox.left,
        top: titleBox.top,
        right: titleBox.left + titleBox.width * 0.1,
        bottom: titleBox.bottom,
        width: titleBox.width * 0.1,
        height: titleBox.height,
      };
    }

    const titleFontSize = parseFloat(window.getComputedStyle(els.title).fontSize) || 100;
    const baselineY = titleBox.bottom - titleFontSize * 0.05;
    const rocketWidth = els.rocket.offsetWidth || 38;
    const rocketHeight = els.rocket.offsetHeight || 162;

    const stemX = firstGlyph.left + firstGlyph.width * 0.16;
    const stemY = baselineY;
    const copyLeft = stemX + (isMobile ? 34 : clamp(VW * 0.03, 44, 72));

    els.eyebrow.style.left = `${isMobile ? 22 : Math.round(titleBox.left)}px`;
    els.eyebrow.style.top = `${Math.round(titleBox.top - (isMobile ? 22 : 30))}px`;

    els.heroSub.style.left = `${copyLeft.toFixed(1)}px`;
    els.heroSub.style.top = `${Math.round(baselineY + (isMobile ? 18 : 24))}px`;

    // -- Hero flyer placement ---------------------------------------------
    const wordFinal = $('.word[data-word="final"]', els.title);
    const wordFrontier = $('.word[data-word="frontier"]', els.title);
    const finalBox = toStage(wordFinal.getBoundingClientRect());
    const frontierBox = toStage(wordFrontier.getBoundingClientRect());

    let flyerX;
    let flyerY;

    if (isMobile) {
      flyerX = Math.min(finalBox.right + 4, VW - 162 - 14);
      flyerY = finalBox.top + finalBox.height * 0.48 - 19;
    } else {
      // Flies just right of the first "F" in "Frontier", near the cap line.
      const frontierFirst = $(".char", wordFrontier);
      const frontierFirstBox = frontierFirst
        ? toStage(frontierFirst.getBoundingClientRect())
        : frontierBox;
      flyerX = frontierFirstBox.right + 4;
      flyerY = titleBox.top + titleBox.height * 0.02;
    }

    // -- Route geometry ----------------------------------------------------
    const stemLen = VH * 3.0;
    const y1 = stemY + stemLen;

    const xV = isMobile ? VW - 34 : VW * 0.735;
    const dx = xV - stemX;

    let r1 = clamp(VH * 0.14, 84, 170);
    r1 = Math.min(r1, dx * 0.24);
    r1 = Math.max(r1, 24);

    let r2 = clamp(VH * 0.16, 76, 180);
    r2 = Math.min(r2, dx * (isMobile ? 0.46 : 0.3));
    r2 = Math.max(r2, 24);

    const yH = y1 + r1;
    const yV0 = yH + r2;
    const descentLen = VH * 0.62;
    const yEnd = yV0 + descentLen;
    const k = 0.5522847498;

    const routeD = [
      `M ${stemX} ${stemY}`,
      `L ${stemX} ${y1}`,
      `C ${stemX} ${y1 + r1 * k}, ${stemX + r1 - r1 * k} ${yH}, ${stemX + r1} ${yH}`,
      `L ${xV - r2} ${yH}`,
      `C ${xV - r2 + r2 * k} ${yH}, ${xV} ${yV0 - r2 * k}, ${xV} ${yV0}`,
      `L ${xV} ${yEnd}`,
    ].join(" ");

    const trailHeight = Math.ceil(yEnd + 20);
    els.trail.setAttribute("viewBox", `0 0 ${VW} ${trailHeight}`);
    els.trail.setAttribute("width", String(VW));
    els.trail.setAttribute("height", String(trailHeight));
    els.trail.style.width = `${VW}px`;
    els.trail.style.height = `${trailHeight}px`;
    els.world.style.height = `${Math.ceil(yEnd + VH * 0.25)}px`;
    els.route.setAttribute("d", routeD);
    els.route.style.strokeWidth = `${isMobile ? 5 : clamp(VW * 0.0058, 6, 11)}px`;
    els.route.style.strokeDasharray = "0 1";
    els.route.style.opacity = "0";

    const total = els.route.getTotalLength();
    const startPoint = els.route.getPointAtLength(0);
    const endPoint = els.route.getPointAtLength(total);

    const descentFrameY = VH * 0.8;
    const horizFrameY = VH * (isMobile ? 0.43 : 0.42);
    const finalFrameY = Math.min(
      VH * (isMobile ? 0.79 : 0.75),
      VH - rocketHeight - (isMobile ? 12 : 16),
    );

    const dStemEnd = stemLen;
    const dArc1End = dStemEnd + (Math.PI / 2) * r1;
    const dArc2End = total - descentLen;
    const dArc2Start = dArc2End - (Math.PI / 2) * r2;
    const dLaunch = dStemEnd * 0.055;

    els.route.style.strokeDasharray = `${total} ${total}`;
    els.route.style.strokeDashoffset = String(total);

    const rocketTipX = rocketWidth * ROCKET_TIP_X_RATIO;
    const rocketTipY = rocketHeight * ROCKET_TIP_Y_RATIO;

    const g = {
      VW,
      VH,
      isMobile,
      rocketTipX,
      rocketTipY,
      titleBox,
      firstGlyph,
      stemX,
      stemY,
      y1,
      yH,
      yV0,
      yEnd,
      xV,
      r1,
      r2,
      stemLen,
      descentLen,
      total,
      startPoint,
      endPoint,
      descentFrameY,
      horizFrameY,
      finalFrameY,
      dStemEnd,
      dArc1End,
      dArc2Start,
      dArc2End,
      dLaunch,
      copyLeft,
      flyer: { x: flyerX, y: flyerY },
      flyerExitX: VW - flyerX + 250,
      flyerExitRise: VH * 0.075,
      chapters: [],
      chute: null,
      btn: null,
      grid: 0,
    };

    G = g;

    // -- Chapters ----------------------------------------------------------
    const chapterWidth = isMobile
      ? Math.max(160, VW - copyLeft - 20)
      : Math.min(VW * 0.56, 1040);
    const chapterFrameTop = VH * (isMobile ? 0.2 : 0.25);

    g.chapters = els.chapterEls.map((el, i) => {
      const dCenter = CHAPTER_FRACTIONS[i] * stemLen;
      const camAtCenter = Math.max(0, stemY + dCenter - descentFrameY);
      const worldTop = camAtCenter + chapterFrameTop;

      el.style.left = `${copyLeft.toFixed(1)}px`;
      el.style.width = `${chapterWidth.toFixed(1)}px`;
      el.style.top = `${Math.round(worldTop)}px`;

      return {
        el,
        index: i,
        label: $(".chapter-label", el),
        dCenter,
        pCenter: progressForDistance(dCenter, g),
        top: worldTop,
        lines: [],
      };
    });

    rewrapChapters();

    // -- Finale positioning (button + parachute) --------------------------
    g.finalCamY = Math.max(0, endPoint.y - finalFrameY);

    const btnW = els.rsvp.offsetWidth;
    const btnH = els.rsvp.offsetHeight;
    const wrapW = els.rsvpWrap.offsetWidth;
    const btnLeft = (VW - wrapW) / 2;
    const btnCenterWanted = VH * (isMobile ? 0.675 : 0.695);
    const btnCenterMax = VH - Math.max(14, VH * 0.035) - 34 - btnH / 2;
    const btnCenterFrameY = Math.min(btnCenterWanted, btnCenterMax);
    const btnTopWorld = g.finalCamY + btnCenterFrameY - btnH / 2;

    els.rsvpWrap.style.left = `${btnLeft.toFixed(2)}px`;
    els.rsvpWrap.style.top = `${btnTopWorld.toFixed(2)}px`;

    g.btn = {
      w: wrapW,
      h: btnH,
      left: btnLeft,
      top: btnTopWorld,
      centerFrameY: btnCenterFrameY,
    };

    const chuteW = els.chute.offsetWidth || 140;
    const chuteH = els.chute.offsetHeight || 118;

    let chuteFinalX;
    let chuteFinalY;

    if (isMobile) {
      const sideGap = Math.max(16, VW * 0.025);
      const fitsOnSide = btnLeft - chuteW - sideGap >= 12;
      const btnTopFrame = btnCenterFrameY - btnH / 2;

      if (fitsOnSide) {
        // Landscape / wide phones: float the chute left of the button.
        chuteFinalX = btnLeft - chuteW * 0.5 - sideGap;
        chuteFinalY = VH * 0.665;
      } else {
        // Portrait phones: tuck the chute above the button.
        chuteFinalX = clamp(
          btnLeft + chuteW * 0.55,
          chuteW * 0.5 + 14,
          VW - chuteW * 0.5 - 14,
        );
        chuteFinalY = Math.max(
          chuteH * 0.5 + 20,
          btnTopFrame - chuteH * 0.55 - VH * 0.012,
        );
      }
    } else {
      chuteFinalX = Math.min(
        VW * 0.22,
        btnLeft - chuteW * 0.5 - Math.max(30, VW * 0.028),
      );
      chuteFinalX = Math.max(chuteFinalX, chuteW * 0.5 + 18);
      chuteFinalY = VH * 0.665;
    }

    g.chute = {
      w: chuteW,
      h: chuteH,
      startX: isMobile ? VW * 0.55 : VW * 0.5,
      startY: horizFrameY + chuteH * 0.5 + (isMobile ? 22 : 28),
      finalX: chuteFinalX,
      finalY: chuteFinalY,
    };

    els.body.classList.remove("is-measuring");

    if (dust) dust.resize();
    render(getProgress());
  }

  /* ------------------------------------------------------------------------
     Scroll progress helpers
     ------------------------------------------------------------------------ */

  function maxScrollable() {
    return Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  }

  function getProgress() {
    return clamp(window.scrollY / maxScrollable(), 0, 1);
  }

  function distanceForProgress(p) {
    const g = G;

    if (!g || p <= P.heroEnd) return 0;

    if (p <= P.launchEnd) {
      const t = (p - P.heroEnd) / (P.launchEnd - P.heroEnd);
      return g.dLaunch * easeInOutQuad(t);
    }

    if (p <= P.stemEnd) {
      const t = (p - P.launchEnd) / (P.stemEnd - P.launchEnd);
      return lerp(g.dLaunch, g.dStemEnd, t);
    }

    if (p <= P.crossEnd) {
      const t = (p - P.stemEnd) / (P.crossEnd - P.stemEnd);
      return lerp(g.dStemEnd, g.dArc2End, easeInOutSine(t));
    }

    if (p <= P.land) {
      const t = (p - P.crossEnd) / (P.land - P.crossEnd);
      return lerp(g.dArc2End, g.total, easeInOutSine(t));
    }

    return g.total;
  }

  function rocketAngleAt(d) {
    const g = G;
    if (!g || d <= 0.5) return 0;

    const a = els.route.getPointAtLength(Math.max(0, d - 18));
    const b = els.route.getPointAtLength(Math.min(g.total, d + 8));
    if (Math.hypot(b.x - a.x, b.y - a.y) < 0.001) return 0;

    return (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI - 90;
  }

  /* ------------------------------------------------------------------------
     Render
     ------------------------------------------------------------------------ */

  function render(p = getProgress()) {
    const g = G;
    if (!g) return;

    const VW = g.VW;
    const VH = g.VH;

    const d = distanceForProgress(p);
    const point =
      d <= 0.01
        ? g.startPoint
        : d >= g.total - 0.01
          ? g.endPoint
          : els.route.getPointAtLength(d);

    // Camera follows the rocket and settles for the finale.
    let frameY;
    if (d <= g.dStemEnd + 0.001) {
      frameY = Math.min(point.y, g.descentFrameY);
    } else if (d < g.dArc1End) {
      frameY = lerp(
        g.descentFrameY,
        g.horizFrameY,
        smoothstep(g.dStemEnd, g.dArc1End, d),
      );
    } else if (d <= g.dArc2End + 0.001) {
      frameY = g.horizFrameY;
    } else {
      frameY = lerp(
        g.horizFrameY,
        g.finalFrameY,
        smoothstep(g.dArc2End, g.total, d),
      );
    }

    const camY = Math.max(0, point.y - frameY);
    els.world.style.transform = `translate3d(0, ${(-camY).toFixed(2)}px, 0)`;

    // Route trail
    els.route.style.strokeDashoffset = String(g.total - d);
    els.route.style.opacity = d > 0.6 ? "1" : "0";
    const gray = smoothstep(0.82, 0.94, p);
    const routeGray = Math.round(lerp(255, 154, gray));
    const routeBlue = Math.round(lerp(255, 160, gray));
    els.route.style.stroke = `rgb(${routeGray}, ${routeGray}, ${routeBlue})`;

    // Rocket
    const angle = rocketAngleAt(d);
    els.rocket.style.transform =
      `translate3d(${point.x.toFixed(2)}px, ${point.y.toFixed(2)}px, 0) ` +
      `rotate(${angle.toFixed(2)}deg) ` +
      `translate3d(${(-g.rocketTipX).toFixed(2)}px, ${(-g.rocketTipY).toFixed(2)}px, 0)`;

    const ignition = smoothstep(P.heroEnd, P.heroEnd + 0.03, p);
    els.rocket.style.opacity = lerp(0.55, 1, ignition).toFixed(3);
    els.rocket.style.setProperty("--thrust", ignition.toFixed(3));

    // Hero copy lifts and fades as the camera follows the rocket down.
    const heroFade = 1 - smoothstep(VH * 0.05, VH * 0.18, camY);
    els.heroCopy.style.opacity = heroFade.toFixed(3);

    // Flyer streaks off to the right at launch.
    const launchFlyer = smoothstep(P.heroEnd, P.launchEnd, p);
    const la = reduceMotion ? 0 : launchFlyer * launchFlyer;
    const flyerX = g.flyer.x + la * g.flyerExitX;
    const flyerY =
      g.flyer.y - la * g.flyerExitRise - Math.sin(la * Math.PI) * VH * 0.018;
    els.flyer.style.transform = `translate3d(${flyerX.toFixed(2)}px, ${flyerY.toFixed(2)}px, 0)`;
    els.flyer.style.setProperty(
      "--flyer-op",
      (1 - smoothstep(0.7, 0.96, launchFlyer)).toFixed(3),
    );
    els.flyerTrail.style.transform = `scaleX(${clamp(
      launchFlyer * 1.5,
      0,
      1,
    ).toFixed(3)})`;

    // Chapters: lines rise into place as they enter, then fade off the top.
    const storyGate = smoothstep(P.launchEnd, P.launchEnd + 0.028, p);
    let activeChapter = 0;
    let bestDistance = Infinity;

    g.chapters.forEach((chapter, index) => {
      const frameTop = chapter.top - camY;
      const enter = 1 - smoothstep(VH * 0.3, VH * 0.86, frameTop);
      const fadeOut = smoothstep(VH * -0.035, VH * 0.12, frameTop);

      chapter.el.style.opacity = (storyGate * fadeOut).toFixed(3);

      const labelT = smoothstep(0, 0.55, enter);
      chapter.label.style.opacity = labelT.toFixed(3);
      chapter.label.style.transform = `translate3d(0, ${((1 - labelT) * 11).toFixed(2)}px, 0)`;

      const lineCount = chapter.lines.length;

      chapter.lines.forEach((line, lineIndex) => {
        if (reduceMotion) {
          line.style.transform = "none";
          line.style.opacity = smoothstep(0.05, 0.45, enter).toFixed(3);
          return;
        }

        const delay = lineCount > 1 ? (lineIndex / (lineCount - 1)) * 0.58 : 0;
        let t = clamp((enter - delay) / 0.42, 0, 1);
        t = t * t * (3 - 2 * t);

        line.style.transform = `translate3d(0, ${((1 - t) * 108).toFixed(2)}%, 0)`;
        line.style.opacity = t.toFixed(3);
      });

      const distanceToCenter = Math.abs(d - chapter.dCenter);
      if (distanceToCenter < bestDistance) {
        bestDistance = distanceToCenter;
        activeChapter = index;
      }
    });

    // Chapter rail
    const railVisible = p > 0.135 && p < 0.755;
    els.rail.classList.toggle("is-visible", railVisible);
    els.rail.style.opacity = railVisible ? "1" : "0";

    if (railVisible || lastActiveChapter < 0) {
      const fill = clamp((p - P.launchEnd) / (P.land - P.launchEnd), 0, 1);
      els.railFill.style.transform = `scaleY(${fill.toFixed(3)})`;

      if (activeChapter !== lastActiveChapter) {
        lastActiveChapter = activeChapter;
        els.railButtons.forEach((button, i) => {
          const isActive = i === activeChapter;
          button.classList.toggle("is-active", isActive);
          if (isActive) {
            button.setAttribute("aria-current", "step");
          } else {
            button.removeAttribute("aria-current");
          }
        });
      }
    }

    // Once the visitor scrolls, cancel the long intro delays for the hint and flyer.
    if (!introShortcut && p > 0.012) {
      introShortcut = true;
      els.hint.style.transition = "opacity 0.2s linear";
      els.flyer.style.transition = "opacity 0.2s linear";
    }

    // Scroll hint
    els.hint.style.setProperty(
      "--hint-op",
      (1 - smoothstep(0.012, 0.05, p)).toFixed(3),
    );

    // Kinetic outline type during the horizontal crossing.
    const kineticIn = smoothstep(P.stemEnd - 0.015, P.stemEnd + 0.035, p);
    const kineticOut = 1 - smoothstep(P.crossEnd - 0.012, P.crossEnd + 0.045, p);
    const kineticOpacity = kineticIn * kineticOut;
    els.kinetic.style.opacity = (kineticOpacity * 0.95).toFixed(3);

    if (kineticOpacity > 0.001) {
      const startP = P.stemEnd - 0.02;
      const endP = P.crossEnd + 0.05;
      const kt = reduceMotion
        ? 0
        : easeInOutSine(clamp((p - startP) / (endP - startP), 0, 1));
      const kineticWidth = els.kinetic.scrollWidth || 1;
      const kx = lerp(VW * 0.08, -kineticWidth + VW * 0.25, kt);
      els.kinetic.style.transform = `translate3d(${kx.toFixed(1)}px, -50%, 0)`;
    }

    // Parachute drifts in during the descent and settles beside the button.
    if (g.chute) {
      const chuteIn = smoothstep(0.555, 0.63, p);
      const chuteMove = smoothstep(0.56, P.land, p);
      const chuteX = lerp(g.chute.startX, g.chute.finalX, chuteMove);
      const chuteY =
        lerp(g.chute.startY, g.chute.finalY, chuteMove) -
        Math.sin(chuteMove * Math.PI) * VH * 0.02;

      els.chute.style.opacity = chuteIn.toFixed(3);
      els.chute.style.transform =
        `translate3d(${(chuteX - g.chute.w / 2).toFixed(2)}px, ` +
        `${(chuteY - g.chute.h / 2).toFixed(2)}px, 0)`;
    }

    // Finale button: rises in gray, then lights to white.
    const arrive = smoothstep(0.725, 0.84, p);
    const lit = smoothstep(0.865, 0.955, p);

    els.rsvpWrap.style.opacity = arrive.toFixed(3);
    els.rsvpWrap.style.transform = `translate3d(0, ${((1 - arrive) * VH * 0.035).toFixed(2)}px, 0)`;

    const c1 = Math.round(lerp(142, 255, lit));
    const c2 = Math.round(lerp(142, 255, lit));
    const c3 = Math.round(lerp(147, 255, lit));
    els.rsvp.style.backgroundColor = `rgb(${c1}, ${c2}, ${c3})`;

    const live = arrive > 0.72;
    if (live !== rsvpLive) {
      rsvpLive = live;
      els.rsvp.classList.toggle("is-live", live);
      els.rsvp.tabIndex = live ? 0 : -1;
    }

    const isLit = lit > 0.8;
    if (isLit !== rsvpLit) {
      rsvpLit = isLit;
      els.rsvp.classList.toggle("is-lit", isLit);
      els.rsvpWrap.classList.toggle("is-lit", isLit);
    }

    if (dust) dust.setCamera(camY);
  }

  let renderQueued = false;

  function scheduleRender() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => {
      renderQueued = false;
      render(getProgress());
    });
  }

  let layoutTimer = 0;

  function scheduleLayout() {
    clearTimeout(layoutTimer);
    layoutTimer = window.setTimeout(() => {
      if (booted) layoutAll();
    }, 90);
  }

  /* ------------------------------------------------------------------------
     Dust / star field
     ------------------------------------------------------------------------ */

  const dust = (() => {
    const canvas = els.dust;
    const ctx = canvas ? canvas.getContext("2d") : null;
    let W = 0;
    let H = 0;
    let particles = [];
    let running = false;
    let rafId = 0;
    let lastTime = 0;
    let time = 0;
    let cam = 0;
    let camSmooth = 0;

    function makeParticles(count) {
      return Array.from({ length: count }, () => {
        const depth = 0.25 + Math.random() * 0.75;
        return {
          x: Math.random(),
          y: Math.random(),
          depth,
          radius: (0.45 + Math.random() * 1.05) * (0.65 + depth * 0.55),
          alpha: 0.12 + Math.random() * 0.32,
          drift: 0.15 + Math.random() * 0.55,
          phase: Math.random() * Math.PI * 2,
          twinkle: 0.4 + Math.random() * 1.3,
        };
      });
    }

    function resize() {
      if (!canvas || !ctx) return;

      W = els.stage.clientWidth;
      H = els.stage.clientHeight;
      if (!W || !H) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const count = Math.round(clamp((W * H) / 14500, 38, 125));
      if (particles.length !== count) particles = makeParticles(count);

      if (reduceMotion) draw(0);
    }

    function draw() {
      if (!ctx || !W || !H) return;

      ctx.clearRect(0, 0, W, H);

      const camShift = reduceMotion ? 0 : camSmooth * 0.012;

      for (const particle of particles) {
        const driftY = reduceMotion
          ? 0
          : time * particle.drift * particle.depth * 0.012;
        const y = (((particle.y * H - camShift * particle.depth - driftY) % H) + H) % H;
        const x =
          (((particle.x * W +
            Math.sin(time * 0.00013 + particle.phase) * 6 * particle.depth) %
            W) +
            W) %
          W;
        const twinkle = reduceMotion
          ? 0.86
          : 0.72 + 0.28 * Math.sin(time * 0.0011 * particle.twinkle + particle.phase);
        const alpha = clamp(particle.alpha * twinkle, 0, 1);

        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(x, y, particle.radius, 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
      }

      ctx.globalAlpha = 1;
    }

    function frame(now) {
      if (!running) return;

      if (reduceMotion) {
        running = false;
        camSmooth = cam;
        draw();
        return;
      }

      const dt = Math.min(50, now - lastTime || 16);
      lastTime = now;
      time += dt;
      camSmooth += (cam - camSmooth) * 0.08;

      draw();
      rafId = requestAnimationFrame(frame);
    }

    function start() {
      if (!canvas || !ctx) return;

      resize();

      if (reduceMotion) {
        running = false;
        camSmooth = cam;
        draw();
        return;
      }

      if (running) return;

      running = true;
      lastTime = performance.now();
      rafId = requestAnimationFrame(frame);
    }

    function setCamera(y) {
      cam = y;
      if (reduceMotion) {
        camSmooth = y;
        draw();
      }
    }

    return { resize, start, setCamera };
  })();

  /* ------------------------------------------------------------------------
     Events
     ------------------------------------------------------------------------ */

  function setupEvents() {
    window.addEventListener("scroll", scheduleRender, { passive: true });
    window.addEventListener("resize", scheduleLayout);
    window.addEventListener("orientationchange", scheduleLayout);
    window.addEventListener("load", () => {
      if (booted) layoutAll();
    });

    if (document.fonts) {
      document.fonts.ready
        .then(() => {
          if (booted) layoutAll();
        })
        .catch(() => {});
      if (typeof document.fonts.addEventListener === "function") {
        document.fonts.addEventListener("loadingdone", scheduleLayout);
      }
    }

    const onMotionChange = (event) => {
      reduceMotion = event.matches;
      if (!booted) return;
      layoutAll();
      dust.start();
    };

    if (typeof motionQuery.addEventListener === "function") {
      motionQuery.addEventListener("change", onMotionChange);
    } else if (typeof motionQuery.addListener === "function") {
      motionQuery.addListener(onMotionChange);
    }

    // Rail chapter navigation
    els.railButtons.forEach((button, index) => {
      button.addEventListener("click", () => {
        if (!G || !G.chapters[index]) return;
        window.scrollTo({
          top: maxScrollable() * G.chapters[index].pCenter,
          behavior: reduceMotion ? "auto" : "smooth",
        });
      });
    });

    // Brand returns to the title
    els.brand.addEventListener("click", (event) => {
      event.preventDefault();
      window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
    });

    // Skip link jumps to the finale and focuses the RSVP button
    els.skipLink.addEventListener("click", (event) => {
      event.preventDefault();
      const target = maxScrollable();

      if (reduceMotion) {
        window.scrollTo(0, target);
        render(getProgress());
        els.rsvp.focus({ preventScroll: true });
        return;
      }

      window.scrollTo({ top: target, behavior: "smooth" });
      window.setTimeout(() => {
        render(getProgress());
        els.rsvp.focus({ preventScroll: true });
      }, 760);
    });
  }

  /* ------------------------------------------------------------------------
     Boot
     ------------------------------------------------------------------------ */

  function boot() {
    if (booted) return;
    booted = true;

    splitTitleChars();
    setupEvents();
    layoutAll();
    dust.start();

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        els.body.classList.add("is-loaded");
        window.setTimeout(() => els.body.classList.add("is-ready"), 1650);
      });
    });
  }

  function init() {
    if (!els.stage || !els.journey) return;

    // Give webfonts a short head start, but never leave the page dark for long.
    let started = false;
    const start = () => {
      if (started) return;
      started = true;
      boot();
    };

    if (document.fonts && document.fonts.ready) {
      Promise.race([
        document.fonts.ready.catch(() => {}),
        new Promise((resolve) => window.setTimeout(resolve, 650)),
      ]).then(start);
    }

    window.setTimeout(start, 1100);
  }

  init();
})();
