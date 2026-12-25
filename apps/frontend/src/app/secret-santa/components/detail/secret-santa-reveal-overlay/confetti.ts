const COLORS = [
  "#ff4d8d",
  "#ffc83d",
  "#7c5cff",
  "#2dd4bf",
  "#60a5fa",
  "#fb7185",
  "#ffffff",
  "#a3e635",
];
const RAIN_AT = 900;
const MAX_PIXEL_RATIO = 2;

type Piece = ReturnType<typeof makePiece>;

function random(min: number, max: number) {
  return min + Math.random() * (max - min);
}

function makePiece(x: number, y: number, vx: number, vy: number, delay: number, slow = false) {
  const strip = Math.random() < 0.25;
  const width = strip ? random(3.5, 5) : random(7, 11);

  return {
    x,
    y,
    vx,
    vy,
    delay,
    width,
    height: strip ? random(20, 28) : width * random(1, 1.8),
    drag: slow ? 0.7 : random(1.4, 2.2),
    gravity: slow ? random(180, 260) : random(850, 1200),
    life: slow ? random(4200, 5000) : random(2800, 3800),
    color: COLORS[Math.floor(Math.random() * COLORS.length)],
    rotation: random(0, Math.PI * 2),
    spin: random(-9, 9),
    flip: random(6, 15),
    sway: slow ? random(20, 45) : random(4, 14),
    swayFrequency: slow ? random(1.5, 3) : random(3, 7),
  };
}

/** A burst out of the coin, two cannons from the bottom corners, then a slow shower. */
function buildPieces(width: number, height: number, originY: number) {
  const pieces: Piece[] = [];

  for (let index = 0; index < 60; index += 1) {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.7;
    const speed = random(450, 1250);
    pieces.push(
      makePiece(
        width / 2,
        originY,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        random(0, 60),
      ),
    );
  }
  for (const side of [-1, 1]) {
    for (let index = 0; index < 36; index += 1) {
      const angle = -Math.PI / 2 - side * random(0.2, 0.7);
      const speed = random(1300, 2100);
      pieces.push(
        makePiece(
          side < 0 ? 0 : width,
          height + 10,
          Math.cos(angle) * speed,
          Math.sin(angle) * speed,
          120 + random(0, 220),
        ),
      );
    }
  }
  for (let index = 0; index < 50; index += 1) {
    pieces.push(
      makePiece(
        random(0, width),
        -30,
        random(-40, 40),
        random(60, 180),
        RAIN_AT + random(0, 1600),
        true,
      ),
    );
  }

  return pieces;
}

/**
 * Plays the confetti once on a single canvas. Positions come from elapsed time, not frame
 * count, so it runs at whatever rate the display refreshes. Returns a function that stops it.
 */
export function playConfetti(canvas: HTMLCanvasElement, originY: number) {
  const context = canvas.getContext("2d");
  if (!context) return () => {};

  const { clientWidth: width, clientHeight: height } = canvas;
  const ratio = Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO);
  canvas.width = width * ratio;
  canvas.height = height * ratio;

  const pieces = buildPieces(width, height, originY);
  const end = Math.max(...pieces.map((piece) => piece.delay + piece.life));
  let start: number | undefined;
  let frame = requestAnimationFrame(draw);

  function draw(now: number) {
    if (!context) return;
    start ??= now;
    const clock = now - start;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);

    for (const piece of pieces) {
      const elapsed = clock - piece.delay;
      if (elapsed <= 0 || elapsed >= piece.life) continue;

      // Linear air drag: a piece shoots out fast, then settles into a steady fall.
      const t = elapsed / 1000;
      const decay = (1 - Math.exp(-piece.drag * t)) / piece.drag;
      const terminal = piece.gravity / piece.drag;
      const x = piece.x + piece.vx * decay + piece.sway * Math.sin(t * piece.swayFrequency);
      const y = piece.y + terminal * t + (piece.vy - terminal) * decay;
      const angle = piece.rotation + piece.spin * t;
      const cos = Math.cos(angle) * ratio;
      const sin = Math.sin(angle) * ratio;
      const tumble = Math.cos(piece.flip * t);

      context.globalAlpha = Math.min(1, (1 - elapsed / piece.life) / 0.25);
      context.fillStyle = piece.color;
      context.setTransform(cos, sin, -sin * tumble, cos * tumble, x * ratio, y * ratio);
      context.fillRect(-piece.width / 2, -piece.height / 2, piece.width, piece.height);
    }

    if (clock < end) frame = requestAnimationFrame(draw);
  }

  return () => cancelAnimationFrame(frame);
}
