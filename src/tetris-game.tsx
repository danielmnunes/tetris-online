import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ChevronDown, Pause, Play, RotateCw, Volume2, VolumeX, Zap } from "lucide-react";
import { gameAudio, type AudioStatus } from "./audio-engine";

const COLS = 10;
const ROWS = 20;
const BLOCK = 32;

const SHAPES = {
  I: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
  J: [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
  L: [[0, 0, 1], [1, 1, 1], [0, 0, 0]],
  O: [[1, 1], [1, 1]],
  S: [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
  T: [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
  Z: [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
} as const;

type PieceType = keyof typeof SHAPES;
type Matrix = number[][];
type Cell = PieceType | null;
type Board = Cell[][];
type Action = "left" | "right" | "down" | "rotate" | "drop";
type OverlayKind = "intro" | "paused" | "gameover";
type Piece = { type: PieceType; matrix: Matrix; x: number; y: number };
type Stats = { score: number; best: number; level: number; lines: number; combo: number };
type Overlay = { kind: OverlayKind; score?: number; lines?: number; level?: number } | null;
type Particle = { x: number; y: number; vx: number; vy: number; life: number; size: number; color: string };
type Flash = { y: number; life: number };

const TYPES = Object.keys(SHAPES) as PieceType[];
const COLORS: Record<PieceType, [string, string]> = {
  I: ["#20dff5", "#8af7ff"], J: ["#5877ff", "#9aa8ff"], L: ["#ff9c42", "#ffd08a"],
  O: ["#ffe34e", "#fff39a"], S: ["#34e58a", "#91ffc0"], T: ["#ad5cff", "#dda4ff"], Z: ["#ff4f7b", "#ff9bb4"],
};

const emptyBoard = (): Board => Array.from({ length: ROWS }, () => Array<Cell>(COLS).fill(null));
const cloneMatrix = (matrix: readonly (readonly number[])[]): Matrix => matrix.map((row) => [...row]);
const pad = (value: number, size: number) => String(Math.floor(value)).padStart(size, "0");

class TetrisEngine {
  private canvas: HTMLCanvasElement;
  private nextCanvas: HTMLCanvasElement;
  private context: CanvasRenderingContext2D;
  private nextContext: CanvasRenderingContext2D;
  private board = emptyBoard();
  private piece: Piece;
  private nextPiece: Piece;
  private bag: PieceType[] = [];
  private score = 0;
  private lines = 0;
  private level = 1;
  private combo = 0;
  private best = 0;
  private running = false;
  private paused = false;
  private gameOver = false;
  private lastTime = 0;
  private dropCounter = 0;
  private animationFrame = 0;
  private particles: Particle[] = [];
  private flashes: Flash[] = [];
  private background: HTMLCanvasElement;
  private sprites = new Map<string, HTMLCanvasElement>();

  constructor(
    canvas: HTMLCanvasElement,
    nextCanvas: HTMLCanvasElement,
    private onStats: (stats: Stats) => void,
    private onOverlay: (overlay: Overlay) => void,
    private onToast: (text: string) => void,
  ) {
    this.canvas = canvas;
    this.nextCanvas = nextCanvas;
    const context = canvas.getContext("2d");
    const nextContext = nextCanvas.getContext("2d");
    if (!context || !nextContext) throw new Error("Canvas indisponível");
    this.context = context;
    this.nextContext = nextContext;
    this.background = this.renderBackground();
    this.best = Number(localStorage.getItem("tetris-best") || 0);
    this.nextPiece = this.createPiece("T");
    this.piece = this.positionPiece(this.createPiece("L"));
  }

  init() {
    this.syncStats();
    this.drawNext();
    this.draw();
  }

  // Frames are only requested while a game is in progress.
  private requestFrame() {
    if (!this.animationFrame) this.animationFrame = requestAnimationFrame(this.loop);
  }

  destroy() { cancelAnimationFrame(this.animationFrame); }

  start() {
    this.board = emptyBoard(); this.bag = []; this.score = 0; this.lines = 0; this.level = 1; this.combo = 0;
    this.particles = []; this.flashes = []; this.nextPiece = this.createPiece(); this.spawn();
    this.running = true; this.paused = false; this.gameOver = false; this.dropCounter = 0; this.lastTime = performance.now();
    this.onOverlay(null); this.syncStats(); this.requestFrame(); gameAudio.play("start");
  }

  pause() {
    if (!this.running || this.gameOver) return;
    this.paused = !this.paused;
    this.onOverlay(this.paused ? { kind: "paused" } : null);
    if (!this.paused) { this.lastTime = performance.now(); this.requestFrame(); }
  }

  resume() {
    if (!this.paused) return;
    this.paused = false; this.lastTime = performance.now(); this.onOverlay(null); this.requestFrame();
  }

  isPaused() { return this.paused; }
  canPlay() { return this.running && !this.paused && !this.gameOver; }

  action(action: Action) {
    if (!this.canPlay()) return;
    if (action === "left") this.move(-1);
    if (action === "right") this.move(1);
    if (action === "down") this.softDrop(true);
    if (action === "rotate") this.rotate();
    if (action === "drop") this.hardDrop();
  }

  private nextType() {
    if (!this.bag.length) this.bag = [...TYPES].sort(() => Math.random() - 0.5);
    return this.bag.pop() as PieceType;
  }

  private createPiece(type: PieceType = this.nextType()): Piece {
    return { type, matrix: cloneMatrix(SHAPES[type]), x: 0, y: -1 };
  }

  private positionPiece(piece: Piece) {
    piece.x = Math.floor((COLS - piece.matrix[0].length) / 2);
    piece.y = piece.type === "I" ? -1 : 0;
    return piece;
  }

  private spawn() {
    this.piece = this.positionPiece(this.nextPiece); this.nextPiece = this.createPiece(); this.drawNext();
    if (this.collides(this.piece, 0, 0, this.piece.matrix)) this.endGame();
  }

  private collides(piece: Piece, dx = 0, dy = 0, matrix = piece.matrix) {
    for (let y = 0; y < matrix.length; y++) for (let x = 0; x < matrix[y].length; x++) if (matrix[y][x]) {
      const nextX = piece.x + x + dx, nextY = piece.y + y + dy;
      if (nextX < 0 || nextX >= COLS || nextY >= ROWS || (nextY >= 0 && this.board[nextY][nextX])) return true;
    }
    return false;
  }

  private move(direction: number) {
    if (this.collides(this.piece, direction, 0)) return;
    this.piece.x += direction; gameAudio.play("move");
  }

  private softDrop(manual: boolean) {
    if (!this.collides(this.piece, 0, 1)) {
      this.piece.y++;
      if (manual) { this.score++; gameAudio.play("move"); this.syncStats(); }
    } else this.lockPiece();
    this.dropCounter = 0;
  }

  private hardDrop() {
    let distance = 0;
    while (!this.collides(this.piece, 0, distance + 1)) distance++;
    this.piece.y += distance; this.score += distance * 2; gameAudio.play("drop"); navigator.vibrate?.(12);
    this.burstPiece(this.piece); this.lockPiece();
  }

  private rotate() {
    if (this.piece.type === "O") return;
    const transposed = this.piece.matrix.map((_, index) => this.piece.matrix.map((row) => row[index]));
    const rotated = transposed.map((row) => row.reverse());
    for (const kick of [0, -1, 1, -2, 2]) if (!this.collides(this.piece, kick, 0, rotated)) {
      this.piece.matrix = rotated; this.piece.x += kick; gameAudio.play("rotate"); navigator.vibrate?.(6); return;
    }
  }

  private lockPiece() {
    this.piece.matrix.forEach((row, y) => row.forEach((value, x) => {
      if (value && this.piece.y + y >= 0) this.board[this.piece.y + y][this.piece.x + x] = this.piece.type;
    }));
    gameAudio.play("lock"); this.clearLines(); this.spawn(); this.syncStats();
  }

  private clearLines() {
    const full: number[] = [];
    for (let y = ROWS - 1; y >= 0; y--) if (this.board[y].every(Boolean)) full.push(y);
    if (!full.length) { this.combo = 0; return; }
    full.forEach((y) => { this.flashes.push({ y, life: 1 }); this.spawnLineParticles(y); });
    full.sort((a, b) => b - a).forEach((y) => { this.board.splice(y, 1); this.board.unshift(Array<Cell>(COLS).fill(null)); });
    this.combo++;
    const count = full.length;
    this.score += [0, 100, 300, 500, 800][count] * this.level * Math.max(1, this.combo * 0.5);
    this.lines += count; this.level = Math.floor(this.lines / 10) + 1;
    gameAudio.play(count === 4 ? "tetris" : "clear");
    navigator.vibrate?.(count === 4 ? [20, 25, 35] : [14, 20, 18]);
    this.onToast(count === 4 ? "TETRIS!" : count > 1 ? `${count} LINHAS!` : "LINHA!");
  }

  private endGame() {
    this.running = false; this.gameOver = true; gameAudio.play("over");
    if (this.score > this.best) { this.best = Math.floor(this.score); localStorage.setItem("tetris-best", String(this.best)); }
    this.syncStats();
    window.setTimeout(() => this.onOverlay({ kind: "gameover", score: this.score, lines: this.lines, level: this.level }), 260);
  }

  private syncStats() {
    this.onStats({ score: this.score, best: Math.max(this.best, this.score), level: this.level, lines: this.lines, combo: this.combo });
  }

  private loop = (time: number) => {
    this.animationFrame = 0;
    const delta = Math.min(time - this.lastTime, 50); this.lastTime = time;
    if (this.canPlay()) {
      this.dropCounter += delta;
      if (this.dropCounter > Math.max(95, 850 - (this.level - 1) * 68)) this.softDrop(false);
      this.updateParticles();
    }
    this.draw();
    if (this.canPlay()) this.requestFrame();
  };

  private spawnLineParticles(y: number) {
    for (let index = 0; index < 36; index++) this.particles.push({
      x: Math.random() * this.canvas.width, y: (y + 0.5) * BLOCK, vx: (Math.random() - 0.5) * 6,
      vy: (Math.random() - 0.5) * 5, life: 1, size: 2 + Math.random() * 5,
      color: Math.random() > 0.35 ? "#20dff5" : "#ff4fbe",
    });
  }

  private burstPiece(piece: Piece) {
    piece.matrix.forEach((row, y) => row.forEach((value, x) => {
      if (value && Math.random() < 0.55) this.particles.push({
        x: (piece.x + x + 0.5) * BLOCK, y: (piece.y + y + 0.5) * BLOCK, vx: (Math.random() - 0.5) * 3,
        vy: -Math.random() * 3, life: 0.7, size: 2 + Math.random() * 3, color: COLORS[piece.type][0],
      });
    }));
  }

  private updateParticles() {
    this.particles.forEach((particle) => { particle.x += particle.vx; particle.y += particle.vy; particle.vy += 0.08; particle.life -= 0.026; });
    this.particles = this.particles.filter((particle) => particle.life > 0);
    this.flashes.forEach((flash) => { flash.life -= 0.09; });
    this.flashes = this.flashes.filter((flash) => flash.life > 0);
  }

  // Shadows and gradients are expensive, so each kind of block is rendered once and then copied.
  private drawBlock(context: CanvasRenderingContext2D, x: number, y: number, type: PieceType, size = BLOCK, ghost = false) {
    const key = `${type}:${size}:${ghost}`;
    let sprite = this.sprites.get(key);
    if (!sprite) { sprite = this.renderBlock(type, size, ghost); this.sprites.set(key, sprite); }
    context.drawImage(sprite, (x - 1) * size, (y - 1) * size);
  }

  // The sprite has one block of margin on every side to fit the glow.
  private renderBlock(type: PieceType, size: number, ghost: boolean) {
    const [base, light] = COLORS[type];
    const gap = Math.max(2, size * 0.075), radius = Math.max(3, size * 0.15);
    const [sprite, context] = this.createLayer(size * 3, size * 3);
    context.beginPath();
    context.roundRect(size + gap, size + gap, size - gap * 2, size - gap * 2, radius);
    if (ghost) {
      context.globalAlpha = 0.28;
      context.strokeStyle = base; context.lineWidth = Math.max(1.5, size * 0.055); context.shadowColor = base; context.shadowBlur = 8; context.stroke();
    } else {
      const gradient = context.createLinearGradient(size, size, size * 2, size * 2);
      gradient.addColorStop(0, light); gradient.addColorStop(0.45, base); gradient.addColorStop(1, this.shade(base, -35));
      context.fillStyle = gradient; context.shadowColor = base; context.shadowBlur = size * 0.3; context.fill();
      context.shadowBlur = 0; context.strokeStyle = "rgba(255,255,255,.3)"; context.lineWidth = 1; context.stroke();
    }
    return sprite;
  }

  private createLayer(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
    const layer = document.createElement("canvas");
    layer.width = width; layer.height = height;
    const context = layer.getContext("2d");
    if (!context) throw new Error("Canvas indisponível");
    return [layer, context];
  }

  private renderBackground() {
    const { width, height } = this.canvas;
    const [layer, context] = this.createLayer(width, height);
    const gradient = context.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, "#0a1029"); gradient.addColorStop(1, "#050713");
    context.fillStyle = gradient; context.fillRect(0, 0, width, height);
    context.strokeStyle = "rgba(120,145,235,.085)"; context.lineWidth = 1;
    for (let x = 0; x <= COLS; x++) { context.beginPath(); context.moveTo(x * BLOCK + 0.5, 0); context.lineTo(x * BLOCK + 0.5, height); context.stroke(); }
    for (let y = 0; y <= ROWS; y++) { context.beginPath(); context.moveTo(0, y * BLOCK + 0.5); context.lineTo(width, y * BLOCK + 0.5); context.stroke(); }
    return layer;
  }

  private shade(hex: string, amount: number) {
    const value = parseInt(hex.slice(1), 16);
    const red = Math.max(0, Math.min(255, (value >> 16) + amount));
    const green = Math.max(0, Math.min(255, ((value >> 8) & 255) + amount));
    const blue = Math.max(0, Math.min(255, (value & 255) + amount));
    return `rgb(${red},${green},${blue})`;
  }

  private draw() {
    this.context.drawImage(this.background, 0, 0);
    this.board.forEach((row, y) => row.forEach((type, x) => { if (type) this.drawBlock(this.context, x, y, type); }));
    if (this.piece && !this.gameOver) {
      let ghostY = this.piece.y;
      while (!this.collides(this.piece, 0, ghostY - this.piece.y + 1)) ghostY++;
      this.piece.matrix.forEach((row, y) => row.forEach((value, x) => { if (value && ghostY + y >= 0) this.drawBlock(this.context, this.piece.x + x, ghostY + y, this.piece.type, BLOCK, true); }));
      this.piece.matrix.forEach((row, y) => row.forEach((value, x) => { if (value && this.piece.y + y >= 0) this.drawBlock(this.context, this.piece.x + x, this.piece.y + y, this.piece.type); }));
    }
    this.flashes.forEach((flash) => { this.context.save(); this.context.globalAlpha = flash.life; this.context.fillStyle = "#fff"; this.context.shadowColor = "#20dff5"; this.context.shadowBlur = 22; this.context.fillRect(0, flash.y * BLOCK, this.canvas.width, BLOCK); this.context.restore(); });
    this.particles.forEach((particle) => { this.context.save(); this.context.globalAlpha = particle.life; this.context.fillStyle = particle.color; this.context.shadowColor = particle.color; this.context.shadowBlur = 9; this.context.fillRect(particle.x, particle.y, particle.size, particle.size); this.context.restore(); });
  }

  private drawNext() {
    this.nextContext.clearRect(0, 0, this.nextCanvas.width, this.nextCanvas.height);
    const matrix = this.nextPiece.matrix, size = 28;
    const offsetX = (this.nextCanvas.width - matrix[0].length * size) / 2, offsetY = (this.nextCanvas.height - matrix.length * size) / 2;
    this.nextContext.save(); this.nextContext.translate(offsetX, offsetY);
    matrix.forEach((row, y) => row.forEach((value, x) => { if (value) this.drawBlock(this.nextContext, x, y, this.nextPiece.type, size); }));
    this.nextContext.restore();
  }
}

const initialStats: Stats = { score: 0, best: 0, level: 1, lines: 0, combo: 0 };

export function TetrisGame() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const nextCanvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<TetrisEngine | null>(null);
  const repeatRef = useRef<number | null>(null);
  const gestureRef = useRef<{ id: number; x: number; y: number; lastX: number; lastY: number; start: number; moved: boolean } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [stats, setStats] = useState(initialStats);
  const [overlay, setOverlay] = useState<Overlay>({ kind: "intro" });
  const [toast, setToast] = useState("");
  const [audioStatus, setAudioStatus] = useState<AudioStatus>("locked");
  const [soundOn, setSoundOn] = useState(true);

  const showToast = useCallback((text: string) => {
    setToast(text);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(""), 850);
  }, []);

  const beginOrResume = useCallback(async () => {
    const unlocked = await gameAudio.unlock();
    setAudioStatus(unlocked ? (gameAudio.isMuted() ? "muted" : "ready") : "error");
    if (engineRef.current?.isPaused()) engineRef.current.resume(); else engineRef.current?.start();
  }, []);

  useEffect(() => gameAudio.subscribe(setAudioStatus), []);

  useEffect(() => {
    if (!canvasRef.current || !nextCanvasRef.current) return;
    const engine = new TetrisEngine(canvasRef.current, nextCanvasRef.current, setStats, setOverlay, showToast);
    engineRef.current = engine; engine.init();
    const onKeyDown = (event: KeyboardEvent) => {
      const map: Record<string, Action> = { ArrowLeft: "left", ArrowRight: "right", ArrowDown: "down", ArrowUp: "rotate", z: "rotate", Z: "rotate", " ": "drop" };
      if (map[event.key]) { event.preventDefault(); engine.action(map[event.key]); }
      else if (event.key === "p" || event.key === "P" || event.key === "Escape") engine.pause();
      else if (event.key === "Enter") { event.preventDefault(); void beginOrResume(); }
    };
    const onVisibility = () => { if (document.hidden && engine.canPlay()) engine.pause(); };
    document.addEventListener("keydown", onKeyDown); document.addEventListener("visibilitychange", onVisibility);
    return () => { engine.destroy(); document.removeEventListener("keydown", onKeyDown); document.removeEventListener("visibilitychange", onVisibility); };
  }, [beginOrResume, showToast]);

  const toggleSound = useCallback(async () => {
    if (soundOn) { gameAudio.setMuted(true); setSoundOn(false); return; }
    gameAudio.setMuted(false); const unlocked = await gameAudio.unlock(); setSoundOn(true); if (unlocked) gameAudio.play("test");
  }, [soundOn]);

  const testSound = useCallback(async () => {
    gameAudio.setMuted(false); setSoundOn(true); const unlocked = await gameAudio.unlock(); if (unlocked) gameAudio.play("test");
  }, []);

  const trigger = (action: Action) => engineRef.current?.action(action);
  const startRepeating = (action: Action) => {
    void gameAudio.resumeFromGesture(); trigger(action);
    if (["left", "right", "down"].includes(action)) repeatRef.current = window.setInterval(() => trigger(action), 115);
  };
  const stopRepeating = () => { if (repeatRef.current) window.clearInterval(repeatRef.current); repeatRef.current = null; };

  const onCanvasPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.pointerType === "mouse" || !engineRef.current?.canPlay()) return;
    event.preventDefault(); void gameAudio.resumeFromGesture(); event.currentTarget.setPointerCapture(event.pointerId);
    gestureRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY, start: performance.now(), moved: false };
  };
  const onCanvasPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.id !== event.pointerId || !engineRef.current?.canPlay()) return;
    event.preventDefault();
    const dx = event.clientX - gesture.lastX, dy = event.clientY - gesture.lastY;
    if (Math.abs(dx) > 18 && Math.abs(dx) > Math.abs(dy)) {
      const direction = Math.sign(dx); trigger(direction < 0 ? "left" : "right"); gesture.lastX += direction * 18; gesture.moved = true;
    } else if (dy > 20 && Math.abs(dy) > Math.abs(dx)) { trigger("down"); gesture.lastY += 20; gesture.moved = true; }
  };
  const onCanvasPointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.id !== event.pointerId) return;
    const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y, elapsed = performance.now() - gesture.start;
    if (!gesture.moved && Math.hypot(dx, dy) < 12) trigger("rotate");
    else if (dy > 75 && elapsed < 340 && Math.abs(dy) > Math.abs(dx) * 1.25) trigger("drop");
    gestureRef.current = null;
  };

  const audioLabel = audioStatus === "ready" ? "Som ligado" : audioStatus === "muted" ? "Som desligado" : audioStatus === "unsupported" ? "Som indisponível" : audioStatus === "error" ? "Toque para ativar o som" : "Som será ativado ao jogar";
  const overlayTitle = overlay?.kind === "gameover" ? "Fim de jogo" : overlay?.kind === "paused" ? "Jogo pausado" : "TETRIS";
  const overlayCopy = overlay?.kind === "gameover" ? `${overlay.lines ?? 0} linhas no nível ${overlay.level ?? 1}.` : overlay?.kind === "paused" ? "Continue quando estiver pronto." : "Toque para girar e deslize para mover.";

  return (
    <main className="tetris-app">
      <header className="topbar">
        <div className="brand" aria-label="Tetris"><span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span><strong>TETRIS</strong></div>
        <div className="best-score"><span>RECORDE</span><strong>{pad(stats.best, 6)}</strong></div>
        <div className="top-actions">
          <button type="button" className="icon-button" onClick={() => engineRef.current?.pause()} aria-label={overlay?.kind === "paused" ? "Continuar jogo" : "Pausar jogo"}>{overlay?.kind === "paused" ? <Play /> : <Pause />}</button>
          <button type="button" className={`icon-button ${soundOn ? "sound-active" : ""}`} onPointerDown={() => { if (!soundOn) void gameAudio.unlock(); }} onClick={toggleSound} aria-label={soundOn ? "Desligar som" : "Ligar som"}>{soundOn ? <Volume2 /> : <VolumeX />}</button>
        </div>
      </header>

      <section className="stats-strip" aria-label="Pontuação">
        <div><span>PONTOS</span><strong>{pad(stats.score, 6)}</strong></div><div><span>NÍVEL</span><strong>{pad(stats.level, 2)}</strong></div><div><span>LINHAS</span><strong>{pad(stats.lines, 2)}</strong></div>
      </section>

      <section className="game-area">
        <aside className="side-panel score-panel" aria-label="Estatísticas">
          <p className="panel-kicker">PARTIDA ATUAL</p><div className="side-stat"><span>PONTOS</span><strong>{pad(stats.score, 6)}</strong></div>
          <div className="side-grid"><div><span>NÍVEL</span><strong>{pad(stats.level, 2)}</strong></div><div><span>LINHAS</span><strong>{pad(stats.lines, 2)}</strong></div></div>
          <div className="combo-card"><span>COMBO</span><strong>×{stats.combo}</strong></div>
          <div className="keyboard-help"><p>TECLADO</p><span>← → mover</span><span>↑ girar</span><span>espaço derrubar</span></div>
        </aside>

        <section className="board-stage" aria-label="Tabuleiro do Tetris">
          <div className="board-aura" aria-hidden="true" />
          <div className="board-frame">
            <canvas ref={canvasRef} width={320} height={640} onPointerDown={onCanvasPointerDown} onPointerMove={onCanvasPointerMove} onPointerUp={onCanvasPointerUp} onPointerCancel={() => { gestureRef.current = null; }} aria-label="Tabuleiro do jogo" />
            <div className="scanlines" aria-hidden="true" />
            {toast && <div className="toast-pop" role="status">{toast}</div>}
            {overlay && <div className="game-overlay">
              <div className="overlay-piece" aria-hidden="true"><i /><i /><i /><i /></div>
              <p className="overlay-kicker">{overlay.kind === "gameover" ? `PONTOS ${pad(overlay.score ?? 0, 6)}` : overlay.kind === "paused" ? "INTERVALO" : "ARCADE"}</p>
              <h1>{overlayTitle}</h1><p className="overlay-copy">{overlayCopy}</p>
              <div className={`audio-status ${audioStatus}`}><span aria-hidden="true" />{audioLabel}</div>
              <button type="button" className="play-button" onPointerDown={() => { void gameAudio.unlock(); }} onClick={beginOrResume}><span>{overlay.kind === "paused" ? "CONTINUAR" : overlay.kind === "gameover" ? "JOGAR DE NOVO" : "JOGAR COM SOM"}</span><Play /></button>
              {(audioStatus === "error" || audioStatus === "locked") && <button type="button" className="test-sound" onPointerDown={() => { void gameAudio.unlock(); }} onClick={testSound}><Volume2 /> Testar som</button>}
            </div>}
          </div>
        </section>

        <aside className="side-panel next-panel" aria-label="Próxima peça">
          <p className="panel-kicker">PRÓXIMA</p><canvas ref={nextCanvasRef} width={150} height={150} aria-label="Próxima peça" />
          <div className={`sound-card ${audioStatus}`}><Volume2 /><div><span>ÁUDIO</span><strong>{audioLabel}</strong></div></div>
          <button type="button" className="sound-test-button" onPointerDown={() => { void gameAudio.unlock(); }} onClick={testSound}><Zap /> Testar áudio</button>
        </aside>
      </section>

      <nav className="mobile-controls" aria-label="Controles do jogo">
        {([["left", ArrowLeft, "Mover para a esquerda"], ["rotate", RotateCw, "Girar peça"], ["down", ChevronDown, "Descer peça"], ["drop", ArrowDown, "Derrubar peça"], ["right", ArrowRight, "Mover para a direita"]] as const).map(([action, Icon, label]) => (
          <button type="button" key={action} className={action === "drop" ? "control-button drop-button" : "control-button"} onPointerDown={(event) => { event.preventDefault(); startRepeating(action); }} onPointerUp={stopRepeating} onPointerCancel={stopRepeating} onPointerLeave={stopRepeating} aria-label={label}><Icon /></button>
        ))}
      </nav>
    </main>
  );
}
