/* Switch renderer and spring code from winaviation/liquid-glass-demo.
 * Original Liquid Glass concept credited to kube.
 * https://github.com/winaviation/liquid-glass-demo
 */
(() => {
"use strict";
let cachedSwitchLens = null;
document.querySelectorAll(".animations-glass-control").forEach((controlRoot) => {
const switchPrefix = controlRoot.dataset.switchPrefix || "";
const switchParts = new Map();
const getSwitchPart = (name) => {
  if (name === "switchDemoArea") return controlRoot;
  if (!switchParts.has(name)) {
    switchParts.set(name, controlRoot.querySelector(`#${CSS.escape(`${switchPrefix}${name}`)}`));
  }
  return switchParts.get(name);
};
let controlSize = { width: controlRoot.offsetWidth, height: controlRoot.offsetHeight };
if (window.ResizeObserver) {
  new ResizeObserver(([entry]) => {
    controlSize = { width: entry.contentRect.width, height: entry.contentRect.height };
  }).observe(controlRoot);
}
const switchInput = controlRoot.querySelector('input[type="checkbox"]');
if (!switchInput) return;

// Surface equations - define the height profile of the glass bezel
const SurfaceEquations = {
  convex_circle: (x) => Math.sqrt(1 - Math.pow(1 - x, 2)),
  convex_squircle: (x) => Math.pow(1 - Math.pow(1 - x, 4), 1 / 4),
  concave: (x) => 1 - Math.sqrt(1 - Math.pow(x, 2)),
  lip: (x) => {
    const convex = Math.pow(1 - Math.pow(1 - Math.min(x * 2, 1), 4), 1 / 4);
    const concave = 1 - Math.sqrt(1 - Math.pow(1 - x, 2)) + 0.1;
    const smootherstep =
      6 * Math.pow(x, 5) - 15 * Math.pow(x, 4) + 10 * Math.pow(x, 3);
    return convex * (1 - smootherstep) + concave * smootherstep;
  },
};

// Simple spring physics class
class Spring {
  constructor(value, stiffness = 300, damping = 20) {
    this.value = value;
    this.target = value;
    this.velocity = 0;
    this.stiffness = stiffness;
    this.damping = damping;
  }

  setTarget(target) {
    this.target = target;
  }

  update(dt) {
    const force = (this.target - this.value) * this.stiffness;
    const dampingForce = this.velocity * this.damping;
    this.velocity += (force - dampingForce) * dt;
    this.value += this.velocity * dt;
    return this.value;
  }

  isSettled() {
    return (
      Math.abs(this.target - this.value) < 0.001 &&
      Math.abs(this.velocity) < 0.001
    );
  }
}


function calculateDisplacementMap1D(
  glassThickness,
  bezelWidth,
  surfaceFn,
  refractiveIndex,
  samples = 128,
) {
  const eta = 1 / refractiveIndex;

  function refract(normalX, normalY) {
    const dot = normalY;
    const k = 1 - eta * eta * (1 - dot * dot);
    if (k < 0) return null;
    const kSqrt = Math.sqrt(k);
    return [
      -(eta * dot + kSqrt) * normalX,
      eta - (eta * dot + kSqrt) * normalY,
    ];
  }

  const result = [];
  for (let i = 0; i < samples; i++) {
    const x = i / samples;
    const y = surfaceFn(x);
    const dx = x < 1 ? 0.0001 : -0.0001;
    const y2 = surfaceFn(Math.max(0, Math.min(1, x + dx)));
    const derivative = (y2 - y) / dx;
    const magnitude = Math.sqrt(derivative * derivative + 1);
    const normal = [-derivative / magnitude, -1 / magnitude];
    const refracted = refract(normal[0], normal[1]);

    if (!refracted) {
      result.push(0);
    } else {
      const remainingHeightOnBezel = y * bezelWidth;
      const remainingHeight = remainingHeightOnBezel + glassThickness;
      result.push(refracted[0] * (remainingHeight / refracted[1]));
    }
  }
  return result;
}

// Calculate 2D displacement map
function calculateDisplacementMap2D(
  canvasWidth,
  canvasHeight,
  objectWidth,
  objectHeight,
  radius,
  bezelWidth,
  maximumDisplacement,
  precomputedMap,
) {
  const imageData = new ImageData(canvasWidth, canvasHeight);

  for (let i = 0; i < imageData.data.length; i += 4) {
    imageData.data[i] = 128;
    imageData.data[i + 1] = 128;
    imageData.data[i + 2] = 0;
    imageData.data[i + 3] = 255;
  }

  const radiusSquared = radius * radius;
  const radiusPlusOneSquared = (radius + 1) * (radius + 1);
  const radiusMinusBezelSquared = Math.max(
    0,
    (radius - bezelWidth) * (radius - bezelWidth),
  );
  const widthBetweenRadiuses = objectWidth - radius * 2;
  const heightBetweenRadiuses = objectHeight - radius * 2;
  const objectX = (canvasWidth - objectWidth) / 2;
  const objectY = (canvasHeight - objectHeight) / 2;

  for (let y1 = 0; y1 < objectHeight; y1++) {
    for (let x1 = 0; x1 < objectWidth; x1++) {
      const idx = ((objectY + y1) * canvasWidth + objectX + x1) * 4;
      const isOnLeftSide = x1 < radius;
      const isOnRightSide = x1 >= objectWidth - radius;
      const isOnTopSide = y1 < radius;
      const isOnBottomSide = y1 >= objectHeight - radius;

      const x = isOnLeftSide
        ? x1 - radius
        : isOnRightSide
          ? x1 - radius - widthBetweenRadiuses
          : 0;
      const y = isOnTopSide
        ? y1 - radius
        : isOnBottomSide
          ? y1 - radius - heightBetweenRadiuses
          : 0;

      const distanceToCenterSquared = x * x + y * y;
      const isInBezel =
        distanceToCenterSquared <= radiusPlusOneSquared &&
        distanceToCenterSquared >= radiusMinusBezelSquared;

      if (isInBezel) {
        const opacity =
          distanceToCenterSquared < radiusSquared
            ? 1
            : 1 -
              (Math.sqrt(distanceToCenterSquared) - Math.sqrt(radiusSquared)) /
                (Math.sqrt(radiusPlusOneSquared) - Math.sqrt(radiusSquared));
        const distanceFromCenter = Math.sqrt(distanceToCenterSquared);
        const distanceFromSide = radius - distanceFromCenter;
        const cos = distanceFromCenter > 0 ? x / distanceFromCenter : 0;
        const sin = distanceFromCenter > 0 ? y / distanceFromCenter : 0;
        const bezelRatio = Math.max(
          0,
          Math.min(1, distanceFromSide / bezelWidth),
        );
        const bezelIndex = Math.floor(bezelRatio * precomputedMap.length);
        const distance =
          precomputedMap[
            Math.max(0, Math.min(bezelIndex, precomputedMap.length - 1))
          ] || 0;
        const dX =
          maximumDisplacement > 0 ? (-cos * distance) / maximumDisplacement : 0;
        const dY =
          maximumDisplacement > 0 ? (-sin * distance) / maximumDisplacement : 0;

        imageData.data[idx] = Math.max(
          0,
          Math.min(255, 128 + dX * 127 * opacity),
        );
        imageData.data[idx + 1] = Math.max(
          0,
          Math.min(255, 128 + dY * 127 * opacity),
        );
        imageData.data[idx + 2] = 0;
        imageData.data[idx + 3] = 255;
      }
    }
  }
  return imageData;
}

// Calculate specular highlight
function calculateSpecularHighlight(
  objectWidth,
  objectHeight,
  radius,
  bezelWidth,
  specularAngle = Math.PI / 3,
) {
  const imageData = new ImageData(objectWidth, objectHeight);
  const specularVector = [Math.cos(specularAngle), Math.sin(specularAngle)];
  const specularThickness = 1.5;
  const radiusSquared = radius * radius;
  const radiusPlusOneSquared = (radius + 1) * (radius + 1);
  const radiusMinusSpecularSquared = Math.max(
    0,
    (radius - specularThickness) * (radius - specularThickness),
  );
  const widthBetweenRadiuses = objectWidth - radius * 2;
  const heightBetweenRadiuses = objectHeight - radius * 2;

  for (let y1 = 0; y1 < objectHeight; y1++) {
    for (let x1 = 0; x1 < objectWidth; x1++) {
      const idx = (y1 * objectWidth + x1) * 4;
      const isOnLeftSide = x1 < radius;
      const isOnRightSide = x1 >= objectWidth - radius;
      const isOnTopSide = y1 < radius;
      const isOnBottomSide = y1 >= objectHeight - radius;

      const x = isOnLeftSide
        ? x1 - radius
        : isOnRightSide
          ? x1 - radius - widthBetweenRadiuses
          : 0;
      const y = isOnTopSide
        ? y1 - radius
        : isOnBottomSide
          ? y1 - radius - heightBetweenRadiuses
          : 0;

      const distanceToCenterSquared = x * x + y * y;
      const isNearEdge =
        distanceToCenterSquared <= radiusPlusOneSquared &&
        distanceToCenterSquared >= radiusMinusSpecularSquared;

      if (isNearEdge) {
        const distanceFromCenter = Math.sqrt(distanceToCenterSquared);
        const distanceFromSide = radius - distanceFromCenter;
        const opacity =
          distanceToCenterSquared < radiusSquared
            ? 1
            : 1 -
              (distanceFromCenter - Math.sqrt(radiusSquared)) /
                (Math.sqrt(radiusPlusOneSquared) - Math.sqrt(radiusSquared));
        const cos = distanceFromCenter > 0 ? x / distanceFromCenter : 0;
        const sin = distanceFromCenter > 0 ? -y / distanceFromCenter : 0;
        const dotProduct = Math.abs(
          cos * specularVector[0] + sin * specularVector[1],
        );
        const edgeRatio = Math.max(
          0,
          Math.min(1, distanceFromSide / specularThickness),
        );
        const sharpFalloff = Math.sqrt(1 - (1 - edgeRatio) * (1 - edgeRatio));
        const coefficient = dotProduct * sharpFalloff;
        const color = Math.min(255, 255 * coefficient);
        const finalOpacity = Math.min(255, color * coefficient * opacity);

        imageData.data[idx] = color;
        imageData.data[idx + 1] = color;
        imageData.data[idx + 2] = color;
        imageData.data[idx + 3] = finalOpacity;
      }
    }
  }
  return imageData;
}

// Convert ImageData to data URL
function imageDataToDataURL(imageData) {
  const canvas = document.createElement("canvas");
  canvas.width = imageData.width;
  canvas.height = imageData.height;
  const ctx = canvas.getContext("2d");
  ctx.putImageData(imageData, 0, 0);
  return canvas.toDataURL();
}


const switchConfig = {
  trackWidth: 160,
  trackHeight: 67,
  thumbWidth: 146,
  thumbHeight: 92,
  thumbRadius: 46,
  bezelWidth: 19,
  glassThickness: 47,
  refractiveIndex: 1.5,
  THUMB_REST_SCALE: 0.65,
  THUMB_ACTIVE_SCALE: 0.9,
};

// Calculate travel distance
switchConfig.THUMB_REST_OFFSET =
  ((1 - switchConfig.THUMB_REST_SCALE) * switchConfig.thumbWidth) / 2;
switchConfig.TRAVEL =
  switchConfig.trackWidth -
  switchConfig.trackHeight -
  (switchConfig.thumbWidth - switchConfig.thumbHeight) *
    switchConfig.THUMB_REST_SCALE;

const switchState = {
  checked: switchInput.checked,
  pointerDown: false,
  forceActive: false,
  initialPointerX: 0,
  xDragRatio: switchInput.checked ? 1 : 0,
  specularOpacity: 0.5,
  specularSaturation: 6,
  refractionBase: 1,
  blur: 0.2,
  maximumDisplacement: 0,
};

const switchSprings = {
  xRatio: new Spring(switchInput.checked ? 1 : 0, 1000, 80),
  scale: new Spring(switchConfig.THUMB_REST_SCALE, 2000, 80),
  backgroundOpacity: new Spring(1, 2000, 80),
  trackColor: new Spring(switchInput.checked ? 1 : 0, 1000, 80),
  scaleRatio: new Spring(0.4, 100, 10), // motion default: stiffness=100, damping=10
};

let switchAnimationFrameId = null;

function getSwitchActive() {
  return switchState.forceActive || switchState.pointerDown;
}

function updateSwitchFilter() {
  if (cachedSwitchLens) {
    switchState.maximumDisplacement = cachedSwitchLens.maximumDisplacement;
    getSwitchPart("switchDisplacementImage").setAttribute("href", cachedSwitchLens.displacementUrl);
    getSwitchPart("switchSpecularImage").setAttribute("href", cachedSwitchLens.specularUrl);
  } else {
  const surfaceFn = SurfaceEquations.convex_squircle;
  const precomputed = calculateDisplacementMap1D(
    switchConfig.glassThickness,
    switchConfig.bezelWidth,
    surfaceFn,
    switchConfig.refractiveIndex,
  );
  switchState.maximumDisplacement = Math.max(...precomputed.map(Math.abs));

  const displacementData = calculateDisplacementMap2D(
    switchConfig.thumbWidth,
    switchConfig.thumbHeight,
    switchConfig.thumbWidth,
    switchConfig.thumbHeight,
    switchConfig.thumbRadius,
    switchConfig.bezelWidth,
    switchState.maximumDisplacement || 1,
    precomputed,
  );

  const specularData = calculateSpecularHighlight(
    switchConfig.thumbWidth,
    switchConfig.thumbHeight,
    switchConfig.thumbRadius,
    switchConfig.bezelWidth,
  );

  const displacementUrl = imageDataToDataURL(displacementData);
  const specularUrl = imageDataToDataURL(specularData);
  cachedSwitchLens = { displacementUrl, specularUrl, maximumDisplacement: switchState.maximumDisplacement };

  getSwitchPart("switchDisplacementImage").setAttribute("href", displacementUrl);
  getSwitchPart("switchSpecularImage").setAttribute("href", specularUrl);
  }
  getSwitchPart("switchSpecularAlpha").setAttribute("slope", switchState.specularOpacity);
  getSwitchPart("switchFilterBlur").setAttribute("stdDeviation", switchState.blur);
  getSwitchPart("switchSaturation").setAttribute("values", switchState.specularSaturation);
}

function switchAnimationLoop() {
  const dt = Math.min(0.032, 1 / 60);
  const isActive = getSwitchActive();

  // Update spring targets
  switchSprings.scale.setTarget(
    isActive ? switchConfig.THUMB_ACTIVE_SCALE : switchConfig.THUMB_REST_SCALE,
  );
  switchSprings.backgroundOpacity.setTarget(isActive ? 0.1 : 1);
  const pressMultiplier = isActive ? 0.9 : 0.4;
  switchSprings.scaleRatio.setTarget(
    pressMultiplier * switchState.refractionBase,
  );

  // xRatio target depends on dragging state
  if (!switchState.pointerDown) {
    switchSprings.xRatio.setTarget(switchState.checked ? 1 : 0);
  }

  // Track color based on position during drag or checked state when not dragging
  const considerChecked = switchState.pointerDown
    ? switchState.xDragRatio > 0.5
      ? 1
      : 0
    : switchState.checked
      ? 1
      : 0;
  switchSprings.trackColor.setTarget(considerChecked);

  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    Object.values(switchSprings).forEach((spring) => {
      spring.value = spring.target;
      spring.velocity = 0;
    });
  }

  const xRatio = switchSprings.xRatio.update(dt);
  const scale = switchSprings.scale.update(dt);
  const backgroundOpacity = switchSprings.backgroundOpacity.update(dt);
  const trackColor = switchSprings.trackColor.update(dt);
  const scaleRatio = switchSprings.scaleRatio.update(dt);

  const switchThumb = getSwitchPart("switchThumb");
  const switchTrack = getSwitchPart("switchTrack");
  const switchThumbClone = getSwitchPart("switchThumbClone");
  const switchThumbCloneInner = getSwitchPart("switchThumbCloneInner");

  // Hide clone when background is opaque (not active), show when translucent (active)
  const cloneOpacity = 1 - backgroundOpacity;
  switchThumbClone.style.opacity = cloneOpacity;

  // Calculate thumb position
  const marginLeft =
    -switchConfig.THUMB_REST_OFFSET +
    (switchConfig.trackHeight -
      switchConfig.thumbHeight * switchConfig.THUMB_REST_SCALE) /
      2;
  const thumbX = marginLeft + xRatio * switchConfig.TRAVEL;

  switchThumb.style.left = thumbX + "px";
  switchThumb.style.transform = `translateY(-50%) scale(${scale})`;
  switchThumb.style.backgroundColor = `rgba(255, 255, 255, ${backgroundOpacity})`;

  // Box shadow with inset when pressed
  if (switchState.pointerDown) {
    switchThumb.style.boxShadow =
      "0 4px 22px rgba(0,0,0,0.1), inset 2px 7px 24px rgba(0,0,0,0.09), inset -2px -7px 24px rgba(255,255,255,0.09)";
  } else {
    switchThumb.style.boxShadow = "0 4px 22px rgba(0,0,0,0.1)";
  }

  // Interpolate track color from the neutral off state to the UI accent blue.
  // Off: rgba(148, 148, 159, 0.47), On: rgba(100, 160, 239, 0.93)
  const offR = 148,
    offG = 148,
    offB = 159,
    offA = 0.47;
  const onR = 126,
    onG = 82,
    onB = 224,
    onA = 0.93;
  const r = Math.round(offR + (onR - offR) * trackColor);
  const g = Math.round(offG + (onG - offG) * trackColor);
  const b = Math.round(offB + (onB - offB) * trackColor);
  const a = offA + (onA - offA) * trackColor;
  const trackBgColor = `rgba(${r}, ${g}, ${b}, ${a})`;
  switchTrack.style.backgroundColor = trackBgColor;

  // Update clone position
  // The track and its container share the same scale. Measure on resize,
  // outside the animation loop, to avoid forcing layout on every frame.
  const areaRect = controlSize;
  const containerLeft = (areaRect.width - switchConfig.trackWidth) / 2;
  const containerTop = (areaRect.height - switchConfig.trackHeight) / 2;

  switchThumbCloneInner.style.width = areaRect.width + "px";
  switchThumbCloneInner.style.height = areaRect.height + "px";
  // Thumb is positioned relative to track, which is centered
  // thumbY offset: top: sliderHeight/2, y: -50% -> centered vertically in track
  const thumbYOffset =
    switchConfig.trackHeight / 2 - switchConfig.thumbHeight / 2;
  switchThumbCloneInner.style.transform = `translate(${-(containerLeft + thumbX)}px, ${-(containerTop + thumbYOffset)}px)`;
  switchThumbCloneInner.style.setProperty("--switch-track-color", trackBgColor);
  switchThumbCloneInner.style.setProperty("--track-left", `${containerLeft}px`);
  switchThumbCloneInner.style.setProperty("--track-top", `${containerTop}px`);

  // Update displacement scale
  const dynamicScale = switchState.maximumDisplacement * scaleRatio;
  getSwitchPart("switchDisplacementMap").setAttribute("scale", dynamicScale);

  const allSettled = Object.values(switchSprings).every((s) => s.isSettled());
  if (!allSettled) {
    switchAnimationFrameId = requestAnimationFrame(switchAnimationLoop);
  } else {
    switchAnimationFrameId = null;
  }
}

function startSwitchAnimation() {
  if (!switchAnimationFrameId) {
    switchAnimationFrameId = requestAnimationFrame(switchAnimationLoop);
  }
}


const switchTrack = getSwitchPart("switchTrack");
const switchControl = getSwitchPart("switchDemoArea");
let activePointer = null;
let pointerScale = 1;

function commitSwitch(checked) {
  switchState.checked = checked;
  if (switchInput.checked !== checked) {
    switchInput.checked = checked;
    switchInput.dispatchEvent(new Event("change", { bubbles: true }));
  }
  startSwitchAnimation();
}

function syncSwitch() {
  switchState.checked = switchInput.checked;
  if (!switchState.pointerDown) switchState.xDragRatio = switchInput.checked ? 1 : 0;
  startSwitchAnimation();
}

window.syncLiquidGlassSwitches ||= {};
window.syncLiquidGlassSwitches[switchInput.id] = syncSwitch;
if (switchInput.id === "animationsToggle") window.syncAnimationsGlassSwitch = syncSwitch;
switchInput.addEventListener("change", syncSwitch);
switchInput.addEventListener("keydown", () => switchControl.removeAttribute("data-pointer-focus"));
switchInput.addEventListener("blur", () => switchControl.removeAttribute("data-pointer-focus"));

switchTrack.addEventListener("pointerdown", (event) => {
  if (!event.isPrimary || event.button !== 0) return;
  event.preventDefault();
  switchControl.setAttribute("data-pointer-focus", "");
  switchInput.focus({ preventScroll: true });
  pointerScale = switchTrack.getBoundingClientRect().width / switchTrack.offsetWidth || 1;
  activePointer = event.pointerId;
  switchState.pointerDown = true;
  switchState.initialPointerX = event.clientX;
  switchState.xDragRatio = switchState.checked ? 1 : 0;
  switchTrack.setPointerCapture(event.pointerId);
  startSwitchAnimation();
});

switchTrack.addEventListener("pointermove", (event) => {
  if (!switchState.pointerDown || event.pointerId !== activePointer) return;
  const baseRatio = switchState.checked ? 1 : 0;
  const ratio = baseRatio + (event.clientX - switchState.initialPointerX) / (switchConfig.TRAVEL * pointerScale);
  const overflow = ratio < 0 ? -ratio : ratio > 1 ? ratio - 1 : 0;
  const overflowSign = ratio < 0 ? -1 : 1;
  switchState.xDragRatio = Math.min(1, Math.max(0, ratio)) + overflowSign * overflow / 22;
  switchSprings.xRatio.setTarget(switchState.xDragRatio);
  startSwitchAnimation();
});

switchTrack.addEventListener("pointerup", (event) => {
  if (!switchState.pointerDown || event.pointerId !== activePointer) return;
  const distance = Math.abs(event.clientX - switchState.initialPointerX);
  const checked = distance < 4 ? !switchState.checked : switchState.xDragRatio > 0.5;
  switchState.pointerDown = false;
  activePointer = null;
  commitSwitch(checked);
});

function cancelSwitchPointer(event) {
  if (event.pointerId !== activePointer) return;
  switchState.pointerDown = false;
  activePointer = null;
  startSwitchAnimation();
}
switchTrack.addEventListener("pointercancel", cancelSwitchPointer);
switchTrack.addEventListener("lostpointercapture", cancelSwitchPointer);

updateSwitchFilter();
getSwitchPart("switchThumbClone").style.filter = `url(#${getSwitchPart("switchGlassFilter").id})`;
startSwitchAnimation();
});
})();
