// Hierba y erizo del borde inferior (agentic-guidelines/desarrollo-seguro/meadow-hedgehog.md).
// Réplica estática de apps/desarrollo-seguro/web/src/meadow/ (React): la lógica y el orden de llamadas
// al generador son los mismos. La geometría del erizo se duplica porque el sitio estático no tiene
// empaquetador; la fuente canónica es agentic-guidelines/desarrollo-seguro/references/hierba-erizo-v3.html.
// Script clásico en IIFE: no declara nombres globales. Sin dependencias ni scripts en línea.
(function meadow() {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const MEADOW_HEIGHT = 64;
  const SWAY_GROUP_SIZE = 14;
  const BACK_GRASS = { seed: 7, minHeight: 16, maxHeight: 40, baseHeight: 6, sway: true };
  const FRONT_GRASS = { seed: 31, minHeight: 6, maxHeight: 20, baseHeight: 3, sway: false };
  const HEDGEHOG_SPEED = 46;
  const HEDGEHOG_LEFT_LIMIT = -90;
  const HEDGEHOG_RIGHT_MARGIN = 10;
  const EDGE_PAUSE_SECONDS = 0.6;
  const REDUCED_MOTION_POSITION_RATIO = 0.72;
  const MAX_FRAME_SECONDS = 0.1;
  const RESIZE_DEBOUNCE_MS = 120;
  const ANIMATION_START_DELAY_MS = 1000;
  const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

  // Geometría del erizo: copiada de la lámina v3 (ver meadow-hedgehog.md). Mantener igual que hedgehog-geometry.ts.
  const HEDGEHOG_VIEW_BOX = "40 232 834 540";
  const HEDGEHOG_SHAPE_PATH = "M451 241 L453 241 L454 240 L459 240 L460 239 L466 239 L467 238 L487 237 L488 236 L519 236 L520 237 L529 237 L530 238 L542 239 L543 240 L547 240 L548 241 L552 241 L553 242 L564 244 L565 245 L576 248 L579 250 L584 251 L598 258 L600 258 L602 260 L604 260 L606 262 L608 262 L610 264 L615 266 L617 268 L625 272 L627 274 L633 277 L636 280 L643 284 L661 299 L662 299 L669 306 L670 306 L699 335 L699 336 L712 350 L712 351 L732 375 L735 380 L743 389 L743 390 L746 393 L749 398 L753 402 L756 407 L760 411 L760 412 L764 416 L764 417 L768 421 L768 422 L773 427 L773 428 L779 434 L779 435 L803 459 L804 459 L817 470 L818 470 L824 475 L827 476 L832 480 L853 491 L857 491 L858 492 L862 493 L868 499 L868 501 L869 502 L869 513 L868 514 L866 522 L862 530 L860 532 L859 535 L856 538 L854 542 L849 547 L849 548 L832 564 L831 564 L828 567 L827 567 L816 575 L800 583 L798 583 L795 585 L790 586 L787 588 L785 588 L778 591 L775 591 L768 594 L765 594 L764 595 L753 598 L750 600 L742 602 L739 604 L732 606 L725 610 L723 610 L717 613 L715 615 L703 621 L697 626 L689 631 L685 635 L684 635 L668 651 L668 652 L662 659 L659 665 L657 667 L654 673 L654 675 L652 678 L651 684 L650 685 L650 688 L649 689 L649 707 L650 708 L651 714 L654 720 L661 727 L669 731 L672 734 L676 741 L676 745 L677 746 L677 752 L676 753 L676 756 L674 760 L668 765 L662 766 L661 767 L611 767 L610 766 L606 766 L605 765 L600 764 L593 760 L584 751 L584 750 L579 744 L577 740 L577 738 L575 735 L575 733 L573 729 L573 726 L572 725 L572 719 L571 718 L571 707 L572 706 L572 701 L573 700 L573 697 L574 696 L575 691 L577 688 L577 686 L580 682 L568 682 L567 683 L561 683 L560 684 L556 684 L555 685 L552 685 L548 687 L545 687 L544 688 L533 691 L528 694 L526 694 L510 702 L508 704 L505 705 L503 707 L499 709 L496 712 L491 715 L478 728 L478 729 L475 732 L472 738 L470 740 L470 742 L469 743 L469 748 L472 754 L472 759 L471 761 L465 766 L462 766 L461 767 L391 767 L390 766 L387 766 L385 765 L381 760 L381 749 L382 748 L382 745 L383 744 L385 736 L392 722 L392 720 L394 716 L396 714 L398 709 L400 707 L404 699 L409 693 L414 685 L417 682 L417 681 L429 668 L429 667 L443 653 L444 653 L452 645 L453 645 L454 643 L444 643 L443 644 L435 644 L434 645 L420 646 L419 647 L415 647 L414 648 L410 648 L409 649 L406 649 L405 650 L401 650 L400 651 L389 653 L382 656 L379 656 L378 657 L364 661 L361 663 L359 663 L353 666 L351 666 L348 668 L346 668 L333 675 L329 676 L327 678 L312 685 L310 687 L307 688 L294 697 L291 698 L278 708 L276 707 L287 685 L289 683 L290 680 L292 678 L300 665 L303 662 L305 658 L317 644 L317 643 L322 638 L322 637 L348 611 L349 611 L357 603 L358 603 L362 599 L367 596 L371 592 L372 592 L383 583 L387 581 L390 578 L391 578 L405 568 L408 567 L415 562 L424 558 L426 556 L430 554 L432 554 L439 550 L441 550 L444 548 L446 548 L447 547 L454 545 L451 545 L450 544 L442 544 L441 543 L431 543 L430 542 L411 542 L410 541 L402 541 L401 542 L381 542 L380 543 L370 543 L369 544 L362 544 L361 545 L348 546 L347 547 L343 547 L342 548 L333 549 L332 550 L329 550 L328 551 L325 551 L324 552 L313 554 L312 555 L310 555 L309 556 L307 556 L306 557 L304 557 L303 558 L301 558 L300 559 L286 563 L281 566 L279 566 L274 569 L272 569 L259 576 L257 576 L255 578 L241 585 L240 583 L247 574 L249 570 L252 567 L252 566 L262 555 L262 554 L292 525 L293 525 L297 521 L298 521 L309 512 L310 512 L324 502 L327 501 L332 497 L339 494 L341 492 L346 490 L348 488 L358 483 L360 483 L371 477 L378 475 L383 472 L385 472 L391 469 L393 469 L400 466 L403 466 L410 463 L413 463 L414 462 L417 462 L418 461 L421 461 L422 460 L425 460 L426 459 L435 458 L436 457 L441 457 L442 456 L448 456 L449 455 L456 455 L457 454 L464 454 L465 453 L468 453 L464 451 L462 451 L459 449 L457 449 L456 448 L454 448 L453 447 L451 447 L450 446 L448 446 L447 445 L445 445 L438 442 L435 442 L431 440 L428 440 L427 439 L424 439 L423 438 L420 438 L419 437 L416 437 L415 436 L405 435 L404 434 L399 434 L398 433 L393 433 L392 432 L384 432 L383 431 L368 431 L367 430 L349 430 L348 431 L333 431 L332 432 L317 433 L316 434 L311 434 L310 435 L301 436 L300 437 L297 437 L296 438 L292 438 L291 439 L285 440 L284 441 L281 441 L280 442 L278 442 L277 443 L275 443 L268 446 L266 446 L265 445 L281 429 L282 429 L294 418 L295 418 L302 412 L306 410 L309 407 L315 404 L317 402 L320 401 L322 399 L325 398 L327 396 L352 384 L354 384 L362 380 L364 380 L365 379 L367 379 L368 378 L370 378 L371 377 L373 377 L380 374 L383 374 L387 372 L395 371 L396 370 L400 370 L401 369 L406 369 L407 368 L411 368 L412 367 L419 367 L420 366 L430 366 L431 365 L452 365 L453 366 L463 366 L464 367 L471 367 L472 368 L482 369 L483 370 L495 372 L502 375 L505 375 L506 376 L517 379 L502 366 L501 366 L498 363 L497 363 L486 355 L483 354 L476 349 L467 345 L465 343 L463 343 L456 339 L454 339 L444 334 L442 334 L441 333 L439 333 L438 332 L436 332 L435 331 L433 331 L432 330 L430 330 L423 327 L420 327 L419 326 L416 326 L415 325 L411 325 L410 324 L406 324 L405 323 L401 323 L400 322 L389 321 L388 320 L378 320 L377 319 L375 319 L374 318 L375 317 L378 317 L385 314 L388 314 L392 312 L396 312 L397 311 L400 311 L401 310 L405 310 L406 309 L410 309 L411 308 L416 308 L417 307 L423 307 L424 306 L433 306 L434 305 L474 305 L475 306 L492 307 L493 308 L498 308 L499 309 L503 309 L504 310 L509 310 L510 311 L514 311 L515 312 L518 312 L519 313 L530 315 L534 317 L537 317 L538 318 L540 318 L544 320 L547 320 L553 323 L564 326 L569 329 L571 329 L581 334 L583 334 L611 348 L613 350 L618 352 L620 354 L628 358 L628 357 L625 354 L625 353 L617 343 L617 342 L608 332 L608 331 L599 322 L599 321 L575 299 L574 299 L571 296 L570 296 L567 293 L566 293 L553 283 L550 282 L540 275 L533 272 L531 270 L508 259 L506 259 L503 257 L498 256 L495 254 L493 254 L486 251 L483 251 L476 248 L473 248 L472 247 L469 247 L468 246 L465 246 L464 245 L460 245 L459 244 L456 244 L455 243 L451 243 L450 242 Z M769 551 L777 549 L782 554 L790 559 L792 559 L796 561 L800 561 L801 562 L807 562 L808 561 L816 560 L820 558 L822 556 L826 554 L830 550 L828 550 L821 553 L817 553 L816 554 L805 554 L804 553 L798 552 L787 546 L785 544 L785 542 L787 540 L787 539 L781 539 L773 544 L770 548 L770 550 Z M850 494 L849 495 L847 495 L842 499 L842 500 L840 502 L839 509 L840 510 L840 513 L841 515 L845 519 L849 520 L850 521 L856 521 L862 518 L865 514 L865 512 L866 511 L866 504 L864 500 L860 496 L856 495 L855 494 Z M677 449 L677 454 L678 455 L678 459 L679 460 L681 460 L701 470 L703 472 L703 476 L702 477 L702 485 L703 486 L703 489 L706 496 L708 498 L708 499 L717 508 L723 511 L725 511 L729 513 L743 513 L744 512 L747 512 L753 509 L761 501 L765 493 L772 495 L773 496 L775 496 L777 492 L778 486 L776 485 L774 485 L768 482 L763 481 L760 479 L758 479 L755 477 L753 477 L745 473 L743 473 L742 472 L734 470 L731 468 L726 467 L718 463 L704 459 L696 455 L694 455 L693 454 L688 453 L685 451 Z M736 483 L739 483 L743 487 L743 490 L742 492 L739 494 L736 494 L732 491 L732 487 Z M582 413 L581 414 L576 414 L575 415 L569 416 L559 421 L549 429 L549 430 L542 438 L538 446 L537 452 L536 453 L536 457 L535 458 L535 468 L536 469 L536 473 L537 474 L538 479 L541 485 L543 487 L545 491 L553 499 L554 499 L559 503 L571 508 L575 508 L576 509 L590 509 L583 506 L577 501 L576 501 L569 494 L569 493 L563 485 L563 483 L561 479 L561 476 L560 475 L560 463 L561 462 L561 458 L562 457 L562 455 L565 449 L574 439 L575 439 L578 436 L586 432 L588 432 L592 430 L597 430 L598 429 L609 429 L610 430 L615 430 L616 431 L619 431 L627 434 L627 433 L617 423 L607 417 L605 417 L601 415 L598 415 L597 414 L592 414 L591 413 Z";
  const HEDGEHOG_RUMP_PATH = "M 68 700 C 62 664 104 644 170 638 C 260 626 380 628 440 640 L 440 692 L 68 700 Z";
  const HEDGEHOG_SPINE_STRETCH = "translate(520 0) scale(1.7 1) translate(-520 0)";
  const HEDGEHOG_REAR_FOOT_OFFSET = "translate(-330 0)";
  const HEDGEHOG_CLIPS = {
    head: { x: 508, y: 200, width: 412, height: 485 },
    spines: { x: 100, y: 200, width: 420, height: 485 },
    footA: { x: 530, y: 680, width: 170, height: 120 },
    footB: { x: 360, y: 680, width: 170, height: 120 },
  };

  // Generación de hierba: mismo algoritmo y orden de llamadas que grass-generator.ts.
  function createSeededRandom(seed) {
    let state = seed >>> 0;
    return function next() {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 4294967296;
    };
  }

  function bladePath(x, width, height, lean) {
    const top = MEADOW_HEIGHT - height;
    return "M" + x + "," + MEADOW_HEIGHT +
      " Q" + (x + lean * 0.35) + "," + (MEADOW_HEIGHT - height * 0.55) + " " + (x + width / 2 + lean) + "," + top +
      " Q" + (x + width + lean * 0.25) + "," + (MEADOW_HEIGHT - height * 0.5) + " " + (x + width) + "," + MEADOW_HEIGHT + "Z";
  }

  function createGrassLayer(options, width) {
    const random = createSeededRandom(options.seed);
    const groups = [];
    let currentBlades = null;
    let x = -6;
    let count = 0;
    while (x < width + 6) {
      if (options.sway && count % SWAY_GROUP_SIZE === 0) {
        currentBlades = [];
        groups.push({ sway: true, blades: currentBlades });
      }
      if (!currentBlades) {
        currentBlades = [];
        groups.push({ sway: false, blades: currentBlades });
      }
      const bladeWidth = 3 + random() * 4;
      const tuft = random() < 0.12;
      const height = options.minHeight + random() * (options.maxHeight - options.minHeight) + (tuft ? options.maxHeight * 0.45 : 0);
      const lean = (random() - 0.5) * (tuft ? 14 : 9);
      currentBlades.push(bladePath(x, bladeWidth, height, lean));
      x += bladeWidth * (0.45 + random() * 0.5);
      count++;
    }
    return {
      viewBox: "0 0 " + width + " " + MEADOW_HEIGHT,
      groups: groups,
      base: { y: MEADOW_HEIGHT - options.baseHeight, height: options.baseHeight, width: width },
    };
  }

  function svgElement(name, attributes) {
    const element = document.createElementNS(SVG_NS, name);
    for (const [attribute, value] of Object.entries(attributes || {})) element.setAttribute(attribute, String(value));
    return element;
  }

  function fillGrassLayer(svg, model) {
    svg.setAttribute("viewBox", model.viewBox);
    svg.replaceChildren();
    for (const group of model.groups) {
      const element = svgElement("g", group.sway ? { class: "sway" } : null);
      for (const blade of group.blades) element.appendChild(svgElement("path", { d: blade }));
      svg.appendChild(element);
    }
    svg.appendChild(svgElement("rect", { x: 0, y: model.base.y, width: model.base.width, height: model.base.height }));
  }

  function createGrassSvg(variant) {
    return svgElement("svg", { class: "grass grass--" + variant, preserveAspectRatio: "none", focusable: "false" });
  }

  // Erizo: misma estructura de SVG que meadow-hedgehog.tsx.
  function createHedgehog() {
    const hog = document.createElement("div");
    hog.className = "hog";
    const face = document.createElement("div");
    face.className = "hog-face";
    const svg = svgElement("svg", { class: "hog-svg", viewBox: HEDGEHOG_VIEW_BOX, "aria-hidden": "true", focusable: "false" });
    const defs = svgElement("defs");
    defs.appendChild(svgElement("path", { id: "hog-shape", d: HEDGEHOG_SHAPE_PATH }));
    defs.appendChild(clipPath("hog-clip-head", HEDGEHOG_CLIPS.head));
    defs.appendChild(clipPath("hog-clip-spines", HEDGEHOG_CLIPS.spines));
    defs.appendChild(clipPath("hog-clip-foot-a", HEDGEHOG_CLIPS.footA));
    defs.appendChild(clipPath("hog-clip-foot-b", HEDGEHOG_CLIPS.footB));
    svg.appendChild(defs);

    const body = svgElement("g", { class: "hog-body" });
    body.appendChild(useShape("hog-clip-spines", { transform: HEDGEHOG_SPINE_STRETCH }));
    body.appendChild(svgElement("path", { d: HEDGEHOG_RUMP_PATH }));
    body.appendChild(useShape("hog-clip-head"));
    svg.appendChild(body);

    svg.appendChild(footGroup("hog-foot--a", "hog-clip-foot-a"));
    svg.appendChild(footGroup("hog-foot--b", "hog-clip-foot-b"));
    svg.appendChild(footGroup("hog-foot--b", "hog-clip-foot-a", HEDGEHOG_REAR_FOOT_OFFSET));
    svg.appendChild(footGroup("hog-foot--a", "hog-clip-foot-b", HEDGEHOG_REAR_FOOT_OFFSET));

    face.appendChild(svg);
    hog.appendChild(face);
    return hog;
  }

  function clipPath(id, rect) {
    const clip = svgElement("clipPath", { id: id });
    clip.appendChild(svgElement("rect", { x: rect.x, y: rect.y, width: rect.width, height: rect.height }));
    return clip;
  }

  function useShape(clipId, attributes) {
    return svgElement("use", Object.assign({ href: "#hog-shape", "clip-path": "url(#" + clipId + ")" }, attributes));
  }

  function footGroup(className, clipId, transform) {
    const group = svgElement("g", { class: "hog-foot " + className });
    group.appendChild(useShape(clipId, transform ? { transform: transform } : null));
    return group;
  }

  function setHedgehogPose(hog, state) {
    hog.style.transform = "translateX(" + state.x.toFixed(1) + "px)";
    hog.classList.toggle("is-left", state.direction < 0);
    hog.classList.toggle("is-walking", state.walking);
  }

  // Paseo: mismo paso puro que hedgehog-walker.ts.
  function createWalkState(random) {
    return { x: HEDGEHOG_LEFT_LIMIT, direction: 1, pauseLeft: 0, nextPause: 4 + random() * 6, walking: false };
  }

  function createReducedMotionState(viewportWidth) {
    return { x: Math.round(viewportWidth * REDUCED_MOTION_POSITION_RATIO), direction: -1, pauseLeft: 0, nextPause: 0, walking: false };
  }

  function stepWalkState(state, deltaSeconds, viewportWidth, random) {
    const dt = Math.min(Math.max(deltaSeconds, 0), MAX_FRAME_SECONDS);
    if (state.pauseLeft > 0) return Object.assign({}, state, { pauseLeft: state.pauseLeft - dt, walking: false });
    let pauseLeft = state.pauseLeft;
    let nextPause = state.nextPause - dt;
    const x = state.x + state.direction * HEDGEHOG_SPEED * dt;
    if (nextPause <= 0) {
      pauseLeft = 1.2 + random() * 1.8;
      nextPause = 6 + random() * 8;
    }
    const maxX = viewportWidth + HEDGEHOG_RIGHT_MARGIN;
    if (state.direction > 0 && x > maxX) return { x: x, direction: -1, pauseLeft: EDGE_PAUSE_SECONDS, nextPause: nextPause, walking: true };
    if (state.direction < 0 && x < HEDGEHOG_LEFT_LIMIT) return { x: x, direction: 1, pauseLeft: EDGE_PAUSE_SECONDS, nextPause: nextPause, walking: true };
    return { x: x, direction: state.direction, pauseLeft: pauseLeft, nextPause: nextPause, walking: true };
  }

  function mountMeadow() {
    const meadow = document.createElement("div");
    meadow.className = "meadow";
    meadow.setAttribute("aria-hidden", "true");
    const backSvg = createGrassSvg("back");
    const frontSvg = createGrassSvg("front");
    const hog = createHedgehog();
    meadow.append(backSvg, hog, frontSvg);
    document.body.appendChild(meadow);

    const reducedMotion = window.matchMedia(REDUCED_MOTION_QUERY);
    let walk = createWalkState(Math.random);
    let frame = 0;
    let previous = null;
    let started = false;

    function renderGrass() {
      const width = Math.max(window.innerWidth, 320);
      fillGrassLayer(backSvg, createGrassLayer(BACK_GRASS, width));
      fillGrassLayer(frontSvg, createGrassLayer(FRONT_GRASS, width));
    }

    function tick(now) {
      const delta = previous === null ? 0 : (now - previous) / 1000;
      previous = now;
      walk = stepWalkState(walk, delta, window.innerWidth, Math.random);
      setHedgehogPose(hog, walk);
      frame = window.requestAnimationFrame(tick);
    }

    function startWalk() {
      if (frame) return;
      previous = null;
      frame = window.requestAnimationFrame(tick);
    }

    function stopWalk() {
      window.cancelAnimationFrame(frame);
      frame = 0;
    }

    // Con movimiento reducido el erizo queda quieto, mirando a la izquierda, al 72 % de la ventana,
    // y la brisa no corre (la clase is-animated no se añade).
    function applyMotionPreference() {
      const animate = started && !reducedMotion.matches;
      meadow.classList.toggle("is-animated", animate);
      if (reducedMotion.matches) {
        stopWalk();
        walk = createReducedMotionState(window.innerWidth);
        setHedgehogPose(hog, walk);
      } else if (started) {
        startWalk();
      }
    }

    // Tras la carga y un breve margen: no compite con la primera pintura ni con la interacción inicial.
    function startAnimations() {
      started = true;
      applyMotionPreference();
    }

    let resizeTimer = 0;
    window.addEventListener("resize", function () {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(function () {
        renderGrass();
        if (reducedMotion.matches) applyMotionPreference();
      }, RESIZE_DEBOUNCE_MS);
    });
    reducedMotion.addEventListener("change", applyMotionPreference);

    renderGrass();
    applyMotionPreference();
    const scheduleStart = function () {
      window.setTimeout(startAnimations, ANIMATION_START_DELAY_MS);
    };
    if (document.readyState === "complete") scheduleStart();
    else window.addEventListener("load", scheduleStart, { once: true });
  }

  mountMeadow();
})();
